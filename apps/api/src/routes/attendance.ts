import { FastifyInstance } from 'fastify';
import { SchoolRole, BulkAttendanceRequestSchema } from '@school-saas/contracts';
import { prisma, withTenantContext } from '@school-saas/db';
import { authenticateToken, requireActiveSchool, requireSchoolRole } from '../plugins/auth.js';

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

      // Execute within PostgreSQL RLS Tenant Context
      const result = await withTenantContext(schoolId, async (tx) => {
        // Validate relational ownership inside the same RLS-scoped transaction.
        const ownedStudentCount = await tx.student.count({
          where: { schoolId, id: { in: records.map((record) => record.studentId) } },
        });
        if (ownedStudentCount !== records.length) {
          return { invalidStudent: true as const, count: 0 };
        }

        // One set-based upsert keeps large class roll calls fast while preserving
        // one stable idempotency key per student and school/day uniqueness.
        const count = await tx.$executeRaw`
          INSERT INTO attendance_records
            (id, school_id, student_id, attendance_date, status, marked_by, idempotency_key, created_at)
          SELECT
            gen_random_uuid(), ${schoolId}::uuid, incoming.student_id::uuid, ${attendanceDate}::date,
            incoming.status, ${markerId}::uuid, ${idempotencyKey} || '-' || incoming.student_id, NOW()
          FROM jsonb_to_recordset(${JSON.stringify(records.map(({ studentId, status }) => ({ student_id: studentId, status })))}::jsonb)
            AS incoming(student_id text, status text)
          ON CONFLICT (school_id, student_id, attendance_date)
          DO UPDATE SET
            status = EXCLUDED.status,
            marked_by = EXCLUDED.marked_by,
            idempotency_key = EXCLUDED.idempotency_key;
        `;
        return { invalidStudent: false as const, count };
      });

      if (result.invalidStudent) {
        return reply.status(400).send({ error: 'INVALID_STUDENT', message: 'Every student must belong to the active school.' });
      }

      return reply.status(200).send({
        success: true,
        count: result.count,
        idempotencyKey,
      });
    }
  );
}
