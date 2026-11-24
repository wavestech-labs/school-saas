import { FastifyInstance } from 'fastify';
import { SchoolRole, calculateSiblingConcession } from '@school-saas/contracts';
import { prisma, withTenantContext } from '@school-saas/db';
import { authenticateToken, requireActiveSchool, requireSchoolRole } from '../plugins/auth.js';
import crypto from 'node:crypto';

export async function schoolRoutes(fastify: FastifyInstance) {
  // Common hooks for all school-level routes
  fastify.addHook('preHandler', authenticateToken);
  fastify.addHook('preHandler', requireActiveSchool);

  // 1. Dashboard Overview Metrics (School Owner, Principal, Vice Principal, School Admin)
  fastify.get(
    '/overview',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;

      const [studentCount, staffCount, invoiceAgg] = await Promise.all([
        prisma.student.count({ where: { schoolId, status: 'ACTIVE' } }),
        prisma.schoolMembership.count({
          where: {
            schoolId,
            role: {
              in: [
                SchoolRole.TEACHER,
                SchoolRole.CLASS_TEACHER,
                SchoolRole.SCHOOL_ADMIN,
                SchoolRole.PRINCIPAL,
                SchoolRole.VICE_PRINCIPAL,
                SchoolRole.ACCOUNTANT,
              ],
            },
          },
        }),
        prisma.feeInvoice.aggregate({
          where: { schoolId },
          _sum: { totalPaise: true, paidPaise: true },
          _count: { id: true },
        }),
      ]);

      const today = new Date().toISOString().split('T')[0];
      const todayAttendance = await prisma.attendanceRecord.count({
        where: {
          schoolId,
          attendanceDate: new Date(today),
          status: 'PRESENT',
        },
      });

      const totalCollectionPaise = invoiceAgg._sum.paidPaise || BigInt(0);
      const totalBilledPaise = invoiceAgg._sum.totalPaise || BigInt(0);
      const pendingPaise = totalBilledPaise > totalCollectionPaise ? totalBilledPaise - totalCollectionPaise : BigInt(0);

      return reply.send({
        schoolName: request.schoolContext!.name,
        schoolCode: request.schoolContext!.code,
        stats: {
          studentCount,
          staffCount,
          todayAttendancePresent: todayAttendance,
          totalCollectionRupees: (Number(totalCollectionPaise) / 100).toFixed(2),
          pendingDuesRupees: (Number(pendingPaise) / 100).toFixed(2),
          invoiceCount: invoiceAgg._count.id,
        },
      });
    }
  );

  // 2. Student Directory (Search & Filter)
  fastify.get(
    '/students',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.ACCOUNTANT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { search, classSection, limit = '100' } = request.query as {
        search?: string;
        classSection?: string;
        limit?: string;
      };

      const where: any = { schoolId };
      if (classSection && classSection !== 'ALL') {
        where.classSection = classSection;
      }
      if (search && search.trim()) {
        const query = search.trim();
        where.OR = [
          { fullName: { contains: query, mode: 'insensitive' } },
          { admissionNo: { contains: query, mode: 'insensitive' } },
        ];
      }

      const students = await prisma.student.findMany({
        where,
        take: parseInt(limit, 10),
        orderBy: [{ classSection: 'asc' }, { admissionNo: 'asc' }],
        select: {
          id: true,
          admissionNo: true,
          fullName: true,
          classSection: true,
          status: true,
          createdAt: true,
        },
      });

      return reply.send({ students });
    }
  );

  // 3. Create Single Student
  fastify.post(
    '/students',
    {
      preHandler: [requireSchoolRole([SchoolRole.SCHOOL_ADMIN, SchoolRole.ADMISSION_OFFICER])],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        admissionNo: string;
        fullName: string;
        classSection: string;
      };

      if (!body.admissionNo || !body.fullName || !body.classSection) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'admissionNo, fullName, and classSection are required',
        });
      }

      const student = await withTenantContext(schoolId, async (tx) => {
        return tx.student.create({
          data: {
            schoolId,
            admissionNo: body.admissionNo.trim(),
            fullName: body.fullName.trim(),
            classSection: body.classSection.trim(),
            status: 'ACTIVE',
          },
        });
      });

      return reply.status(201).send({ student });
    }
  );

  // 4. Bulk Import Students (CSV / JSON Roster)
  fastify.post(
    '/students/bulk',
    {
      preHandler: [requireSchoolRole([SchoolRole.SCHOOL_ADMIN, SchoolRole.ADMISSION_OFFICER])],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        students: Array<{
          admissionNo: string;
          fullName: string;
          classSection: string;
        }>;
      };

      if (!body.students || !Array.isArray(body.students) || body.students.length === 0) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'A non-empty students array is required',
        });
      }

      const created = await withTenantContext(schoolId, async (tx) => {
        const results = [];
        for (const item of body.students) {
          if (!item.admissionNo || !item.fullName || !item.classSection) continue;
          const s = await tx.student.upsert({
            where: {
              schoolId_admissionNo: {
                schoolId,
                admissionNo: item.admissionNo.trim(),
              },
            },
            update: {
              fullName: item.fullName.trim(),
              classSection: item.classSection.trim(),
            },
            create: {
              schoolId,
              admissionNo: item.admissionNo.trim(),
              fullName: item.fullName.trim(),
              classSection: item.classSection.trim(),
              status: 'ACTIVE',
            },
          });
          results.push(s);
        }
        return results;
      });

      return reply.status(201).send({
        success: true,
        count: created.length,
        message: `Successfully processed ${created.length} students into roster.`,
      });
    }
  );

  // 5. Staff Directory
  fastify.get(
    '/staff',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;

      const memberships = await prisma.schoolMembership.findMany({
        where: { schoolId },
        include: {
          user: {
            select: { id: true, email: true, isActive: true, createdAt: true },
          },
        },
        orderBy: { role: 'asc' },
      });

      const staff = memberships.map((m) => ({
        id: m.id,
        userId: m.user.id,
        email: m.user.email,
        role: m.role,
        isActive: m.user.isActive,
        joinedAt: m.createdAt,
      }));

      return reply.send({ staff });
    }
  );

  // 6. Distinct Classes in School
  fastify.get(
    '/classes',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.ACCOUNTANT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const records = await prisma.student.findMany({
        where: { schoolId },
        select: { classSection: true },
        distinct: ['classSection'],
        orderBy: { classSection: 'asc' },
      });

      const classes = records.map((r) => r.classSection).filter(Boolean);
      return reply.send({ classes });
    }
  );

  // 7. Cashier Quick Student Lookup & Sibling Calculation
  fastify.get(
    '/cashier/student/:admissionNo',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.ACCOUNTANT,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.SCHOOL_OWNER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { admissionNo } = request.params as { admissionNo: string };

      const student = await prisma.student.findFirst({
        where: { schoolId, admissionNo: admissionNo.trim() },
        include: {
          guardians: {
            include: {
              guardian: { select: { id: true, email: true } },
            },
          },
        },
      });

      if (!student) {
        return reply.status(404).send({ error: 'STUDENT_NOT_FOUND', message: 'Student admission number not found' });
      }

      // Check siblings via shared guardians
      const guardianUserIds = student.guardians.map((g) => g.guardianUserId);
      const siblingCount =
        guardianUserIds.length > 0
          ? await prisma.studentGuardian.count({
              where: {
                schoolId,
                guardianUserId: { in: guardianUserIds },
                studentId: { not: student.id },
              },
            })
          : 0;

      // Invoices
      const invoices = await prisma.feeInvoice.findMany({
        where: { schoolId, studentId: student.id },
        orderBy: { dueDate: 'asc' },
      });

      // Calculate sibling concession on standard fee (e.g. 1000000 paise / Rs 10,000)
      const baseFee = BigInt(1000000);
      const siblingRank = siblingCount > 0 ? 1 : 0; // 0 for 1st child, 1 for 2nd child
      const concession = calculateSiblingConcession(siblingRank, baseFee);

      return reply.send({
        student: {
          id: student.id,
          admissionNo: student.admissionNo,
          fullName: student.fullName,
          classSection: student.classSection,
          status: student.status,
          siblingCount,
          siblingConcessionPercent: concession.discountPercent,
          guardian: student.guardians[0]?.guardian.email || 'None linked',
        },
        invoices: invoices.map((inv) => ({
          id: inv.id,
          totalPaise: inv.totalPaise.toString(),
          paidPaise: inv.paidPaise.toString(),
          totalRupees: (Number(inv.totalPaise) / 100).toFixed(2),
          paidRupees: (Number(inv.paidPaise) / 100).toFixed(2),
          status: inv.status,
          dueDate: inv.dueDate.toISOString().split('T')[0],
        })),
      });
    }
  );

  // 8. Cashier Fee Payment Collection (Exact Integer Paise)
  fastify.post(
    '/cashier/collect',
    {
      preHandler: [requireSchoolRole([SchoolRole.ACCOUNTANT, SchoolRole.SCHOOL_ADMIN])],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const cashierUserId = request.userPayload!.userId;
      const body = request.body as {
        invoiceId: string;
        amountPaise: string; // BigInt serialized
        paymentMode: string;
        remarks?: string;
      };

      if (!body.invoiceId || !body.amountPaise) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'invoiceId and amountPaise are required',
        });
      }

      const amountToPay = BigInt(body.amountPaise);
      if (amountToPay <= BigInt(0)) {
        return reply.status(400).send({ error: 'INVALID_AMOUNT', message: 'Payment amount must be greater than 0' });
      }

      const result = await withTenantContext(schoolId, async (tx) => {
        const invoice = await tx.feeInvoice.findFirstOrThrow({
          where: { id: body.invoiceId, schoolId },
          include: { student: true },
        });

        const newPaid = invoice.paidPaise + amountToPay;
        if (newPaid > invoice.totalPaise) {
          throw new Error('Overpayment not allowed: amount exceeds outstanding balance.');
        }

        const newStatus = newPaid >= invoice.totalPaise ? 'PAID' : 'PARTIALLY_PAID';

        const updatedInvoice = await tx.feeInvoice.update({
          where: { id: invoice.id },
          data: {
            paidPaise: newPaid,
            status: newStatus,
          },
        });

        const receiptNo = `REC-${Date.now().toString().slice(-6)}`;
        const receiptHash = crypto
          .createHash('sha256')
          .update(`${invoice.id}:${amountToPay}:${Date.now()}:${cashierUserId}`)
          .digest('hex');

        // Audit row for non-repudiation
        await tx.auditLog.create({
          data: {
            schoolId,
            actorUserId: cashierUserId,
            action: 'FEE_PAYMENT_COLLECTED',
            entityType: 'fee_invoices',
            entityId: invoice.id,
            details: {
              receiptNo,
              receiptHash,
              amountPaise: amountToPay.toString(),
              totalPaidPaise: newPaid.toString(),
              paymentMode: body.paymentMode || 'CASH',
              remarks: body.remarks || 'Cashier counter receipt',
            },
          },
        });

        return {
          invoice: updatedInvoice,
          receipt: {
            receiptNo,
            receiptHash,
            studentName: invoice.student.fullName,
            admissionNo: invoice.student.admissionNo,
            classSection: invoice.student.classSection,
            amountCollectedRupees: (Number(amountToPay) / 100).toFixed(2),
            remainingDuesRupees: (Number(invoice.totalPaise - newPaid) / 100).toFixed(2),
            paymentMode: body.paymentMode || 'CASH',
            collectedAt: new Date().toISOString(),
          },
        };
      });

      return reply.send(result);
    }
  );
}
