import { FastifyInstance } from 'fastify';
import { SchoolRole } from '@school-saas/contracts';
import { withTenantContext, prisma } from '@school-saas/db';
import {
  authenticateToken,
  requireActiveSchool,
  requireSchoolRole,
  verifyParentStudentRelation,
} from '../plugins/auth.js';

export async function parentRoutes(fastify: FastifyInstance) {
  // GET /v1/parent/children
  fastify.get(
    '/children',
    {
      preHandler: [authenticateToken, requireActiveSchool, requireSchoolRole([SchoolRole.PARENT])],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const guardianUserId = request.userPayload!.userId;

      // Query children linked to this guardian in this school
      const guardianships = await prisma.studentGuardian.findMany({
        where: {
          schoolId,
          guardianUserId,
        },
        include: {
          student: true,
        },
      });

      const children = guardianships.map((g) => ({
        id: g.student.id,
        admissionNo: g.student.admissionNo,
        fullName: g.student.fullName,
        classSection: g.student.classSection,
        status: g.student.status,
        relation: g.relation,
      }));

      return reply.send({ children });
    }
  );

  // GET /v1/parent/children/:studentId/fees
  fastify.get(
    '/children/:studentId/fees',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([SchoolRole.PARENT]),
        verifyParentStudentRelation, // Layer 4 Relational check
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { studentId } = request.params as { studentId: string };

      // Query fee invoices inside tenant context
      const invoices = await withTenantContext(schoolId, async (tx) => {
        return tx.$queryRaw<
          Array<{
            id: string;
            student_id: string;
            academic_year_id: string;
            total_paise: bigint;
            paid_paise: bigint;
            due_date: Date;
            status: string;
          }>
        >`
          SELECT id, student_id, academic_year_id, total_paise, paid_paise, due_date, status
          FROM fee_invoices
          WHERE student_id = ${studentId}::uuid
          ORDER BY due_date ASC;
        `;
      });

      return reply.send({
        invoices: invoices.map((inv) => ({
          id: inv.id,
          studentId: inv.student_id,
          academicYearId: inv.academic_year_id,
          totalPaise: inv.total_paise.toString(),
          paidPaise: inv.paid_paise.toString(),
          totalRupees: (Number(inv.total_paise) / 100).toFixed(2),
          paidRupees: (Number(inv.paid_paise) / 100).toFixed(2),
          dueDate: inv.due_date.toISOString().split('T')[0],
          status: inv.status,
        })),
      });
    }
  );
}
