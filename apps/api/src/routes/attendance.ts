import { FastifyInstance } from 'fastify';
import { SchoolRole, BulkAttendanceRequestSchema } from '@school-saas/contracts';
import { withTenantContext } from '@school-saas/db';
import { authenticateToken, requireActiveSchool, requireSchoolRole } from '../plugins/auth.js';

export async function attendanceRoutes(fastify: FastifyInstance) {
  // POST /v1/attendance/bulk
  fastify.post(
    '/bulk',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([SchoolRole.TEACHER, SchoolRole.SCHOOL_ADMIN]),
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
        // Create records with unique idempotencyKey per record to guarantee idempotency
        let insertedCount = 0;
        for (const item of records) {
          const itemKey = `${idempotencyKey}-${item.studentId}`;
          await tx.$executeRaw`
            INSERT INTO attendance_records (id, school_id, student_id, attendance_date, status, marked_by, idempotency_key, created_at)
            VALUES (gen_random_uuid(), ${schoolId}::uuid, ${item.studentId}::uuid, ${attendanceDate}::date, ${item.status}, ${markerId}::uuid, ${itemKey}, NOW())
            ON CONFLICT (school_id, student_id, attendance_date)
            DO UPDATE SET
              status = EXCLUDED.status,
              marked_by = EXCLUDED.marked_by,
              idempotency_key = EXCLUDED.idempotency_key;
          `;
          insertedCount++;
        }
        return insertedCount;
      });

      return reply.status(200).send({
        success: true,
        count: result,
        idempotencyKey,
      });
    }
  );
}
