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
      const guardianships = await withTenantContext(schoolId, (tx) => tx.studentGuardian.findMany({
        where: {
          schoolId,
          guardianUserId,
        },
        include: {
          student: true,
        },
      }));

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

  // GET /v1/parent/children/:studentId/fees (includes head-wise items & payment receipts)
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

      const invoices = await withTenantContext(schoolId, async (tx) => {
        return tx.feeInvoice.findMany({
          where: { schoolId, studentId },
          orderBy: { dueDate: 'asc' },
          include: {
            items: {
              include: {
                feeHead: { select: { code: true, name: true, category: true } },
              },
            },
            payments: {
              orderBy: { paymentDate: 'desc' },
              select: {
                id: true,
                receiptNo: true,
                amountPaise: true,
                paymentMode: true,
                paymentDate: true,
                remarks: true,
              },
            },
          },
        });
      });

      return reply.send({
        invoices: invoices.map((inv) => ({
          id: inv.id,
          studentId: inv.studentId,
          academicYearId: inv.academicYearId,
          totalPaise: inv.totalPaise.toString(),
          paidPaise: inv.paidPaise.toString(),
          totalRupees: (Number(inv.totalPaise) / 100).toFixed(2),
          paidRupees: (Number(inv.paidPaise) / 100).toFixed(2),
          dueDate: inv.dueDate.toISOString().split('T')[0],
          status: inv.status,
          items: inv.items.map((it) => ({
            id: it.id,
            feeHeadName: it.feeHead.name,
            feeHeadCode: it.feeHead.code,
            amountRupees: (Number(it.amountPaise) / 100).toFixed(2),
            discountRupees: (Number(it.discountPaise) / 100).toFixed(2),
          })),
          payments: inv.payments.map((p) => ({
            id: p.id,
            receiptNo: p.receiptNo,
            amountRupees: (Number(p.amountPaise) / 100).toFixed(2),
            paymentMode: p.paymentMode,
            paymentDate: p.paymentDate.toISOString().split('T')[0],
            remarks: p.remarks,
          })),
        })),
      });
    }
  );

  // GET /v1/parent/children/:studentId/attendance
  fastify.get(
    '/children/:studentId/attendance',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([SchoolRole.PARENT]),
        verifyParentStudentRelation,
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { studentId } = request.params as { studentId: string };

      const records = await withTenantContext(schoolId, (tx) => tx.attendanceRecord.findMany({
        where: { schoolId, studentId },
        orderBy: { attendanceDate: 'desc' },
        take: 30,
        select: {
          id: true,
          attendanceDate: true,
          status: true,
        },
      }));

      const summary = {
        total: records.length,
        present: records.filter((r) => r.status === 'PRESENT').length,
        absent: records.filter((r) => r.status === 'ABSENT').length,
        late: records.filter((r) => r.status === 'LATE').length,
        halfDay: records.filter((r) => r.status === 'HALF_DAY').length,
      };

      return reply.send({
        summary,
        records: records.map((r) => ({
          id: r.id,
          date: r.attendanceDate.toISOString().split('T')[0],
          status: r.status,
        })),
      });
    }
  );
}
