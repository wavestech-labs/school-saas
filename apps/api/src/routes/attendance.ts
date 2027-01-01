import { FastifyInstance } from 'fastify';
import { SchoolRole, BulkAttendanceRequestSchema } from '@school-saas/contracts';
import { prisma, withTenantContext } from '@school-saas/db';
import { authenticateToken, requireActiveSchool, requireSchoolRole } from '../plugins/auth.js';
import { sendMailForSchool } from '../lib/mailer.js';

class AttendanceConflictError extends Error {
  constructor() {
    super('Attendance already exists for one or more students on this date. Reload the list before making a change.');
    this.name = 'AttendanceConflictError';
  }
}

function isRetryableTransactionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; meta?: { code?: unknown } };
  return candidate.code === 'P2034' || candidate.meta?.code === '40001' || candidate.meta?.code === '40P01';
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function attendanceRoutes(fastify: FastifyInstance) {
  // GET /v1/attendance?date=YYYY-MM-DD
  fastify.get(
    '/',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.ACADEMIC_COORDINATOR,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
        ]),
      ],
    },
    async (request, reply) => {
      const { date } = request.query as { date?: string };
      const targetDate = date ? new Date(date) : new Date(new Date().toISOString().split('T')[0]);
      if (Number.isNaN(targetDate.getTime())) {
        return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'Invalid date format' });
      }

      const schoolId = request.schoolContext!.id;
      const records = await withTenantContext(schoolId, (tx) => tx.attendanceRecord.findMany({
        where: { schoolId, attendanceDate: targetDate },
        select: { studentId: true, status: true },
      }));

      return reply.send({
        date: targetDate.toISOString().split('T')[0],
        records,
      });
    }
  );

  // POST /v1/attendance/bulk
  fastify.post(
    '/bulk',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
        ]),
      ],
    },
    async (request, reply) => {
      const parseResult = BulkAttendanceRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parseResult.error.format() });
      }

      const { date, records, idempotencyKey } = parseResult.data;
      const schoolId = request.schoolContext!.id;
      const markerId = request.userPayload!.userId;
      const attendanceDate = new Date(date);

      // Use a single RLS-scoped transaction. DO NOTHING handles either unique
      // index without overwriting data; the follow-up read verifies that a
      // collision was an exact retry of the same request. A different request
      // for an already-marked date gets 409 and the whole batch rolls back.
      let result: { invalidStudent: boolean; count: number; duplicatesIgnored: number } | undefined;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          result = await withTenantContext(schoolId, async (tx) => {
            const ownedStudentCount = await tx.student.count({
              where: { schoolId, id: { in: records.map((record) => record.studentId) } },
            });
            if (ownedStudentCount !== records.length) {
              return { invalidStudent: true, count: 0, duplicatesIgnored: 0 };
            }

            const incomingJson = JSON.stringify(records.map(({ studentId, status }) => ({ student_id: studentId, status })));
            const inserted = await tx.$executeRaw`
              INSERT INTO attendance_records
                (id, school_id, student_id, attendance_date, status, marked_by, idempotency_key, created_at)
              SELECT
                gen_random_uuid(), ${schoolId}::uuid, incoming.student_id::uuid, ${attendanceDate}::date,
                incoming.status, ${markerId}::uuid, ${idempotencyKey} || '-' || incoming.student_id, NOW()
              FROM jsonb_to_recordset(${incomingJson}::jsonb)
                AS incoming(student_id text, status text)
              ON CONFLICT DO NOTHING;
            `;

            // A fully inserted batch has no unique conflicts to reconcile:
            // ownership was checked above, the INSERT ran under this tenant's
            // transaction-local RLS context, and PostgreSQL returned the exact
            // number of inserted rows. Keep the follow-up read for retries or
            // partial conflicts, where it is required to verify request identity.
            if (inserted === records.length) {
              return {
                invalidStudent: false,
                count: records.length,
                duplicatesIgnored: 0,
              };
            }

            // This must be a separate statement so READ COMMITTED sees a row
            // that an overlapping insert committed while ON CONFLICT waited.
            const persisted = await tx.$queryRaw<Array<{
              incomingStudentId: string;
              requestedStatus: string;
              requestedKey: string;
              rowId: string;
              studentId: string;
              attendanceDate: Date;
              status: string;
              markedBy: string;
              idempotencyKey: string;
            }>>`
              WITH incoming AS (
                SELECT student_id::uuid AS student_id, status,
                  ${idempotencyKey} || '-' || student_id AS idempotency_key
                FROM jsonb_to_recordset(${incomingJson}::jsonb)
                  AS item(student_id text, status text)
              )
              SELECT incoming.student_id::text AS "incomingStudentId",
                incoming.status AS "requestedStatus",
                incoming.idempotency_key AS "requestedKey",
                stored.id::text AS "rowId",
                stored.student_id::text AS "studentId",
                stored.attendance_date AS "attendanceDate",
                stored.status,
                stored.marked_by::text AS "markedBy",
                stored.idempotency_key AS "idempotencyKey"
              FROM incoming
              JOIN attendance_records AS stored
                ON stored.school_id = ${schoolId}::uuid
                AND (stored.idempotency_key = incoming.idempotency_key
                  OR (stored.student_id = incoming.student_id AND stored.attendance_date = ${attendanceDate}::date));
            `;

            const matchesRequest = records.every((record) => {
              const rows = persisted.filter((row) => row.incomingStudentId === record.studentId);
              if (rows.length !== 1) return false;
              const row = rows[0];
              const storedDate = new Date(row.attendanceDate).toISOString().slice(0, 10);
              return row.studentId === record.studentId
                && storedDate === date
                && row.idempotencyKey === `${idempotencyKey}-${record.studentId}`
                && row.requestedKey === `${idempotencyKey}-${record.studentId}`
                && row.status === record.status
                && row.requestedStatus === record.status
                && row.markedBy === markerId;
            });
            if (!matchesRequest) throw new AttendanceConflictError();

            return {
              invalidStudent: false,
              count: records.length,
              duplicatesIgnored: records.length - inserted,
            };
          });
          break;
        } catch (error) {
          if (error instanceof AttendanceConflictError) {
            return reply.status(409).send({ error: 'ATTENDANCE_CONFLICT', message: error.message });
          }
          if (!isRetryableTransactionError(error)) throw error;
          if (attempt === 2) {
            reply.header('Retry-After', '1');
            return reply.status(503).send({
              error: 'ATTENDANCE_TEMPORARILY_BUSY',
              message: 'Attendance could not be saved because of concurrent changes. Please retry shortly.',
            });
          }
          await sleep(25 * (2 ** attempt) + Math.floor(Math.random() * 25));
        }
      }

      if (!result) {
        return reply.status(503).send({
          error: 'ATTENDANCE_TEMPORARILY_BUSY',
          message: 'Attendance could not be saved. Please retry shortly.',
        });
      }

      if (result.invalidStudent) {
        return reply.status(400).send({ error: 'INVALID_STUDENT', message: 'Every student must belong to the active school.' });
      }

      // Best-effort absent alerts via school SMTP (respects school toggle, never fails attendance).
      const absentStudentIds = records.filter((r) => r.status === 'ABSENT').map((r) => r.studentId);
      if (absentStudentIds.length > 0) {
        void (async () => {
          try {
            const links = await withTenantContext(schoolId, (tx) =>
              tx.studentGuardian.findMany({
                where: { schoolId, studentId: { in: absentStudentIds } },
                select: {
                  student: { select: { fullName: true } },
                  guardian: { select: { email: true } },
                },
              }),
            );
            await Promise.allSettled(
              links
                .filter((l) => Boolean(l.guardian?.email?.includes('@')))
                .map((l) =>
                  sendMailForSchool(schoolId, {
                    to: l.guardian!.email!.trim(),
                    subject: `Attendance Alert — ${l.student.fullName} Marked Absent (${date})`,
                    text: `Dear Parent,\n\n${l.student.fullName} was marked ABSENT on ${date}.\nPlease contact the school office if this was unexpected.\n`,
                    event: 'absent_alert',
                  }),
                ),
            );
          } catch {
            // Best-effort notification must never affect attendance response.
          }
        })();
      }

      return reply.status(200).send({
        success: true,
        count: result.count,
        duplicatesIgnored: result.duplicatesIgnored,
        idempotencyKey,
      });
    }
  );
}
