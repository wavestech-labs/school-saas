import { FastifyInstance } from 'fastify';
import { SchoolRole, calculateSiblingConcession } from '@school-saas/contracts';
import { prisma, withTenantContext } from '@school-saas/db';
import { authenticateToken, requireActiveSchool, requireSchoolRole } from '../plugins/auth.js';
import { sendMailForSchool, sendMailIfConfigured } from '../lib/mailer.js';
import crypto from 'node:crypto';
import { hashPassword } from '../lib/password.js';

const ALLOWED_STAFF_ROLES = new Set<string>([
  SchoolRole.SCHOOL_OWNER,
  SchoolRole.PRINCIPAL,
  SchoolRole.VICE_PRINCIPAL,
  SchoolRole.SCHOOL_ADMIN,
  SchoolRole.ADMISSION_OFFICER,
  SchoolRole.ACADEMIC_COORDINATOR,
  SchoolRole.TEACHER,
  SchoolRole.CLASS_TEACHER,
  SchoolRole.EXAM_CONTROLLER,
  SchoolRole.ACCOUNTANT,
]);

const TEACHING_ELIGIBLE_ROLES = new Set<string>([
  SchoolRole.SCHOOL_OWNER,
  SchoolRole.PRINCIPAL,
  SchoolRole.VICE_PRINCIPAL,
  SchoolRole.SCHOOL_ADMIN,
  SchoolRole.ACADEMIC_COORDINATOR,
  SchoolRole.EXAM_CONTROLLER,
  SchoolRole.TEACHER,
  SchoolRole.CLASS_TEACHER,
]);

class FeePaymentConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FeePaymentConflictError';
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: unknown }).code === 'P2002';
}

async function getSchoolTodayDate(schoolId: string): Promise<Date> {
  const s = await prisma.school.findUnique({ where: { id: schoolId }, select: { timezone: true } });
  const tz = s?.timezone || 'Asia/Kolkata';
  try {
    const localYmd = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    return new Date(localYmd);
  } catch {
    return new Date(new Date().toISOString().split('T')[0]);
  }
}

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

      const todayDate = await getSchoolTodayDate(schoolId);
      const { studentCount, staffCount, invoiceAgg, todayAttendance } = await withTenantContext(schoolId, async (tx) => {
        const [studentCount, staffCount, invoiceAgg, todayAttendance] = await Promise.all([
          tx.student.count({ where: { schoolId, status: 'ACTIVE' } }),
          tx.schoolMembership.count({
            where: {
              schoolId,
              isActive: true,
              role: { in: [SchoolRole.TEACHER, SchoolRole.CLASS_TEACHER, SchoolRole.SCHOOL_ADMIN, SchoolRole.PRINCIPAL, SchoolRole.VICE_PRINCIPAL, SchoolRole.ACCOUNTANT] },
            },
          }),
          tx.feeInvoice.aggregate({
            where: { schoolId, status: { not: 'CANCELLED' } },
            _sum: { totalPaise: true, paidPaise: true },
            _count: { id: true },
          }),
          tx.attendanceRecord.count({ where: { schoolId, attendanceDate: todayDate, status: 'PRESENT' } }),
        ]);
        return { studentCount, staffCount, invoiceAgg, todayAttendance };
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
      const { search, classSection, status, limit = '100' } = request.query as {
        search?: string;
        classSection?: string;
        status?: string;
        limit?: string;
      };

      const where: any = { schoolId };
      if (status && status !== 'ALL') {
        where.status = status;
      } else if (!status) {
        where.status = 'ACTIVE';
      }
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

      const students = await withTenantContext(schoolId, (tx) => tx.student.findMany({
        where,
        take: parseInt(limit, 10),
        orderBy: [{ classSection: 'asc' }, { admissionNo: 'asc' }],
        select: {
          id: true,
          admissionNo: true,
          fullName: true,
          firstName: true,
          lastName: true,
          rollNumber: true,
          gender: true,
          classSection: true,
          status: true,
          createdAt: true,
        },
      }));

      return reply.send({ students });
    }
  );

  // Helper: Auto-generate next sequential admission number
  async function getNextAdmissionNumber(schoolId: string): Promise<string> {
    const currentYear = new Date().getFullYear();
    const count = await prisma.student.count({ where: { schoolId } });
    let seq = count + 1;
    let candidate = `ADM-${currentYear}-${String(seq).padStart(4, '0')}`;

    while (
      await prisma.student.findUnique({
        where: { schoolId_admissionNo: { schoolId, admissionNo: candidate } },
      })
    ) {
      seq++;
      candidate = `ADM-${currentYear}-${String(seq).padStart(4, '0')}`;
    }
    return candidate;
  }

  // 2b. Query Next Auto-Generated Admission Number
  fastify.get(
    '/students/next-admission-no',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const nextAdmissionNo = await getNextAdmissionNumber(schoolId);
      return reply.send({ nextAdmissionNo });
    }
  );

  // 3. Create Single Student (Individual Admission Process)
  fastify.post(
    '/students',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        admissionNo?: string;
        fullName?: string;
        firstName?: string;
        middleName?: string;
        lastName?: string;
        dateOfBirth?: string;
        gender?: string;
        bloodGroup?: string;
        category?: string;
        rollNumber?: string;
        apaarId?: string;
        penNumber?: string;
        previousSchoolName?: string;
        addressLine1?: string;
        city?: string;
        state?: string;
        pincode?: string;
        medicalAlerts?: string;
        allergies?: string;
        emergencyContactName?: string;
        emergencyContactPhone?: string;
        classId?: string;
        sectionId?: string;
        classSection?: string;
        academicYearId?: string;
        guardianName?: string;
        guardianMobile?: string;
        guardianEmail?: string;
        guardianRelation?: string;
      };

      const computedFullName = (
        body.fullName ||
        [body.firstName, body.middleName, body.lastName].filter(Boolean).join(' ')
      ).trim();

      if (!computedFullName || (!body.classSection && !body.classId)) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'fullName (or firstName) and class (or classSection) are required',
        });
      }

      const nameParts = computedFullName.split(/\s+/);
      const firstName = (body.firstName || nameParts[0] || computedFullName).trim();
      const middleName = body.middleName?.trim() || null;
      const lastName =
        body.lastName?.trim() || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : null);

      let admissionNo = (body.admissionNo || '').trim();
      if (!admissionNo) {
        admissionNo = await getNextAdmissionNumber(schoolId);
      }

      const fullName = computedFullName;
      let resolvedClassId: string | null = body.classId || null;
      let resolvedSectionId: string | null = body.sectionId || null;
      let finalClassSection = (body.classSection || '').trim();

      // Resolve relational class & section references
      if (resolvedClassId) {
        const cls = await prisma.schoolClass.findFirst({
          where: { id: resolvedClassId, schoolId },
          include: { sections: true },
        });

        if (!cls) {
          return reply.status(400).send({
            error: 'INVALID_CLASS',
            message: 'Selected class does not exist in this school',
          });
        }

        let sec = null;
        if (resolvedSectionId) {
          sec = cls.sections.find((s) => s.id === resolvedSectionId);
          if (!sec) {
            return reply.status(400).send({
              error: 'INVALID_SECTION',
              message: 'Selected section does not belong to the selected class.',
            });
          }
        } else if (cls.sections.length > 0) {
          sec = cls.sections[0];
          resolvedSectionId = sec.id;
        }

        finalClassSection = sec ? `${cls.name} - ${sec.name}` : cls.name;
      } else if (finalClassSection) {
        // Find or create relational SchoolClass and ClassSection to ensure referential integrity
        const parts = finalClassSection.split(/[-–/]/).map((p) => p.trim());
        const className = parts[0] || finalClassSection;
        const sectionName = parts[1] || 'A';

        const cls = await prisma.schoolClass.upsert({
          where: { schoolId_name: { schoolId, name: className } },
          update: {},
          create: { schoolId, name: className },
        });
        resolvedClassId = cls.id;

        const sec = await prisma.classSection.upsert({
          where: { schoolId_classId_name: { schoolId, classId: cls.id, name: sectionName } },
          update: {},
          create: { schoolId, classId: cls.id, name: sectionName },
        });
        resolvedSectionId = sec.id;
      }

      // Resolve Active Academic Year
      let resolvedAcademicYearId = body.academicYearId || null;
      if (!resolvedAcademicYearId) {
        const activeYear = await prisma.academicYear.findFirst({
          where: { schoolId, isCurrent: true },
        });
        resolvedAcademicYearId = activeYear ? activeYear.id : null;
      }
      if (resolvedAcademicYearId) {
        const academicYear = await prisma.academicYear.findFirst({
          where: { id: resolvedAcademicYearId, schoolId },
          select: { id: true },
        });
        if (!academicYear) {
          return reply.status(400).send({
            error: 'INVALID_ACADEMIC_YEAR',
            message: 'Selected academic year does not belong to this school.',
          });
        }
      }

      // Check unique admissionNo in this school
      const existing = await prisma.student.findUnique({
        where: {
          schoolId_admissionNo: { schoolId, admissionNo },
        },
      });

      if (existing) {
        return reply.status(409).send({
          error: 'DUPLICATE_ADMISSION_NO',
          message: `Student with Admission Number "${admissionNo}" already exists in this school.`,
        });
      }

      const result = await prisma.$transaction(async (tx) => {
        const mainCampus = await tx.schoolCampus.findFirst({
          where: { schoolId, isMainCampus: true },
          select: { id: true },
        });

        const student = await tx.student.create({
          data: {
            schoolId,
            campusId: mainCampus?.id || null,
            admissionNo,
            firstName,
            middleName,
            lastName,
            fullName,
            dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null,
            gender: body.gender || null,
            bloodGroup: body.bloodGroup || null,
            category: body.category || null,
            rollNumber: body.rollNumber || null,
            apaarId: body.apaarId || null,
            penNumber: body.penNumber || null,
            previousSchoolName: body.previousSchoolName || null,
            addressLine1: body.addressLine1 || null,
            city: body.city || null,
            state: body.state || null,
            pincode: body.pincode || null,
            medicalAlerts: body.medicalAlerts || null,
            allergies: body.allergies || null,
            emergencyContactName: body.emergencyContactName || null,
            emergencyContactPhone: body.emergencyContactPhone || null,
            admissionDate: new Date(),
            classSection: finalClassSection,
            classId: resolvedClassId,
            sectionId: resolvedSectionId,
            academicYearId: resolvedAcademicYearId,
            status: 'ACTIVE',
          },
        });

        // Create initial historical enrollment row if academic year is active
        if (resolvedAcademicYearId) {
          await tx.studentEnrollment.create({
            data: {
              schoolId,
              campusId: mainCampus?.id || null,
              studentId: student.id,
              academicYearId: resolvedAcademicYearId,
              classId: resolvedClassId,
              sectionId: resolvedSectionId,
              rollNumber: body.rollNumber || null,
              admissionNo,
              enrollmentStatus: 'ACTIVE',
            },
          });
        }

        // Link guardian (supports both decoupled Guardian master + optional User portal login)
        const hasGuardianInput =
          Boolean(body.guardianEmail?.trim()) ||
          Boolean(body.guardianName?.trim()) ||
          Boolean(body.guardianMobile?.trim());

        if (hasGuardianInput) {
          let guardianUserId: string | null = null;
          const guardianEmail = body.guardianEmail?.trim().toLowerCase() || null;

          if (guardianEmail) {
            const tempPass = `Nvx@${crypto.randomBytes(4).toString('hex')}`;
            const defaultHash = await hashPassword(tempPass);
            const guardianUser = await tx.user.upsert({
              where: { email: guardianEmail },
              update: { isActive: true },
              create: {
                email: guardianEmail,
                name: body.guardianName?.trim() || undefined,
                phone: body.guardianMobile?.trim() || undefined,
                passwordHash: defaultHash,
                mustChangePassword: true,
                isActive: true,
              },
            });
            guardianUserId = guardianUser.id;

            // Never downgrade an existing Staff / Principal / Owner role to PARENT
            const existingMembership = await tx.schoolMembership.findUnique({
              where: {
                schoolId_userId: { schoolId, userId: guardianUser.id },
              },
            });
            if (!existingMembership) {
              await tx.schoolMembership.create({
                data: {
                  schoolId,
                  userId: guardianUser.id,
                  role: SchoolRole.PARENT,
                  isActive: true,
                },
              });
            } else if (!existingMembership.isActive) {
              await tx.schoolMembership.update({
                where: { id: existingMembership.id },
                data: { isActive: true },
              });
            }
          }

          const gFullName = (
            body.guardianName?.trim() ||
            (guardianEmail ? guardianEmail.split('@')[0] : 'Parent / Guardian')
          ).trim();
          const gParts = gFullName.split(/\s+/);
          const gCode = `GRD-${admissionNo}-${Date.now().toString().slice(-4)}`;
          const relType = (body.guardianRelation || 'GUARDIAN').toUpperCase();

          const guardianRecord = await tx.guardian.create({
            data: {
              schoolId,
              userId: guardianUserId,
              guardianCode: gCode,
              firstName: gParts[0] || gFullName,
              lastName: gParts.length > 1 ? gParts.slice(1).join(' ') : null,
              fullName: gFullName,
              relationshipType: relType,
              mobileNumber: body.guardianMobile?.trim() || 'NOT_PROVIDED',
              email: guardianEmail,
            },
          });

          await tx.studentGuardian.create({
            data: {
              schoolId,
              studentId: student.id,
              guardianId: guardianRecord.id,
              guardianUserId,
              relation: relType,
              isPrimaryGuardian: true,
              isFeeResponsible: true,
            },
          });
        }

        // Audit Log
        await tx.auditLog.create({
          data: {
            schoolId,
            actorUserId: request.userPayload!.userId,
            action: 'STUDENT_ADMISSION_REGISTERED',
            entityType: 'students',
            entityId: student.id,
            details: {
              admissionNo: student.admissionNo,
              fullName: student.fullName,
              classSection: student.classSection,
              guardianLinked: hasGuardianInput,
            },
          },
        });

        await tx.notification.create({
          data: {
            schoolId,
            notificationType: 'ADMISSION',
            priority: 'NORMAL',
            title: 'New Student Admitted',
            message: `${student.fullName} (${student.admissionNo}) enrolled in ${student.classSection}.`,
            actionHref: '/admin/students',
          },
        });

        return student;
      });

      return reply.status(201).send({ student: result });
    }
  );

  // 3b. Get Complete Student Profile (Role-Gated — includes Restricted & History)
  fastify.get(
    '/students/:studentId/profile',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { studentId } = request.params as { studentId: string };

      const student = await prisma.student.findFirst({
        where: { id: studentId, schoolId },
        include: {
          guardians: {
            include: {
              guardianInfo: true,
              guardian: { select: { id: true, email: true, name: true, phone: true } },
            },
          },
          enrollments: {
            orderBy: { createdAt: 'desc' },
            include: {
              academicYear: { select: { id: true, name: true } },
              schoolClass: { select: { id: true, name: true } },
              section: { select: { id: true, name: true } },
            },
          },
          promotions: {
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      if (!student) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Student not found' });
      }

      return reply.send({ student });
    }
  );

  // 3c. Update Student Profile (Personal, Compliance, Address, Medical)
  fastify.patch(
    '/students/:studentId/profile',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { studentId } = request.params as { studentId: string };
      const body = request.body as Record<string, any>;

      const existing = await prisma.student.findFirst({
        where: { id: studentId, schoolId },
      });
      if (!existing) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Student not found' });
      }

      const firstName = body.firstName !== undefined ? String(body.firstName).trim() : existing.firstName;
      const middleName = body.middleName !== undefined ? (body.middleName ? String(body.middleName).trim() : null) : existing.middleName;
      const lastName = body.lastName !== undefined ? (body.lastName ? String(body.lastName).trim() : null) : existing.lastName;
      const computedFullName =
        [firstName, middleName, lastName].filter(Boolean).join(' ').trim() || existing.fullName;

      const updated = await prisma.$transaction(async (tx) => {
        const s = await tx.student.update({
          where: { id: studentId },
          data: {
            firstName,
            middleName,
            lastName,
            fullName: computedFullName,
            dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : body.dateOfBirth === null ? null : undefined,
            gender: body.gender !== undefined ? body.gender || null : undefined,
            bloodGroup: body.bloodGroup !== undefined ? body.bloodGroup || null : undefined,
            nationality: body.nationality !== undefined ? body.nationality || 'Indian' : undefined,
            religion: body.religion !== undefined ? body.religion || null : undefined,
            motherTongue: body.motherTongue !== undefined ? body.motherTongue || null : undefined,
            birthCertificateNumber: body.birthCertificateNumber !== undefined ? body.birthCertificateNumber || null : undefined,
            apaarId: body.apaarId !== undefined ? body.apaarId || null : undefined,
            penNumber: body.penNumber !== undefined ? body.penNumber || null : undefined,
            previousSchoolName: body.previousSchoolName !== undefined ? body.previousSchoolName || null : undefined,
            previousClass: body.previousClass !== undefined ? body.previousClass || null : undefined,
            previousTcNumber: body.previousTcNumber !== undefined ? body.previousTcNumber || null : undefined,
            personalEmail: body.personalEmail !== undefined ? body.personalEmail || null : undefined,
            studentMobile: body.studentMobile !== undefined ? body.studentMobile || null : undefined,
            addressLine1: body.addressLine1 !== undefined ? body.addressLine1 || null : undefined,
            city: body.city !== undefined ? body.city || null : undefined,
            state: body.state !== undefined ? body.state || null : undefined,
            pincode: body.pincode !== undefined ? body.pincode || null : undefined,
            rollNumber: body.rollNumber !== undefined ? body.rollNumber || null : undefined,
            category: body.category !== undefined ? body.category || null : undefined,
            houseName: body.houseName !== undefined ? body.houseName || null : undefined,
            streamName: body.streamName !== undefined ? body.streamName || null : undefined,
            medicalAlerts: body.medicalAlerts !== undefined ? body.medicalAlerts || null : undefined,
            allergies: body.allergies !== undefined ? body.allergies || null : undefined,
            chronicConditions: body.chronicConditions !== undefined ? body.chronicConditions || null : undefined,
            emergencyInstructions: body.emergencyInstructions !== undefined ? body.emergencyInstructions || null : undefined,
            emergencyContactName: body.emergencyContactName !== undefined ? body.emergencyContactName || null : undefined,
            emergencyContactPhone: body.emergencyContactPhone !== undefined ? body.emergencyContactPhone || null : undefined,
          },
        });

        await tx.auditLog.create({
          data: {
            schoolId,
            actorUserId: request.userPayload!.userId,
            action: 'STUDENT_PROFILE_UPDATED',
            entityType: 'students',
            entityId: studentId,
            details: { updatedFields: Object.keys(body) },
          },
        });

        return s;
      });

      return reply.send({ student: updated });
    }
  );

  // 3d. Add Guardian to Student (Supports non-login Guardians + optional Portal Invite)
  fastify.post(
    '/students/:studentId/guardians',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { studentId } = request.params as { studentId: string };
      const body = request.body as {
        fullName: string;
        relation: string;
        mobileNumber: string;
        email?: string;
        occupation?: string;
        isPrimaryGuardian?: boolean;
        isFeeResponsible?: boolean;
      };

      if (!body.fullName || !body.mobileNumber || !body.relation) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'fullName, relation, and mobileNumber are required',
        });
      }

      const student = await prisma.student.findFirst({ where: { id: studentId, schoolId } });
      if (!student) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Student not found' });
      }

      if (body.email?.trim()) {
        const existingUser = await prisma.user.findUnique({
          where: { email: body.email.trim().toLowerCase() },
          select: { id: true },
        });
        if (existingUser) {
          const alreadyLinked = await prisma.studentGuardian.findUnique({
            where: {
              schoolId_guardianUserId_studentId: {
                schoolId,
                guardianUserId: existingUser.id,
                studentId,
              },
            },
          });
          if (alreadyLinked) {
            return reply.status(409).send({
              error: 'DUPLICATE_GUARDIAN_LINK',
              message: 'This guardian user is already linked to this student.',
            });
          }
        }
      }

      const created = await prisma.$transaction(async (tx) => {
        let guardianUserId: string | null = null;
        const email = body.email?.trim().toLowerCase() || null;

        if (email) {
          const tempPass = `Nvx@${crypto.randomBytes(4).toString('hex')}`;
          const defaultHash = await hashPassword(tempPass);
          const u = await tx.user.upsert({
            where: { email },
            update: { isActive: true },
            create: {
              email,
              name: body.fullName.trim(),
              phone: body.mobileNumber.trim(),
              passwordHash: defaultHash,
              mustChangePassword: true,
              isActive: true,
            },
          });
          guardianUserId = u.id;

          // Never overwrite an existing Staff / Principal / Owner role with PARENT
          const existingMembership = await tx.schoolMembership.findUnique({
            where: { schoolId_userId: { schoolId, userId: u.id } },
          });
          if (!existingMembership) {
            await tx.schoolMembership.create({
              data: { schoolId, userId: u.id, role: SchoolRole.PARENT, isActive: true },
            });
          } else if (!existingMembership.isActive) {
            await tx.schoolMembership.update({
              where: { id: existingMembership.id },
              data: { isActive: true },
            });
          }
        }

        const parts = body.fullName.trim().split(/\s+/);
        const guardianRecord = await tx.guardian.create({
          data: {
            schoolId,
            userId: guardianUserId,
            guardianCode: `GRD-${student.admissionNo}-${Date.now().toString().slice(-4)}`,
            firstName: parts[0] || body.fullName.trim(),
            lastName: parts.length > 1 ? parts.slice(1).join(' ') : null,
            fullName: body.fullName.trim(),
            relationshipType: body.relation.toUpperCase(),
            mobileNumber: body.mobileNumber.trim(),
            email,
            occupation: body.occupation?.trim() || null,
          },
        });

        const link = await tx.studentGuardian.create({
          data: {
            schoolId,
            studentId,
            guardianId: guardianRecord.id,
            guardianUserId,
            relation: body.relation.toUpperCase(),
            isPrimaryGuardian: Boolean(body.isPrimaryGuardian),
            isFeeResponsible: Boolean(body.isFeeResponsible),
          },
          include: { guardianInfo: true },
        });

        return link;
      });

      return reply.status(201).send({ guardianLink: created });
    }
  );

  // 4. Pre-Import Verification & Duplicate Check Engine
  fastify.post(
    '/students/verify-import',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
        ]),
      ],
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

      if (!body.students || !Array.isArray(body.students)) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'A valid students array is required for verification',
        });
      }

      // Query existing admission numbers in this school
      const existingStudents = await prisma.student.findMany({
        where: { schoolId },
        select: { admissionNo: true },
      });
      const existingDbSet = new Set(existingStudents.map((s) => s.admissionNo.toLowerCase().trim()));

      // Query configured classes and sections
      const schoolClasses = await withTenantContext(schoolId, (tx) => tx.schoolClass.findMany({
        where: { schoolId },
        include: { sections: true },
      }));

      const seenInPayload = new Set<string>();
      let autoSeqCount = existingStudents.length + 1;
      const currentYear = new Date().getFullYear();

      const rows: Array<{
        rowNumber: number;
        admissionNo: string;
        fullName: string;
        classSection: string;
        isValid: boolean;
        errors: string[];
        status: 'VALID' | 'DUPLICATE_IN_DB' | 'DUPLICATE_IN_FILE' | 'MISSING_FIELD' | 'INVALID_CLASS';
      }> = [];

      let validCount = 0;
      let errorCount = 0;

      body.students.forEach((item, idx) => {
        const rowNum = idx + 1;
        const errors: string[] = [];
        let status: 'VALID' | 'DUPLICATE_IN_DB' | 'DUPLICATE_IN_FILE' | 'MISSING_FIELD' | 'INVALID_CLASS' = 'VALID';

        let adm = (item.admissionNo || '').trim();
        const name = (item.fullName || '').trim();
        const cls = (item.classSection || '').trim();

        // Auto-assign sequential candidate if empty
        if (!adm) {
          let cand = `ADM-${currentYear}-${String(autoSeqCount++).padStart(4, '0')}`;
          while (existingDbSet.has(cand.toLowerCase()) || seenInPayload.has(cand.toLowerCase())) {
            cand = `ADM-${currentYear}-${String(autoSeqCount++).padStart(4, '0')}`;
          }
          adm = cand;
        }

        if (!name) errors.push('Missing Full Name');
        if (!cls) errors.push('Missing Class-Section');

        if (errors.length > 0) {
          status = 'MISSING_FIELD';
        } else {
          // Check class dependency if school classes are already registered
          if (schoolClasses.length > 0) {
            const normalizedCls = cls.toLowerCase();
            const matchedClass = schoolClasses.find(
              (c) =>
                normalizedCls.startsWith(c.name.toLowerCase()) ||
                c.name.toLowerCase().startsWith(normalizedCls.split('-')[0].trim())
            );
            if (!matchedClass) {
              status = 'INVALID_CLASS';
              errors.push(
                `Unrecognized class "${cls}". Must match configured school class (e.g. ${schoolClasses
                  .map((c) => c.name)
                  .join(', ')}).`
              );
            }
          }

          const lowerAdm = adm.toLowerCase();
          if (seenInPayload.has(lowerAdm)) {
            status = 'DUPLICATE_IN_FILE';
            errors.push(`Duplicate in file: Admission number "${adm}" appears multiple times in upload.`);
          } else if (existingDbSet.has(lowerAdm)) {
            status = 'DUPLICATE_IN_DB';
            errors.push(`Duplicate in database: Student with Admission "${adm}" already exists in this school.`);
          } else {
            seenInPayload.add(lowerAdm);
          }
        }

        const isValid = errors.length === 0;
        if (isValid) {
          validCount++;
        } else {
          errorCount++;
        }

        rows.push({
          rowNumber: rowNum,
          admissionNo: adm,
          fullName: name,
          classSection: cls,
          isValid,
          errors,
          status,
        });
      });

      return reply.send({
        summary: {
          total: rows.length,
          validCount,
          errorCount,
        },
        rows,
      });
    }
  );

  // 4b. Bulk Import Students (CSV / JSON Roster) with Relational Integrity
  fastify.post(
    '/students/bulk',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
        ]),
      ],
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

      const activeYear = await prisma.academicYear.findFirst({
        where: { schoolId, isCurrent: true },
      });

      const schoolClasses = await withTenantContext(schoolId, (tx) => tx.schoolClass.findMany({
        where: { schoolId },
        include: { sections: true },
      }));

      const created = await withTenantContext(schoolId, async (tx) => {
        const results = [];
        let autoSeq = (await tx.student.count({ where: { schoolId } })) + 1;
        const currentYear = new Date().getFullYear();

        for (const item of body.students) {
          if (!item.fullName || !item.classSection) continue;
          let adm = (item.admissionNo || '').trim();
          if (!adm) {
            let cand = `ADM-${currentYear}-${String(autoSeq++).padStart(4, '0')}`;
            while (
              await tx.student.findUnique({
                where: { schoolId_admissionNo: { schoolId, admissionNo: cand } },
              })
            ) {
              cand = `ADM-${currentYear}-${String(autoSeq++).padStart(4, '0')}`;
            }
            adm = cand;
          }

          // Resolve class and section relationally
          const rawClassSec = item.classSection.trim();
          let matchedClass = schoolClasses.find(
            (c) =>
              rawClassSec.toLowerCase().startsWith(c.name.toLowerCase()) ||
              c.name.toLowerCase().startsWith(rawClassSec.split('-')[0].trim())
          );

          if (!matchedClass) {
            // Auto-provision class if none exists with that name
            const parsedClassName = rawClassSec.includes('-')
              ? rawClassSec.split('-')[0].trim()
              : rawClassSec;
            matchedClass = await tx.schoolClass.upsert({
              where: { schoolId_name: { schoolId, name: parsedClassName } },
              update: {},
              create: {
                schoolId,
                name: parsedClassName,
                numericOrder: 1,
              },
              include: { sections: true },
            });
          }

          // Resolve section
          const parsedSecName = rawClassSec.includes('-')
            ? rawClassSec.split('-')[1].trim()
            : 'A';
          let matchedSection = matchedClass.sections?.find(
            (s) => s.name.toLowerCase() === parsedSecName.toLowerCase()
          );

          if (!matchedSection) {
            matchedSection = await tx.classSection.upsert({
              where: {
                schoolId_classId_name: {
                  schoolId,
                  classId: matchedClass.id,
                  name: parsedSecName,
                },
              },
              update: {},
              create: {
                schoolId,
                classId: matchedClass.id,
                name: parsedSecName,
                capacity: 40,
              },
            });
          }

          const s = await tx.student.upsert({
            where: {
              schoolId_admissionNo: {
                schoolId,
                admissionNo: adm,
              },
            },
            update: {
              fullName: item.fullName.trim(),
              classSection: `${matchedClass.name} - ${matchedSection.name}`,
              classId: matchedClass.id,
              sectionId: matchedSection.id,
              academicYearId: activeYear?.id,
            },
            create: {
              schoolId,
              admissionNo: adm,
              fullName: item.fullName.trim(),
              classSection: `${matchedClass.name} - ${matchedSection.name}`,
              classId: matchedClass.id,
              sectionId: matchedSection.id,
              academicYearId: activeYear?.id,
              status: 'ACTIVE',
            },
          });
          results.push(s);
        }

        await tx.auditLog.create({
          data: {
            schoolId,
            actorUserId: request.userPayload!.userId,
            action: 'STUDENTS_BULK_IMPORTED',
            entityType: 'students',
            entityId: `batch-${Date.now()}`,
            details: { count: results.length },
          },
        });

        return results;
      });

      return reply.status(201).send({
        success: true,
        count: created.length,
        message: `Successfully processed ${created.length} students into master roster with verified relational integrity.`,
      });
    }
  );

  // 4c. Class Performance & Pass/Fail Status for Promotion
  fastify.get(
    '/students/class-performance/:classSection',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { classSection } = request.params as { classSection: string };

      const students = await prisma.student.findMany({
        where: {
          schoolId,
          status: 'ACTIVE',
          OR: [
            { classId: classSection },
            { sectionId: classSection },
            { classSection: classSection },
            { schoolClass: { name: classSection } },
          ],
        },
        orderBy: { admissionNo: 'asc' },
        include: {
          schoolClass: { select: { id: true, name: true } },
          section: { select: { id: true, name: true } },
          studentMarks: {
            select: {
              marksObtained: true,
              grade: true,
              assessment: { select: { maxMarks: true } },
            },
          },
        },
      });

      const roster = students.map((s) => {
        let avgMarks = 0;
        let isPassed = true;
        if (s.studentMarks.length > 0) {
          const totalPct = s.studentMarks.reduce(
            (acc: number, m: { marksObtained: number; assessment?: { maxMarks: number } | null }) => {
              const max = Number(m.assessment?.maxMarks || 100);
              const pct = max > 0 ? (Number(m.marksObtained) / max) * 100 : 0;
              return acc + pct;
            },
            0
          );
          avgMarks = Math.round(totalPct / s.studentMarks.length);
          // Standard passing threshold (33%)
          isPassed = avgMarks >= 33;
        }

        return {
          id: s.id,
          admissionNo: s.admissionNo,
          fullName: s.fullName,
          classSection: s.classSection || `${s.schoolClass?.name || 'Class'} - ${s.section?.name || 'A'}`,
          classId: s.classId,
          sectionId: s.sectionId,
          avgMarks,
          hasMarks: s.studentMarks.length > 0,
          isPassed,
        };
      });

      return reply.send({ students: roster });
    }
  );

  // 4d. Bulk Student Class Promotion with Relational Integrity
  fastify.post(
    '/students/promote',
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
      const body = request.body as {
        studentIds: string[];
        sourceClassId?: string;
        sourceClass: string;
        targetClass: string;
        targetClassId?: string;
        targetSectionId?: string;
        targetAcademicYearId?: string;
      };

      if (!body.studentIds || !Array.isArray(body.studentIds) || body.studentIds.length === 0) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'At least one student must be selected for promotion',
        });
      }

      if (!body.targetClass || !body.targetClass.trim()) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Target class-section is required',
        });
      }

      const targetClass = body.targetClass.trim();
      const isGraduation = targetClass.toUpperCase() === 'GRADUATED' || targetClass.toUpperCase() === 'ALUMNI';

      // Resolve every relational destination inside the active tenant before writing.
      // The UI sends IDs, but they must never be trusted without a school ownership check.
      if (body.targetAcademicYearId) {
        const targetYear = await prisma.academicYear.findFirst({
          where: { id: body.targetAcademicYearId, schoolId },
          select: { id: true },
        });
        if (!targetYear) {
          return reply.status(400).send({
            error: 'VALIDATION_ERROR',
            message: 'The selected academic year does not belong to this school.',
          });
        }
      }

      if (body.sourceClassId) {
        const sourceClass = await prisma.schoolClass.findFirst({
          where: { id: body.sourceClassId, schoolId },
          select: { id: true },
        });
        if (!sourceClass) {
          return reply.status(400).send({
            error: 'VALIDATION_ERROR',
            message: 'The selected source class does not belong to this school.',
          });
        }
      }

      let resolvedClassId = body.targetClassId;
      let resolvedSectionId = body.targetSectionId;

      if (!isGraduation && (!resolvedClassId || !resolvedSectionId)) {
        // Resolve or create target class
        const schoolClasses = await prisma.schoolClass.findMany({
          where: { schoolId },
          include: { sections: true },
        });

        const matched = schoolClasses.find(
          (c) =>
            targetClass.toLowerCase().startsWith(c.name.toLowerCase()) ||
            c.name.toLowerCase().startsWith(targetClass.split('-')[0].trim())
        );

        if (matched) {
          resolvedClassId = matched.id;
          resolvedSectionId = matched.sections[0]?.id;
        }
      }

      if (!isGraduation && resolvedClassId) {
        const destinationClass = await prisma.schoolClass.findFirst({
          where: { id: resolvedClassId, schoolId },
          select: { id: true },
        });
        if (!destinationClass) {
          return reply.status(400).send({
            error: 'VALIDATION_ERROR',
            message: 'The selected destination class does not belong to this school.',
          });
        }

        if (resolvedSectionId) {
          const destinationSection = await prisma.classSection.findFirst({
            where: { id: resolvedSectionId, classId: resolvedClassId, schoolId },
            select: { id: true },
          });
          if (!destinationSection) {
            return reply.status(400).send({
              error: 'VALIDATION_ERROR',
              message: 'The selected destination section does not belong to the destination class.',
            });
          }
        }
      }

      if (!isGraduation && !resolvedClassId) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Choose a destination class that belongs to this school.',
        });
      }

      let result: { conflict: boolean; count: number };
      try {
        result = await prisma.$transaction(async (tx) => {
        const existingStudents = await tx.student.findMany({
          where: { schoolId, id: { in: body.studentIds } },
          select: {
            id: true,
            admissionNo: true,
            academicYearId: true,
            classId: true,
            sectionId: true,
            rollNumber: true,
            status: true,
            classSection: true,
          },
        });

        const sourceClassId = body.sourceClassId || existingStudents[0]?.classId || undefined;
        if (
          existingStudents.length !== new Set(body.studentIds).size ||
          existingStudents.some((student) =>
            student.status !== 'ACTIVE' ||
            (body.sourceClassId
              ? student.classId !== body.sourceClassId
              : student.classSection !== body.sourceClass)
          )
        ) {
          return { conflict: true as const, count: 0 };
        }

        const updateRes = await tx.student.updateMany({
          where: {
            schoolId,
            id: { in: body.studentIds },
            ...(body.sourceClassId ? { classId: sourceClassId } : { classSection: body.sourceClass }),
            status: 'ACTIVE',
          },
          data: {
            classSection: targetClass,
            classId: isGraduation ? null : resolvedClassId,
            sectionId: isGraduation ? null : resolvedSectionId,
            academicYearId: body.targetAcademicYearId || undefined,
            status: isGraduation ? 'GRADUATED' : 'ACTIVE',
          },
        });

        if (updateRes.count !== existingStudents.length) {
          throw new Error('PROMOTION_ROSTER_CHANGED');
        }

        // Preserve promotion & enrollment history without overwriting prior academic year records
        for (const st of existingStudents) {
          const fromYearId = st.academicYearId || body.targetAcademicYearId;
          const toYearId = body.targetAcademicYearId || st.academicYearId;

          if (fromYearId && toYearId) {
            await tx.studentPromotion.create({
              data: {
                schoolId,
                studentId: st.id,
                fromAcademicYearId: fromYearId,
                toAcademicYearId: toYearId,
                fromClassId: st.classId,
                fromSectionId: st.sectionId,
                toClassId: isGraduation ? null : resolvedClassId || null,
                toSectionId: isGraduation ? null : resolvedSectionId || null,
                previousRollNumber: st.rollNumber,
                promotionStatus: isGraduation ? 'COMPLETED' : 'PROMOTED',
                approvedBy: request.userPayload!.userId,
              },
            });

            if (body.targetAcademicYearId) {
              if (st.academicYearId && st.academicYearId !== body.targetAcademicYearId) {
                await tx.studentEnrollment.updateMany({
                  where: { schoolId, studentId: st.id, academicYearId: st.academicYearId },
                  data: {
                    enrollmentStatus: isGraduation ? 'COMPLETED' : 'PROMOTED',
                    promotionStatus: isGraduation ? 'COMPLETED' : 'PROMOTED',
                  },
                });
              }

              await tx.studentEnrollment.upsert({
                where: {
                  schoolId_studentId_academicYearId: {
                    schoolId,
                    studentId: st.id,
                    academicYearId: body.targetAcademicYearId,
                  },
                },
                update: {
                  classId: isGraduation ? null : resolvedClassId || null,
                  sectionId: isGraduation ? null : resolvedSectionId || null,
                  enrollmentStatus: isGraduation ? 'COMPLETED' : 'ACTIVE',
                },
                create: {
                  schoolId,
                  studentId: st.id,
                  academicYearId: body.targetAcademicYearId,
                  classId: isGraduation ? null : resolvedClassId || null,
                  sectionId: isGraduation ? null : resolvedSectionId || null,
                  admissionNo: st.admissionNo,
                  enrollmentStatus: isGraduation ? 'COMPLETED' : 'ACTIVE',
                },
              });
            }
          }
        }

        await tx.auditLog.create({
          data: {
            schoolId,
            actorUserId: request.userPayload!.userId,
            action: 'STUDENTS_PROMOTED_IN_BULK',
            entityType: 'students',
            entityId: `${body.sourceClass}->${targetClass}`,
            details: {
              sourceClass: body.sourceClass,
              targetClass,
              targetClassId: resolvedClassId,
              targetSectionId: resolvedSectionId,
              targetAcademicYearId: body.targetAcademicYearId,
              promotedCount: updateRes.count,
              studentIds: body.studentIds,
            },
          },
        });

          return { conflict: false as const, count: updateRes.count };
        });
      } catch (err: unknown) {
        if (err instanceof Error && err.message === 'PROMOTION_ROSTER_CHANGED') {
          return reply.status(409).send({
            error: 'STUDENT_ROSTER_CHANGED',
            message: 'The roster changed while promotion was running. No students were moved. Reload the roster and try again.',
          });
        }
        throw err;
      }

      if (result.conflict) {
        return reply.status(409).send({
          error: 'STUDENT_ROSTER_CHANGED',
          message: 'One or more selected students are no longer active in the source class. Reload the roster and try again.',
        });
      }

      return reply.send({
        success: true,
        promotedCount: result.count,
        message: `Successfully promoted ${result.count} student(s) from ${body.sourceClass} to ${targetClass}.`,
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

      const [memberships, classSections, classSubjects] = await Promise.all([
        prisma.schoolMembership.findMany({
          where: { schoolId },
          include: {
            user: {
              select: { id: true, name: true, email: true, phone: true, isActive: true, mustChangePassword: true, createdAt: true },
            },
          },
          orderBy: { role: 'asc' },
        }),
        prisma.classSection.findMany({
          where: { schoolId, classTeacherUserId: { not: null } },
          include: { class: { select: { id: true, name: true } } },
        }),
        prisma.classSubject.findMany({
          where: { schoolId },
          include: {
            class: { select: { name: true } },
            subject: { select: { name: true } },
          },
        }),
      ]);

      const classTeacherMap = new Map<string, { sectionId: string; className: string; sectionName: string }>();
      for (const sec of classSections) {
        if (sec.classTeacherUserId) {
          classTeacherMap.set(sec.classTeacherUserId, {
            sectionId: sec.id,
            className: sec.class.name,
            sectionName: sec.name,
          });
        }
      }

      const subjectMap = new Map<string, Array<{ id: string; className: string; subjectName: string }>>();
      for (const cs of classSubjects) {
        if (!cs.teacherUserId) continue;
        const list = subjectMap.get(cs.teacherUserId) || [];
        list.push({ id: cs.id, className: cs.class.name, subjectName: cs.subject.name });
        subjectMap.set(cs.teacherUserId, list);
      }

      const staff = memberships.map((m) => ({
        id: m.id,
        userId: m.user.id,
        name: m.user.name || m.user.email.split('@')[0],
        email: m.user.email,
        phone: m.user.phone,
        role: m.role,
        isActive: m.isActive && m.user.isActive,
        mustChangePassword: m.user.mustChangePassword,
        classTeacherOf: classTeacherMap.get(m.user.id) || null,
        subjectAssignments: subjectMap.get(m.user.id) || [],
        joinedAt: m.createdAt,
      }));

      return reply.send({ staff });
    }
  );

  // 5b. Onboard Faculty / Staff Member
  fastify.post(
    '/staff',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        name?: string;
        email: string;
        phone?: string;
        password?: string;
        role: SchoolRole;
      };

      if (!body.email || !body.role) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Official email and role are required',
        });
      }

      const requestedRole = String(body.role).trim().toUpperCase();
      if (!ALLOWED_STAFF_ROLES.has(requestedRole)) {
        return reply.status(400).send({
          error: 'INVALID_ROLE',
          message: `Role "${body.role}" is not a valid school staff role.`,
        });
      }

      const actorIsRootOrOwner =
        Boolean(request.userPayload?.isSaasAdmin) ||
        request.schoolMembership?.role === SchoolRole.SCHOOL_OWNER;

      if (requestedRole === SchoolRole.SCHOOL_OWNER && !actorIsRootOrOwner) {
        return reply.status(403).send({
          error: 'FORBIDDEN_ROLE_ESCALATION',
          message: 'Only a School Owner or Platform Admin can onboard a School Owner.',
        });
      }

      const email = body.email.trim().toLowerCase();
      const rawPassword =
        body.password && body.password.trim().length >= 8
          ? body.password.trim()
          : `Nvx@${crypto.randomBytes(4).toString('hex')}`;
      const passwordHash = await hashPassword(rawPassword);

      const existingUser = await prisma.user.findUnique({ where: { email } });
      if (existingUser && !existingUser.isActive) {
        return reply.status(403).send({
          error: 'USER_SUSPENDED',
          message: 'This user account is globally suspended and cannot be reactivated here.',
        });
      }

      // Upsert user
      const user = await prisma.user.upsert({
        where: { email },
        update: {
          name: body.name ? body.name.trim() : undefined,
          phone: body.phone ? body.phone.trim() : undefined,
        },
        create: {
          email,
          name: body.name ? body.name.trim() : undefined,
          phone: body.phone ? body.phone.trim() : undefined,
          passwordHash,
          mustChangePassword: true,
          isActive: true,
        },
      });

      const existingMembership = await prisma.schoolMembership.findUnique({
        where: { schoolId_userId: { schoolId, userId: user.id } },
      });
      if (existingMembership?.role === SchoolRole.SCHOOL_OWNER && !actorIsRootOrOwner) {
        return reply.status(403).send({
          error: 'FORBIDDEN_ROLE_MODIFICATION',
          message: 'Only a School Owner can modify an existing School Owner membership.',
        });
      }

      // Upsert membership
      const membership = await prisma.schoolMembership.upsert({
        where: {
          schoolId_userId: { schoolId, userId: user.id },
        },
        update: {
          role: requestedRole,
          isActive: true,
        },
        create: {
          schoolId,
          userId: user.id,
          role: requestedRole,
          isActive: true,
        },
      });

      // Audit row
      await prisma.auditLog.create({
        data: {
          schoolId,
          actorUserId: request.userPayload!.userId,
          action: 'STAFF_MEMBER_ONBOARDED',
          entityType: 'users',
          entityId: user.id,
          details: { email, role: body.role },
        },
      });

      const webBase = process.env.WEB_APP_URL || 'http://localhost:3000';
      const mailResult = await sendMailIfConfigured({
        to: user.email,
        subject: `${request.schoolContext!.name} — Your School ERP Login Credentials`,
        text: [
          `Hello ${user.name || user.email},`,
          `You have been onboarded to ${request.schoolContext!.name} as ${membership.role}.`,
          `Login URL: ${webBase}/login`,
          `Email: ${user.email}`,
          existingUser ? `Password: (Use your existing account password)` : `Temporary Password: ${rawPassword}`,
        ].join('\n'),
      });

      return reply.status(201).send({
        staffMember: {
          id: membership.id,
          userId: user.id,
          name: user.name || user.email.split('@')[0],
          email: user.email,
          phone: user.phone,
          role: membership.role,
          isActive: user.isActive,
          mustChangePassword: user.mustChangePassword,
          classTeacherOf: null,
          subjectAssignments: [],
          joinedAt: membership.createdAt,
        },
        credentials: {
          email: user.email,
          temporaryPassword: existingUser ? null : rawPassword,
          existingAccount: Boolean(existingUser),
          loginUrl: `${webBase}/login`,
          emailSent: mailResult.sent,
          emailReason: mailResult.reason,
        },
      });
    }
  );

  // 5b-2. Update / Activate / Deactivate / Reset Password for Staff Member
  fastify.patch(
    '/staff/:membershipId',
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
      const { membershipId } = request.params as { membershipId: string };
      const body = request.body as {
        name?: string;
        phone?: string | null;
        role?: SchoolRole;
        isActive?: boolean;
        newPassword?: string;
      };

      const existing = await prisma.schoolMembership.findFirst({
        where: { id: membershipId, schoolId },
        include: {
          user: {
            include: {
              memberships: { where: { isActive: true }, select: { schoolId: true } },
            },
          },
        },
      });
      if (!existing) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Staff membership not found' });
      }

      const actorId = request.userPayload!.userId;
      const actorIsRoot = Boolean(request.userPayload?.isSaasAdmin);
      const actorIsOwner = actorIsRoot || request.schoolMembership?.role === SchoolRole.SCHOOL_OWNER;

      if (existing.user.isSaasAdmin && !actorIsRoot) {
        return reply.status(403).send({
          error: 'FORBIDDEN_MODIFICATION',
          message: 'Platform administrator accounts cannot be modified at the school level.',
        });
      }

      if (existing.role === SchoolRole.SCHOOL_OWNER && !actorIsOwner) {
        return reply.status(403).send({
          error: 'FORBIDDEN_ROLE_MODIFICATION',
          message: 'Only a School Owner can modify or reset a School Owner account.',
        });
      }

      let nextRole: string | undefined;
      if (body.role !== undefined) {
        nextRole = String(body.role).trim().toUpperCase();
        if (!ALLOWED_STAFF_ROLES.has(nextRole)) {
          return reply.status(400).send({ error: 'INVALID_ROLE', message: `Invalid role: ${body.role}` });
        }
        if (nextRole === SchoolRole.SCHOOL_OWNER && !actorIsOwner) {
          return reply.status(403).send({
            error: 'FORBIDDEN_ROLE_ESCALATION',
            message: 'Only a School Owner can promote a user to School Owner.',
          });
        }
      }

      // Self-protection: cannot deactivate or demote yourself
      if (existing.userId === actorId) {
        if (body.isActive === false) {
          return reply.status(400).send({
            error: 'SELF_DEACTIVATION_FORBIDDEN',
            message: 'You cannot deactivate your own active account.',
          });
        }
        if (nextRole && nextRole !== existing.role) {
          return reply.status(400).send({
            error: 'SELF_ROLE_CHANGE_FORBIDDEN',
            message: 'You cannot change your own operational role.',
          });
        }
      }

      // Last-Owner protection
      const removingOwnerRole =
        existing.role === SchoolRole.SCHOOL_OWNER &&
        (body.isActive === false || (nextRole !== undefined && nextRole !== SchoolRole.SCHOOL_OWNER));
      if (removingOwnerRole) {
        const otherActiveOwners = await prisma.schoolMembership.count({
          where: {
            schoolId,
            role: SchoolRole.SCHOOL_OWNER,
            isActive: true,
            id: { not: membershipId },
          },
        });
        if (otherActiveOwners === 0) {
          return reply.status(409).send({
            error: 'LAST_OWNER_PROTECTED',
            message: 'Every school must retain at least one active School Owner.',
          });
        }
      }

      if (body.newPassword !== undefined && body.newPassword.length > 0 && body.newPassword.length < 8) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Reset password must be at least 8 characters.',
        });
      }

      // Cross-tenant password safety: don't let one school reset passwords of shared multi-school users
      if (body.newPassword && body.newPassword.length >= 8 && !actorIsRoot) {
        const otherSchools = existing.user.memberships.filter((m) => m.schoolId !== schoolId);
        if (otherSchools.length > 0) {
          return reply.status(409).send({
            error: 'CROSS_TENANT_ACCOUNT',
            message:
              'This user belongs to multiple schools. For security, they must use Forgot Password on the login page to reset their shared password.',
          });
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        const userUpdate: any = {};
        if (body.name !== undefined) userUpdate.name = body.name.trim() || null;
        if (body.phone !== undefined) userUpdate.phone = body.phone ? body.phone.trim() : null;
        if (body.newPassword && body.newPassword.length >= 8) {
          userUpdate.passwordHash = await hashPassword(body.newPassword);
          userUpdate.mustChangePassword = true;
          userUpdate.tokenVersion = { increment: 1 };
        }

        if (Object.keys(userUpdate).length > 0) {
          await tx.user.update({ where: { id: existing.userId }, data: userUpdate });
        }

        const membershipUpdate: any = {};
        if (nextRole !== undefined) membershipUpdate.role = nextRole;
        if (body.isActive !== undefined) {
          membershipUpdate.isActive = Boolean(body.isActive);
          if (!body.isActive) {
            await tx.user.update({
              where: { id: existing.userId },
              data: { tokenVersion: { increment: 1 } },
            });
          }
        }

        const m = await tx.schoolMembership.update({
          where: { id: membershipId },
          data: membershipUpdate,
          include: { user: { select: { id: true, name: true, email: true, phone: true, isActive: true } } },
        });

        await tx.auditLog.create({
          data: {
            schoolId,
            actorUserId: request.userPayload!.userId,
            action: 'STAFF_MEMBER_UPDATED',
            entityType: 'school_memberships',
            entityId: membershipId,
            details: {
              email: existing.user.email,
              role: m.role,
              isActive: m.isActive,
              passwordReset: Boolean(body.newPassword),
            },
          },
        });

        return m;
      });

      const webBase = process.env.WEB_APP_URL || 'http://localhost:3000';
      let mailResult: { sent: boolean; reason?: string } | null = null;
      if (body.newPassword && body.newPassword.length >= 8) {
        mailResult = await sendMailIfConfigured({
          to: updated.user.email,
          subject: `${request.schoolContext!.name} — Your Password Was Reset`,
          text: [
            `Hello ${updated.user.name || updated.user.email},`,
            `Your School ERP password was reset by the Principal/Admin.`,
            `Login URL: ${webBase}/login`,
            `Email: ${updated.user.email}`,
            `Temporary Password: ${body.newPassword}`,
          ].join('\n'),
        });
      }

      return reply.send({
        staffMember: {
          id: updated.id,
          userId: updated.user.id,
          name: updated.user.name || updated.user.email.split('@')[0],
          email: updated.user.email,
          phone: updated.user.phone,
          role: updated.role,
          isActive: updated.isActive && updated.user.isActive,
          joinedAt: updated.createdAt,
        },
        credentials:
          body.newPassword && body.newPassword.length >= 8
            ? {
                email: updated.user.email,
                temporaryPassword: body.newPassword,
                loginUrl: `${webBase}/login`,
                emailSent: mailResult?.sent || false,
                emailReason: mailResult?.reason,
              }
            : null,
      });
    }
  );

  // 5c. Pre-Import Staff Verification Engine
  fastify.post(
    '/staff/verify-import',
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
      const body = request.body as {
        staff: Array<{
          name: string;
          email: string;
          phone?: string;
          role: string;
        }>;
      };

      if (!body.staff || !Array.isArray(body.staff)) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'A valid staff array is required for verification',
        });
      }

      // Existing memberships in this school
      const existingMemberships = await prisma.schoolMembership.findMany({
        where: { schoolId },
        include: { user: { select: { email: true } } },
      });
      const existingEmailSet = new Set(existingMemberships.map((m) => m.user.email.toLowerCase().trim()));

      const validRoles = new Set([
        'TEACHER',
        'CLASS_TEACHER',
        'ACCOUNTANT',
        'PRINCIPAL',
        'VICE_PRINCIPAL',
        'SCHOOL_ADMIN',
        'ADMISSION_OFFICER',
      ]);

      const seenInPayload = new Set<string>();
      const rows: Array<{
        rowNumber: number;
        name: string;
        email: string;
        phone?: string;
        role: string;
        isValid: boolean;
        errors: string[];
        status: 'VALID' | 'DUPLICATE_IN_DB' | 'DUPLICATE_IN_FILE' | 'MISSING_FIELD' | 'INVALID_ROLE';
      }> = [];

      let validCount = 0;
      let errorCount = 0;

      body.staff.forEach((item, idx) => {
        const rowNum = idx + 1;
        const errors: string[] = [];
        let status: 'VALID' | 'DUPLICATE_IN_DB' | 'DUPLICATE_IN_FILE' | 'MISSING_FIELD' | 'INVALID_ROLE' = 'VALID';

        const name = (item.name || '').trim();
        const email = (item.email || '').trim().toLowerCase();
        const phone = (item.phone || '').trim();
        const role = (item.role || '').trim().toUpperCase();

        if (!name) errors.push('Missing Staff Name');
        if (!email) {
          errors.push('Missing Email');
        } else if (!email.includes('@') || !email.includes('.')) {
          errors.push('Invalid Email Format');
        }

        if (!role) {
          errors.push('Missing Staff Role');
        } else if (!validRoles.has(role)) {
          errors.push(`Invalid role "${role}". Allowed: TEACHER, CLASS_TEACHER, ACCOUNTANT, PRINCIPAL, ADMISSION_OFFICER, SCHOOL_ADMIN`);
          status = 'INVALID_ROLE';
        }

        if (errors.length > 0 && status === 'VALID') {
          status = 'MISSING_FIELD';
        } else if (errors.length === 0) {
          if (seenInPayload.has(email)) {
            status = 'DUPLICATE_IN_FILE';
            errors.push(`Duplicate in file: Email "${email}" appears multiple times in upload.`);
          } else if (existingEmailSet.has(email)) {
            status = 'DUPLICATE_IN_DB';
            errors.push(`Duplicate in database: Staff member with email "${email}" already exists in this school.`);
          } else {
            seenInPayload.add(email);
          }
        }

        const isValid = errors.length === 0;
        if (isValid) {
          validCount++;
        } else {
          errorCount++;
        }

        rows.push({
          rowNumber: rowNum,
          name,
          email,
          phone,
          role,
          isValid,
          errors,
          status,
        });
      });

      return reply.send({
        summary: {
          total: rows.length,
          validCount,
          errorCount,
        },
        rows,
      });
    }
  );

  // 5d. Bulk Staff Onboarding & Account Provisioning
  fastify.post(
    '/staff/bulk',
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
      const body = request.body as {
        staff: Array<{
          name: string;
          email: string;
          phone?: string;
          role: string;
          password?: string;
        }>;
      };

      if (!body.staff || !Array.isArray(body.staff) || body.staff.length === 0) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'A non-empty staff array is required',
        });
      }

      const results = await withTenantContext(schoolId, async (tx) => {
        const provisioned = [];

        for (const item of body.staff) {
          if (!item.name || !item.email || !item.role) continue;
          const normalizedRole = item.role.trim().toUpperCase();
          if (!ALLOWED_STAFF_ROLES.has(normalizedRole) || normalizedRole === SchoolRole.SCHOOL_OWNER) continue;

          const email = item.email.trim().toLowerCase();
          const rawPassword = item.password || `Nvx@${crypto.randomBytes(4).toString('hex')}`;
          const passwordHash = await hashPassword(rawPassword);

          const existingUser = await tx.user.findUnique({ where: { email } });
          if (existingUser && !existingUser.isActive) continue;

          const user = await tx.user.upsert({
            where: { email },
            update: {
              name: item.name.trim(),
              phone: item.phone ? item.phone.trim() : undefined,
            },
            create: {
              email,
              name: item.name.trim(),
              phone: item.phone ? item.phone.trim() : undefined,
              passwordHash,
              mustChangePassword: true,
              isActive: true,
            },
          });

          const existingMembership = await tx.schoolMembership.findUnique({
            where: { schoolId_userId: { schoolId, userId: user.id } },
          });
          if (existingMembership?.role === SchoolRole.SCHOOL_OWNER) continue;

          const membership = await tx.schoolMembership.upsert({
            where: {
              schoolId_userId: { schoolId, userId: user.id },
            },
            update: {
              role: normalizedRole,
              isActive: true,
            },
            create: {
              schoolId,
              userId: user.id,
              role: normalizedRole,
              isActive: true,
            },
          });

          provisioned.push({
            id: membership.id,
            userId: user.id,
            name: user.name,
            email: user.email,
            role: membership.role,
            initialPassword: existingUser ? '(Existing password kept)' : rawPassword,
          });
        }

        await tx.auditLog.create({
          data: {
            schoolId,
            actorUserId: request.userPayload!.userId,
            action: 'STAFF_BULK_ONBOARDED',
            entityType: 'users',
            entityId: `staff-batch-${Date.now()}`,
            details: { count: provisioned.length },
          },
        });

        return provisioned;
      });

      return reply.status(201).send({
        success: true,
        count: results.length,
        staff: results,
        message: `Successfully provisioned ${results.length} faculty and staff accounts with isolated tenant access.`,
      });
    }
  );

  // 5e. School Subjects Master
  fastify.get(
    '/subjects',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const subjects = await prisma.subject.findMany({
        where: { schoolId },
        orderBy: { name: 'asc' },
      });
      return reply.send({ subjects });
    }
  );

  fastify.post(
    '/subjects',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        name: string;
        code?: string;
        type?: 'SCHOLASTIC' | 'CO_SCHOLASTIC';
      };

      if (!body.name || !body.name.trim()) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Subject name is required',
        });
      }

      const name = body.name.trim();
      const code = (body.code && body.code.trim()) ? body.code.trim().toUpperCase() : name.slice(0, 4).toUpperCase();
      const type = body.type || 'SCHOLASTIC';

      const subject = await prisma.subject.upsert({
        where: { schoolId_code: { schoolId, code } },
        update: { name, type },
        create: {
          schoolId,
          name,
          code,
          type,
        },
      });

      return reply.status(201).send({ subject });
    }
  );

  // 5f. Class-Subject-Teacher Faculty Mapping
  fastify.get(
    '/class-subjects',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const activeYear = await prisma.academicYear.findFirst({
        where: { schoolId, isCurrent: true },
      });

      const mappings = await prisma.classSubject.findMany({
        where: { schoolId, academicYearId: activeYear?.id },
        include: {
          class: { select: { id: true, name: true } },
          subject: { select: { id: true, name: true, code: true, type: true } },
          teacher: { select: { id: true, name: true, email: true } },
        },
        orderBy: [{ class: { numericOrder: 'asc' } }, { subject: { name: 'asc' } }],
      });

      return reply.send({ mappings });
    }
  );

  fastify.post(
    '/class-subjects',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        classId: string;
        subjectId: string;
        teacherUserId?: string;
        academicYearId?: string;
      };

      if (!body.classId || !body.subjectId) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Both classId and subjectId are required',
        });
      }

      const [cls, sub] = await Promise.all([
        prisma.schoolClass.findFirst({ where: { id: body.classId, schoolId } }),
        prisma.subject.findFirst({ where: { id: body.subjectId, schoolId } }),
      ]);
      if (!cls || !sub) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Class or Subject not found in this school',
        });
      }

      if (body.teacherUserId) {
        const tm = await prisma.schoolMembership.findUnique({
          where: { schoolId_userId: { schoolId, userId: body.teacherUserId } },
          include: { user: { select: { isActive: true } } },
        });
        if (!tm || !tm.isActive || !tm.user.isActive || !TEACHING_ELIGIBLE_ROLES.has(tm.role)) {
          return reply.status(400).send({
            error: 'INVALID_TEACHER_ASSIGNMENT',
            message: 'Assigned user must have an active teaching/academic staff role in this school.',
          });
        }
      }

      let yearId = body.academicYearId;
      if (yearId) {
        const ay = await prisma.academicYear.findFirst({ where: { id: yearId, schoolId } });
        if (!ay) {
          return reply.status(404).send({ error: 'NOT_FOUND', message: 'Academic year not found in this school' });
        }
      } else {
        const activeYear = await prisma.academicYear.findFirst({
          where: { schoolId, isCurrent: true },
        });
        yearId = activeYear?.id;
      }

      if (!yearId) {
        return reply.status(400).send({
          error: 'PRECONDITION_FAILED',
          message: 'An active academic session is required for curriculum mapping',
        });
      }

      const mapping = await prisma.classSubject.upsert({
        where: {
          schoolId_academicYearId_classId_subjectId: {
            schoolId,
            academicYearId: yearId,
            classId: body.classId,
            subjectId: body.subjectId,
          },
        },
        update: {
          teacherUserId: body.teacherUserId || null,
        },
        create: {
          schoolId,
          academicYearId: yearId,
          classId: body.classId,
          subjectId: body.subjectId,
          teacherUserId: body.teacherUserId || null,
        },
        include: {
          class: { select: { id: true, name: true } },
          subject: { select: { id: true, name: true } },
          teacher: { select: { id: true, name: true, email: true } },
        },
      });

      return reply.status(201).send({ mapping });
    }
  );

  // 5g. Remove Class-Subject-Teacher Mapping
  fastify.delete(
    '/class-subjects/:id',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { id } = request.params as { id: string };
      const existing = await prisma.classSubject.findFirst({ where: { id, schoolId } });
      if (!existing) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Mapping not found' });
      }
      await prisma.classSubject.delete({ where: { id } });
      return reply.send({ success: true });
    }
  );

  // 6. First-Class School Classes Directory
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
          SchoolRole.ADMISSION_OFFICER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;

      // 1. Fetch relational SchoolClass records with sections
      const schoolClasses = await withTenantContext(schoolId, (tx) => tx.schoolClass.findMany({
        where: { schoolId },
        include: {
          sections: {
            orderBy: { name: 'asc' },
            include: {
              classTeacher: { select: { id: true, name: true, email: true } },
            },
          },
          _count: {
            select: { students: true },
          },
        },
        orderBy: [{ numericOrder: 'asc' }, { name: 'asc' }],
      }));

      // 2. Backward compatibility: If no relational classes exist yet, scan students table
      let rawClassSections: string[] = [];
      if (schoolClasses.length > 0) {
        rawClassSections = schoolClasses.flatMap((c) =>
          c.sections.length > 0 ? c.sections.map((s) => `${c.name} - ${s.name}`) : [c.name]
        );
      } else {
        const studentRecords = await withTenantContext(schoolId, (tx) => tx.student.findMany({
          where: { schoolId },
          select: { classSection: true },
          distinct: ['classSection'],
          orderBy: { classSection: 'asc' },
        }));
        rawClassSections = studentRecords.map((r) => r.classSection).filter(Boolean);
      }

      return reply.send({
        classes: rawClassSections, // Backward compatible string array for existing filters
        classList: schoolClasses.map((c) => ({
          id: c.id,
          name: c.name,
          numericOrder: c.numericOrder,
          studentCount: c._count.students,
          sections: c.sections.map((s) => ({
            id: s.id,
            name: s.name,
            capacity: s.capacity,
            classTeacherUserId: s.classTeacherUserId,
            classTeacher: s.classTeacher
              ? {
                  id: s.classTeacher.id,
                  name: s.classTeacher.name || s.classTeacher.email.split('@')[0],
                  email: s.classTeacher.email,
                }
              : null,
          })),
        })),
      });
    }
  );

  // 6a-2. Assign / Unassign Class Teacher for a Section (prevents accidental double-assignment)
  fastify.patch(
    '/sections/:sectionId/class-teacher',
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
      const { sectionId } = request.params as { sectionId: string };
      const body = request.body as { teacherUserId?: string | null; forceReassign?: boolean };

      const section = await prisma.classSection.findFirst({
        where: { id: sectionId, schoolId },
        include: { class: { select: { name: true } } },
      });
      if (!section) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Section not found' });
      }

      const teacherUserId = body.teacherUserId || null;

      if (teacherUserId) {
        const tm = await prisma.schoolMembership.findUnique({
          where: { schoolId_userId: { schoolId, userId: teacherUserId } },
          include: { user: { select: { isActive: true } } },
        });
        if (!tm || !tm.isActive || !tm.user.isActive || !TEACHING_ELIGIBLE_ROLES.has(tm.role)) {
          return reply.status(400).send({
            error: 'INVALID_TEACHER_ASSIGNMENT',
            message: 'Class Teacher must be an active teaching/academic staff member of this school (cannot assign Parents/Students/Accountants).',
          });
        }

        const conflict = await prisma.classSection.findFirst({
          where: {
            schoolId,
            classTeacherUserId: teacherUserId,
            id: { not: sectionId },
          },
          include: { class: { select: { name: true } } },
        });

        if (conflict && !body.forceReassign) {
          return reply.status(409).send({
            error: 'CLASS_TEACHER_CONFLICT',
            message: `This teacher is already Class Teacher of ${conflict.class.name} - ${conflict.name}. Confirm reassignment to move them to ${section.class.name} - ${section.name}.`,
            conflictingSection: `${conflict.class.name} - ${conflict.name}`,
          });
        }

        await prisma.$transaction(async (tx) => {
          if (conflict) {
            await tx.classSection.update({
              where: { id: conflict.id },
              data: { classTeacherUserId: null },
            });
          }
          await tx.classSection.update({
            where: { id: sectionId },
            data: { classTeacherUserId: teacherUserId },
          });
          await tx.auditLog.create({
            data: {
              schoolId,
              actorUserId: request.userPayload!.userId,
              action: 'CLASS_TEACHER_ASSIGNED',
              entityType: 'class_sections',
              entityId: sectionId,
              details: {
                section: `${section.class.name} - ${section.name}`,
                teacherUserId,
                reassignedFrom: conflict ? `${conflict.class.name} - ${conflict.name}` : null,
              },
            },
          });
        });
      } else {
        await prisma.classSection.update({
          where: { id: sectionId },
          data: { classTeacherUserId: null },
        });
      }

      return reply.send({ success: true });
    }
  );

  // 6b. Create First-Class School Class
  fastify.post(
    '/classes',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        name: string;
        numericOrder?: number;
        defaultSections?: string[];
      };

      if (!body.name || !body.name.trim()) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Class name is required (e.g. "Class 10", "Grade 1")',
        });
      }

      const className = body.name.trim();
      const existing = await prisma.schoolClass.findUnique({
        where: { schoolId_name: { schoolId, name: className } },
      });

      if (existing) {
        return reply.status(409).send({
          error: 'CLASS_EXISTS',
          message: `Class "${className}" already exists in this school.`,
        });
      }

      const sectionsToCreate =
        body.defaultSections && body.defaultSections.length > 0 ? body.defaultSections : ['A'];

      const result = await prisma.$transaction(async (tx) => {
        const cls = await tx.schoolClass.create({
          data: {
            schoolId,
            name: className,
            numericOrder: body.numericOrder || 1,
          },
        });

        const createdSections = [];
        for (const secName of sectionsToCreate) {
          const sec = await tx.classSection.create({
            data: {
              schoolId,
              classId: cls.id,
              name: secName.trim().toUpperCase(),
              capacity: 40,
            },
          });
          createdSections.push(sec);
        }

        // Audit Log
        await tx.auditLog.create({
          data: {
            schoolId,
            actorUserId: request.userPayload!.userId,
            action: 'SCHOOL_CLASS_CREATED',
            entityType: 'school_classes',
            entityId: cls.id,
            details: {
              className: cls.name,
              sectionsCreated: createdSections.map((s) => s.name),
            },
          },
        });

        return { ...cls, sections: createdSections };
      });

      return reply.status(201).send({
        success: true,
        message: `Class "${className}" created with sections: ${result.sections.map((s) => s.name).join(', ')}.`,
        schoolClass: result,
      });
    }
  );

  // 6c. Create Section Under Class
  fastify.post(
    '/classes/:classId/sections',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { classId } = request.params as { classId: string };
      const body = request.body as { name: string; capacity?: number };

      if (!body.name || !body.name.trim()) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Section name is required (e.g. "A", "B", "C")',
        });
      }

      const parentClass = await prisma.schoolClass.findFirst({
        where: { id: classId, schoolId },
      });

      if (!parentClass) {
        return reply.status(404).send({
          error: 'CLASS_NOT_FOUND',
          message: 'Target class does not exist in this school',
        });
      }

      const sectionName = body.name.trim().toUpperCase();
      const existing = await prisma.classSection.findUnique({
        where: {
          schoolId_classId_name: {
            schoolId,
            classId,
            name: sectionName,
          },
        },
      });

      if (existing) {
        return reply.status(409).send({
          error: 'SECTION_EXISTS',
          message: `Section "${sectionName}" already exists under ${parentClass.name}.`,
        });
      }

      const section = await prisma.classSection.create({
        data: {
          schoolId,
          classId,
          name: sectionName,
          capacity: body.capacity || 40,
        },
      });

      await prisma.auditLog.create({
        data: {
          schoolId,
          actorUserId: request.userPayload!.userId,
          action: 'CLASS_SECTION_CREATED',
          entityType: 'class_sections',
          entityId: section.id,
          details: { className: parentClass.name, sectionName: section.name },
        },
      });

      return reply.status(201).send({
        success: true,
        message: `Section "${sectionName}" added to ${parentClass.name}.`,
        section,
      });
    }
  );

  // 6d. Academic Years Directory
  fastify.get(
    '/academic-years',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.TEACHER,
          SchoolRole.ACCOUNTANT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const academicYears = await prisma.academicYear.findMany({
        where: { schoolId },
        orderBy: [{ isCurrent: 'desc' }, { name: 'desc' }],
        include: {
          _count: {
            select: { students: true, feeInvoices: true },
          },
        },
      });

      return reply.send({ academicYears });
    }
  );

  // 6e. Create Academic Year
  fastify.post(
    '/academic-years',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as { name: string; isCurrent?: boolean };

      if (!body.name || !body.name.trim()) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Academic Year name is required (e.g. "2026-2027")',
        });
      }

      const name = body.name.trim();
      const isCurrent = Boolean(body.isCurrent);

      const duplicateYear = await prisma.academicYear.findFirst({
        where: { schoolId, name: { equals: name, mode: 'insensitive' } },
        select: { id: true },
      });
      if (duplicateYear) {
        return reply.status(409).send({
          error: 'ACADEMIC_YEAR_EXISTS',
          message: `Academic year "${name}" already exists in this school.`,
        });
      }

      const academicYear = await prisma.$transaction(async (tx) => {
        if (isCurrent) {
          await tx.academicYear.updateMany({
            where: { schoolId },
            data: { isCurrent: false },
          });
        }

        return tx.academicYear.create({
          data: {
            schoolId,
            name,
            isCurrent,
          },
        });
      });

      return reply.status(201).send({
        success: true,
        message: `Academic Year "${name}" created successfully.`,
        academicYear,
      });
    }
  );

  // 6f. Activate Academic Year
  fastify.patch(
    '/academic-years/:id/activate',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { id } = request.params as { id: string };

      const target = await prisma.academicYear.findFirst({
        where: { id, schoolId },
      });
      if (!target) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Academic Year not found' });
      }

      const updated = await prisma.$transaction(async (tx) => {
        await tx.academicYear.updateMany({
          where: { schoolId },
          data: { isCurrent: false },
        });
        return tx.academicYear.update({
          where: { id },
          data: { isCurrent: true },
        });
      });

      return reply.send({
        success: true,
        message: `Academic Year "${updated.name}" is now active.`,
        academicYear: updated,
      });
    }
  );

  // 6f. Progressive Guided Setup Status
  fastify.get(
    '/setup-status',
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

      // Run inside one tenant-scoped transaction so Cloudflare Workers (pool max: 1)
      // avoids opening 8 competing transactions in parallel (P2028 / CPU spikes).
      const result = await withTenantContext(schoolId, async (tx) => {
        const [countsRow] = await tx.$queryRaw<Array<{
          academicYearsCount: bigint;
          classesCount: bigint;
          sectionsCount: bigint;
          subjectsCount: bigint;
          staffCount: bigint;
          feeHeadsCount: bigint;
          studentsCount: bigint;
        }>>`
          SELECT
            (SELECT count(*) FROM academic_years WHERE school_id = ${schoolId}::uuid) AS "academicYearsCount",
            (SELECT count(*) FROM school_classes WHERE school_id = ${schoolId}::uuid) AS "classesCount",
            (SELECT count(*) FROM class_sections WHERE school_id = ${schoolId}::uuid) AS "sectionsCount",
            (SELECT count(*) FROM subjects WHERE school_id = ${schoolId}::uuid) AS "subjectsCount",
            (SELECT count(*) FROM school_memberships WHERE school_id = ${schoolId}::uuid AND role IN ('TEACHER', 'CLASS_TEACHER', 'ACCOUNTANT')) AS "staffCount",
            (SELECT count(*) FROM fee_heads WHERE school_id = ${schoolId}::uuid) AS "feeHeadsCount",
            (SELECT count(*) FROM students WHERE school_id = ${schoolId}::uuid AND status = 'ACTIVE') AS "studentsCount"
        `;
        const currentYear = await tx.academicYear.findFirst({
          where: { schoolId, isCurrent: true },
          select: { id: true, name: true },
        });
        return {
          academicYearsCount: Number(countsRow?.academicYearsCount ?? 0),
          classesCount: Number(countsRow?.classesCount ?? 0),
          sectionsCount: Number(countsRow?.sectionsCount ?? 0),
          subjectsCount: Number(countsRow?.subjectsCount ?? 0),
          staffCount: Number(countsRow?.staffCount ?? 0),
          feeHeadsCount: Number(countsRow?.feeHeadsCount ?? 0),
          studentsCount: Number(countsRow?.studentsCount ?? 0),
          currentYear,
        };
      });

      const {
        academicYearsCount,
        classesCount,
        sectionsCount,
        subjectsCount,
        staffCount,
        feeHeadsCount,
        studentsCount,
        currentYear,
      } = result;

      const pendingStages: string[] = [];
      if (academicYearsCount === 0) pendingStages.push('ACADEMIC_YEAR');
      if (classesCount === 0) pendingStages.push('CLASSES');
      if (sectionsCount === 0) pendingStages.push('SECTIONS');
      if (subjectsCount === 0) pendingStages.push('SUBJECTS');
      if (feeHeadsCount === 0) pendingStages.push('FEES');

      const isSetupComplete = pendingStages.length === 0;

      return reply.send({
        schoolName: request.schoolContext!.name,
        schoolCode: request.schoolContext!.code,
        isSetupComplete,
        currentAcademicYear: currentYear ? { id: currentYear.id, name: currentYear.name } : null,
        counts: {
          academicYears: academicYearsCount,
          classes: classesCount,
          sections: sectionsCount,
          subjects: subjectsCount,
          staff: staffCount,
          feeHeads: feeHeadsCount,
          students: studentsCount,
        },
        pendingStages,
      });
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

      const cashierData = await withTenantContext(schoolId, async (tx) => {
        const student = await tx.student.findFirst({
          where: { schoolId, admissionNo: admissionNo.trim() },
          include: {
            guardians: {
              include: {
                guardian: { select: { id: true, email: true } },
              },
            },
          },
        });

        if (!student) return { student: null, siblingCount: 0, invoices: [], concession: null };

        const guardianUserIds = student.guardians
          .map((g) => g.guardianUserId)
          .filter((id): id is string => Boolean(id));
        let siblingCount = 0;
        if (guardianUserIds.length > 0) {
          const siblingLinks = await tx.studentGuardian.findMany({
            where: {
              schoolId,
              guardianUserId: { in: guardianUserIds },
              studentId: { not: student.id },
              student: { status: 'ACTIVE' },
            },
            select: { studentId: true },
            distinct: ['studentId'],
          });
          siblingCount = siblingLinks.length;
        }

        const invoices = await tx.feeInvoice.findMany({
          where: { schoolId, studentId: student.id, status: { not: 'CANCELLED' } },
          orderBy: { dueDate: 'asc' },
        });
        const tuitionStructures = await tx.feeStructure.findMany({
          where: { schoolId, classId: student.classId || undefined },
          include: { feeHead: true },
        });
        const tuitionTotal = tuitionStructures
          .filter((structure) => structure.feeHead.category === 'TUITION')
          .reduce((sum, structure) => sum + structure.amountPaise, BigInt(0));
        const concession = calculateSiblingConcession(siblingCount, tuitionTotal || BigInt(100000));
        return { student, siblingCount, invoices, concession };
      });

      const { student, siblingCount, invoices, concession } = cashierData;
      if (!student || !concession) {
        return reply.status(404).send({ error: 'STUDENT_NOT_FOUND', message: 'Student admission number not found' });
      }

      return reply.send({
        student: {
          id: student.id,
          admissionNo: student.admissionNo,
          fullName: student.fullName,
          classSection: student.classSection,
          status: student.status,
          siblingCount,
          siblingConcessionPercent: concession.discountPercent,
          guardian: student.guardians[0]?.guardian?.email || 'None linked',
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
      preHandler: [
        requireSchoolRole([
          SchoolRole.ACCOUNTANT,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const cashierUserId = request.userPayload!.userId;
      const body = request.body as {
        invoiceId: string;
        amountPaise: string; // BigInt serialized
        paymentMode: string;
        remarks?: string;
        idempotencyKey?: string;
      };

      if (!body.invoiceId || !body.amountPaise) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'invoiceId and amountPaise are required',
        });
      }

      let amountToPay: bigint;
      try {
        amountToPay = BigInt(body.amountPaise);
      } catch {
        return reply.status(400).send({ error: 'INVALID_AMOUNT', message: 'amountPaise must be a valid integer' });
      }
      if (amountToPay <= BigInt(0)) {
        return reply.status(400).send({ error: 'INVALID_AMOUNT', message: 'Payment amount must be greater than 0' });
      }
      const paymentMode = body.paymentMode || 'CASH';
      if (!['CASH', 'UPI', 'CARD', 'NET_BANKING', 'CHEQUE'].includes(paymentMode)) {
        return reply.status(400).send({
          error: 'INVALID_PAYMENT_MODE',
          message: 'Choose cash, UPI, card, net banking, or cheque.',
        });
      }

      const matchesPaymentRequest = (payment: {
        invoiceId: string;
        amountPaise: bigint;
        paymentMode: string;
        collectedBy: string;
      }) => payment.invoiceId === body.invoiceId
        && payment.amountPaise === amountToPay
        && payment.paymentMode === paymentMode
        && payment.collectedBy === cashierUserId;

      const replayResponse = (payment: {
        id: string;
        receiptNo: string;
        amountPaise: bigint;
        paymentMode: string;
        paymentDate: Date;
      }) => ({
        invoice: { id: body.invoiceId },
        receipt: {
          paymentId: payment.id,
          receiptNo: payment.receiptNo,
          receiptHash: 'idempotent-replay',
          amountCollectedRupees: (Number(payment.amountPaise) / 100).toFixed(2),
          paymentMode: payment.paymentMode,
          collectedAt: payment.paymentDate.toISOString(),
        },
        idempotentReplay: true,
      });

      // Idempotency: if key provided, check for existing payment with same key
      if (body.idempotencyKey) {
        const existingPayment = await withTenantContext(schoolId, (tx) => tx.feePayment.findFirst({
          where: { schoolId, idempotencyKey: body.idempotencyKey },
        }));
        if (existingPayment) {
          if (!matchesPaymentRequest(existingPayment)) {
            return reply.status(409).send({ error: 'IDEMPOTENCY_KEY_REUSED', message: 'This payment key was already used for a different payment.' });
          }
          return reply.send(replayResponse(existingPayment));
        }
      }

      // Pre-flight: validate invoice state before entering transaction
      const invoiceCheck = await withTenantContext(schoolId, (tx) => tx.feeInvoice.findFirst({
        where: { id: body.invoiceId, schoolId },
        include: { student: true },
      }));

      if (!invoiceCheck) {
        return reply.status(404).send({ error: 'INVOICE_NOT_FOUND', message: 'Invoice not found in this school' });
      }

      if (invoiceCheck.status === 'CANCELLED') {
        return reply.status(409).send({ error: 'INVOICE_CANCELLED', message: 'Cannot collect payment on a cancelled invoice' });
      }

      if (invoiceCheck.status === 'PAID') {
        return reply.status(409).send({ error: 'INVOICE_ALREADY_PAID', message: 'Invoice is already fully paid' });
      }

      if (invoiceCheck.student.status === 'TRANSFERRED' || invoiceCheck.student.status === 'GRADUATED') {
        return reply.status(409).send({
          error: 'STUDENT_INACTIVE',
          message: `Cannot collect payment for ${invoiceCheck.student.status.toLowerCase()} student`,
        });
      }

      try {
        const result = await withTenantContext(schoolId, async (tx) => {
        // Serialize cashier updates for this invoice. Re-read only after the
        // row lock so concurrent payments calculate against the latest balance.
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM fee_invoices
          WHERE id = ${body.invoiceId}::uuid AND school_id = ${schoolId}::uuid
          FOR UPDATE
        `;

        // Concurrent retries may have completed while this request waited.
        if (body.idempotencyKey) {
          const replay = await tx.feePayment.findFirst({
            where: { schoolId, idempotencyKey: body.idempotencyKey },
          });
          if (replay) {
            if (!matchesPaymentRequest(replay)) {
              throw new FeePaymentConflictError('This payment key was already used for a different payment.');
            }
            return replayResponse(replay);
          }
        }

        // Re-read inside the locked transaction for current state.
        const invoice = await tx.feeInvoice.findFirstOrThrow({
          where: { id: body.invoiceId, schoolId },
          include: { student: true },
        });

        if (invoice.status === 'CANCELLED') {
          throw new FeePaymentConflictError('Cannot collect payment on a cancelled invoice.');
        }
        if (invoice.status === 'PAID') {
          throw new FeePaymentConflictError('Invoice is already fully paid.');
        }
        if (invoice.student.status === 'TRANSFERRED' || invoice.student.status === 'GRADUATED') {
          throw new FeePaymentConflictError(`Cannot collect payment for ${invoice.student.status.toLowerCase()} student.`);
        }

        const newPaid = invoice.paidPaise + amountToPay;
        if (newPaid > invoice.totalPaise) {
          throw new Error(`Overpayment not allowed: amount ₹${(Number(amountToPay) / 100).toFixed(2)} exceeds outstanding balance ₹${(Number(invoice.totalPaise - invoice.paidPaise) / 100).toFixed(2)}.`);
        }

        const newStatus = newPaid >= invoice.totalPaise ? 'PAID' : 'PARTIALLY_PAID';

        const updatedInvoice = await tx.feeInvoice.update({
          where: { id: invoice.id },
          data: {
            paidPaise: newPaid,
            status: newStatus,
          },
        });

        // Collision-free receipt number: REC-YYYYMMDD-XXXX (date + random hex)
        const dateStr = new Date().toISOString().split('T')[0].replace(/-/g, '');
        const receiptNo = `REC-${dateStr}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const receiptHash = crypto
          .createHash('sha256')
          .update(`${invoice.id}:${amountToPay}:${Date.now()}:${cashierUserId}:${receiptNo}`)
          .digest('hex');

        // Financial ledger payment entry
        const paymentRecord = await tx.feePayment.create({
          data: {
            schoolId,
            invoiceId: invoice.id,
            receiptNo,
            amountPaise: amountToPay,
            paymentMode,
            referenceNo: body.remarks || null,
            collectedBy: cashierUserId,
            idempotencyKey: body.idempotencyKey,
            remarks: body.idempotencyKey
              ? `IDEMPOTENCY:${body.idempotencyKey}`
              : body.remarks || 'Cashier counter receipt',
          },
        });

        // Audit row for non-repudiation
        await tx.auditLog.create({
          data: {
            schoolId,
            actorUserId: cashierUserId,
            action: 'FEE_PAYMENT_COLLECTED',
            entityType: 'fee_invoices',
            entityId: invoice.id,
            details: {
              paymentId: paymentRecord.id,
              receiptNo,
              receiptHash,
              amountPaise: amountToPay.toString(),
              totalPaidPaise: newPaid.toString(),
              paymentMode,
              remarks: body.remarks || 'Cashier counter receipt',
            },
          },
        });

        await tx.notification.create({
          data: {
            schoolId,
            notificationType: 'FEE_PAYMENT',
            priority: 'NORMAL',
            title: 'Fee Payment Collected',
            message: `Receipt ${receiptNo} — ₹${(Number(amountToPay) / 100).toFixed(2)} collected for ${invoice.student.fullName}.`,
            actionHref: '/finance/cashier',
          },
        });

        // Targeted parent receipt notifications (strictly to this student's linked guardians)
        const guardianLinks = await tx.studentGuardian.findMany({
          where: { schoolId, studentId: invoice.studentId },
          select: { guardianUserId: true, guardian: { select: { email: true } } },
        });
        for (const g of guardianLinks) {
          if (g.guardianUserId) {
            await tx.notification.create({
              data: {
                schoolId,
                recipientUserId: g.guardianUserId,
                notificationType: 'FEE_RECEIPT',
                priority: 'NORMAL',
                title: `Payment Receipt ${receiptNo}`,
                message: `Fee payment of ₹${(Number(amountToPay) / 100).toFixed(2)} received for ${invoice.student.fullName}. Remaining balance: ₹${(Number(invoice.totalPaise - newPaid) / 100).toFixed(2)}.`,
                actionHref: `/portal/fees?studentId=${invoice.studentId}`,
              },
            });
          }
        }

        const guardianEmails = Array.from(
          new Set(
            guardianLinks
              .map((g) => g.guardian?.email?.trim())
              .filter((e): e is string => Boolean(e && e.includes('@'))),
          ),
        );

        return {
          guardianEmails,
          invoice: updatedInvoice,
          receipt: {
            paymentId: paymentRecord.id,
            receiptNo,
            receiptHash,
            studentName: invoice.student.fullName,
            admissionNo: invoice.student.admissionNo,
            classSection: invoice.student.classSection,
            amountCollectedRupees: (Number(amountToPay) / 100).toFixed(2),
            remainingDuesRupees: (Number(invoice.totalPaise - newPaid) / 100).toFixed(2),
            paymentMode,
            collectedAt: paymentRecord.paymentDate.toISOString(),
          },
        };
      });

        // Best-effort fee receipt email via school SMTP (never fails payment).
        if ('guardianEmails' in result && result.guardianEmails.length > 0) {
          const { receipt } = result;
          void Promise.allSettled(
            result.guardianEmails.map((to: string) =>
              sendMailForSchool(schoolId, {
                to,
                subject: `Fee Receipt ${receipt.receiptNo} — ${receipt.studentName}`,
                text: [
                  `Dear Parent,`,
                  ``,
                  `We have received a fee payment for ${receipt.studentName} (${receipt.admissionNo}).`,
                  `Receipt No: ${receipt.receiptNo}`,
                  `Amount Paid: ₹${receipt.amountCollectedRupees}`,
                  `Payment Mode: ${receipt.paymentMode}`,
                  `Remaining Balance: ₹${receipt.remainingDuesRupees}`,
                  `Date: ${receipt.collectedAt}`,
                  ``,
                  `Thank you.`,
                ].join('\n'),
                event: 'fee_receipt',
              }),
            ),
          ).catch(() => {});
        }

        return reply.send({ invoice: result.invoice, receipt: result.receipt });
      } catch (err: unknown) {
        if (err instanceof FeePaymentConflictError) {
          const message = err.message;
          if (message.includes('payment key')) {
            return reply.status(409).send({ error: 'IDEMPOTENCY_KEY_REUSED', message });
          }
          if (message.includes('cancelled invoice')) {
            return reply.status(409).send({ error: 'INVOICE_CANCELLED', message });
          }
          if (message.includes('student')) {
            return reply.status(409).send({ error: 'STUDENT_INACTIVE', message });
          }
          return reply.status(409).send({ error: 'INVOICE_ALREADY_PAID', message });
        }

        if (isUniqueConstraintError(err) && body.idempotencyKey) {
          // A different invoice can be locked by another request using the
          // same tenant idempotency key. Return its saved result only when the
          // whole request matches; otherwise reject reuse of the key.
          const existingPayment = await withTenantContext(schoolId, (tx) => tx.feePayment.findFirst({
            where: { schoolId, idempotencyKey: body.idempotencyKey },
          }));
          if (existingPayment) {
            if (!matchesPaymentRequest(existingPayment)) {
              return reply.status(409).send({ error: 'IDEMPOTENCY_KEY_REUSED', message: 'This payment key was already used for a different payment.' });
            }
            return reply.send(replayResponse(existingPayment));
          }
        }

        const msg = err instanceof Error ? err.message : 'Payment collection failed';
        if (msg.includes('Overpayment')) {
          return reply.status(400).send({ error: 'OVERPAYMENT', message: msg });
        }
        if (msg.includes('No FeeInvoice found') || msg.includes('NotFoundError')) {
          return reply.status(404).send({ error: 'INVOICE_NOT_FOUND', message: 'Invoice not found' });
        }
        return reply.status(500).send({ error: 'PAYMENT_FAILED', message: msg });
      }
    }
  );

  // 9. Tenant Audit Log Query
  fastify.get(
    '/audit',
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
      const query = request.query as { limit?: string; action?: string };
      const take = Math.min(parseInt(query.limit || '50', 10), 100);

      const where: { schoolId: string; action?: string } = { schoolId };
      if (query.action && query.action !== 'ALL') {
        where.action = query.action;
      }

      const logs = await prisma.auditLog.findMany({
        where,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          actor: {
            select: { id: true, email: true },
          },
        },
      });

      return reply.send({
        logs: logs.map((l) => ({
          id: l.id,
          action: l.action,
          entityType: l.entityType,
          entityId: l.entityId,
          details: l.details,
          createdAt: l.createdAt,
          actorEmail: l.actor?.email || 'SYSTEM',
        })),
      });
    }
  );

  // 10. Fee Heads Directory
  fastify.get(
    '/fee-heads',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ACCOUNTANT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const feeHeads = await prisma.feeHead.findMany({
        where: { schoolId },
        orderBy: { code: 'asc' },
        include: {
          _count: {
            select: { items: true },
          },
        },
      });

      return reply.send({ feeHeads });
    }
  );

  // 11. Create Fee Head
  fastify.post(
    '/fee-heads',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ACCOUNTANT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        code?: string;
        name: string;
        category?: string;
      };

      if (!body.name || !body.name.trim()) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Fee head component name is required',
        });
      }

      const formattedCode = body.code && body.code.trim()
        ? body.code.trim().toUpperCase().replace(/\s+/g, '_')
        : `FH_${body.name.trim().toUpperCase().replace(/[^A-Z0-9]/g, '_').slice(0, 10)}_${Date.now().toString().slice(-4)}`;

      const existing = await prisma.feeHead.findUnique({
        where: {
          schoolId_code: {
            schoolId,
            code: formattedCode,
          },
        },
      });

      if (existing) {
        return reply.status(409).send({
          error: 'FEE_HEAD_EXISTS',
          message: `Fee head with code ${formattedCode} already exists`,
        });
      }

      const feeHead = await prisma.feeHead.create({
        data: {
          schoolId,
          code: formattedCode,
          name: body.name.trim(),
          category: body.category || 'TUITION',
        },
      });

      // Audit log creation
      await prisma.auditLog.create({
        data: {
          schoolId,
          actorUserId: request.userPayload!.userId,
          action: 'FEE_HEAD_CREATED',
          entityType: 'fee_heads',
          entityId: feeHead.id,
          details: { code: feeHead.code, name: feeHead.name, category: feeHead.category },
        },
      });

      return reply.status(201).send({ feeHead });
    }
  );

  // 12. Delete Fee Head
  fastify.delete(
    '/fee-heads/:id',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { id } = request.params as { id: string };

      const feeHead = await prisma.feeHead.findFirst({
        where: { id, schoolId },
        include: { _count: { select: { items: true } } },
      });

      if (!feeHead) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Fee head not found' });
      }

      if (feeHead._count.items > 0) {
        return reply.status(400).send({
          error: 'IN_USE',
          message: 'Cannot delete fee head that is associated with existing student fee invoice items.',
        });
      }

      await prisma.feeHead.delete({ where: { id } });

      return reply.send({ success: true, deletedId: id });
    }
  );

  // 13. Fee Structures Query
  fastify.get(
    '/fee-structures',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ACCOUNTANT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const query = request.query as { classId?: string; academicYearId?: string };

      const where: { schoolId: string; classId?: string; academicYearId?: string } = { schoolId };
      if (query.classId) where.classId = query.classId;
      if (query.academicYearId) where.academicYearId = query.academicYearId;

      const structures = await prisma.feeStructure.findMany({
        where,
        include: {
          class: { select: { id: true, name: true } },
          feeHead: { select: { id: true, code: true, name: true, category: true } },
          academicYear: { select: { id: true, name: true } },
        },
        orderBy: [{ class: { numericOrder: 'asc' } }, { feeHead: { code: 'asc' } }],
      });

      return reply.send({
        structures: structures.map((s) => ({
          id: s.id,
          academicYearId: s.academicYearId,
          classId: s.classId,
          className: s.class.name,
          feeHeadId: s.feeHeadId,
          feeHeadCode: s.feeHead.code,
          feeHeadName: s.feeHead.name,
          category: s.feeHead.category,
          amountPaise: s.amountPaise.toString(),
          amountRupees: (Number(s.amountPaise) / 100).toFixed(2),
          frequency: s.frequency,
          academicYearName: s.academicYear.name,
        })),
      });
    }
  );

  // 14. Save Fee Structure Entry (Upsert)
  fastify.post(
    '/fee-structures',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ACCOUNTANT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        classId: string;
        feeHeadId: string;
        amountRupees?: number;
        amountPaise?: string;
        frequency?: string;
        academicYearId?: string;
      };

      if (!body.classId || !body.feeHeadId) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'classId and feeHeadId are required',
        });
      }

      let academicYearId = body.academicYearId;
      if (!academicYearId) {
        const activeYear = await prisma.academicYear.findFirst({
          where: { schoolId, isCurrent: true },
        });
        if (!activeYear) {
          return reply.status(400).send({
            error: 'NO_ACADEMIC_YEAR',
            message: 'No active academic year found for this school',
          });
        }
        academicYearId = activeYear.id;
      }

      const [schoolClass, feeHead, academicYear] = await Promise.all([
        prisma.schoolClass.findFirst({ where: { id: body.classId, schoolId }, select: { id: true } }),
        prisma.feeHead.findFirst({ where: { id: body.feeHeadId, schoolId }, select: { id: true } }),
        prisma.academicYear.findFirst({ where: { id: academicYearId, schoolId }, select: { id: true } }),
      ]);
      if (!schoolClass || !feeHead || !academicYear) {
        return reply.status(400).send({
          error: 'INVALID_FEE_SCHEDULE_REFERENCE',
          message: 'Class, fee component, and academic year must all belong to this school.',
        });
      }

      const frequency = body.frequency || 'MONTHLY';
      if (!['MONTHLY', 'QUARTERLY', 'ANNUALLY', 'ONE_TIME'].includes(frequency)) {
        return reply.status(400).send({ error: 'INVALID_FREQUENCY', message: 'Choose a supported billing cycle.' });
      }

      let amountPaise = BigInt(0);
      try {
        if (body.amountPaise !== undefined) {
          if (!/^\d+$/.test(body.amountPaise)) throw new Error('invalid integer');
          amountPaise = BigInt(body.amountPaise);
        } else if (body.amountRupees !== undefined && Number.isFinite(body.amountRupees)) {
          amountPaise = BigInt(Math.round(body.amountRupees * 100));
        }
      } catch {
        return reply.status(400).send({ error: 'INVALID_AMOUNT', message: 'Fee amount must be a valid rupee or paise value.' });
      }

      if (amountPaise <= BigInt(0)) {
        return reply.status(400).send({
          error: 'INVALID_AMOUNT',
          message: 'Fee amount must be greater than zero',
        });
      }

      const structure = await prisma.feeStructure.upsert({
        where: {
          schoolId_academicYearId_classId_feeHeadId: {
            schoolId,
            academicYearId,
            classId: body.classId,
            feeHeadId: body.feeHeadId,
          },
        },
        create: {
          schoolId,
          academicYearId,
          classId: body.classId,
          feeHeadId: body.feeHeadId,
          amountPaise,
          frequency,
        },
        update: {
          amountPaise,
          frequency,
        },
        include: {
          class: true,
          feeHead: true,
        },
      });

      return reply.send({
        structure: {
          id: structure.id,
          classId: structure.classId,
          className: structure.class.name,
          feeHeadId: structure.feeHeadId,
          feeHeadCode: structure.feeHead.code,
          amountPaise: structure.amountPaise.toString(),
          amountRupees: (Number(structure.amountPaise) / 100).toFixed(2),
          frequency: structure.frequency,
        },
      });
    }
  );

  // 15. Delete Fee Structure
  fastify.delete(
    '/fee-structures/:id',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { id } = request.params as { id: string };

      const existing = await prisma.feeStructure.findFirst({
        where: { id, schoolId },
      });

      if (!existing) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Fee structure not found' });
      }

      await prisma.feeStructure.delete({ where: { id } });
      return reply.send({ success: true, deletedId: id });
    }
  );

  // 16. Batch Generate Invoices for Class or Student
  fastify.post(
    '/invoices/generate',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ACCOUNTANT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        classId: string;
        dueDate: string; // "YYYY-MM-DD"
        academicYearId?: string;
        studentId?: string; // Optional single student targeting
      };

      if (!body.classId || !body.dueDate) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'classId and dueDate are required',
        });
      }

      let academicYearId = body.academicYearId;
      if (!academicYearId) {
        const activeYear = await prisma.academicYear.findFirst({
          where: { schoolId, isCurrent: true },
        });
        if (!activeYear) {
          return reply.status(400).send({
            error: 'NO_ACADEMIC_YEAR',
            message: 'No active academic year found for school',
          });
        }
        academicYearId = activeYear.id;
      }

      const [schoolClass, academicYear] = await Promise.all([
        prisma.schoolClass.findFirst({ where: { id: body.classId, schoolId }, select: { id: true } }),
        prisma.academicYear.findFirst({ where: { id: academicYearId, schoolId }, select: { id: true } }),
      ]);
      if (!schoolClass || !academicYear) {
        return reply.status(400).send({
          error: 'INVALID_INVOICE_REFERENCE',
          message: 'Class and academic year must both belong to this school.',
        });
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)) {
        return reply.status(400).send({ error: 'INVALID_DUE_DATE', message: 'Enter a valid invoice due date.' });
      }
      const parsedDueDate = new Date(`${body.dueDate}T00:00:00.000Z`);
      if (!Number.isFinite(parsedDueDate.getTime()) || parsedDueDate.toISOString().slice(0, 10) !== body.dueDate) {
        return reply.status(400).send({ error: 'INVALID_DUE_DATE', message: 'Enter a valid invoice due date.' });
      }

      // Check fee structures configured for this class
      const structures = await prisma.feeStructure.findMany({
        where: { schoolId, classId: body.classId, academicYearId },
        include: { feeHead: true },
      });

      if (structures.length === 0) {
        return reply.status(400).send({
          error: 'NO_FEE_STRUCTURE',
          message: 'No fee structures configured for this class. Please configure class fees first.',
        });
      }

      // Query active students in this class
      const studentWhere: { schoolId: string; classId: string; academicYearId: string; status: string; id?: string } = {
        schoolId,
        classId: body.classId,
        academicYearId,
        status: 'ACTIVE',
      };
      if (body.studentId) studentWhere.id = body.studentId;

      const students = await prisma.student.findMany({
        where: studentWhere,
        include: {
          guardians: true,
        },
      });

      if (students.length === 0) {
        return reply.status(404).send({
          error: 'NO_STUDENTS',
          message: 'No active students found in this class.',
        });
      }

      let generatedCount = 0;
      let skippedCount = 0;

      await withTenantContext(schoolId, async (tx) => {
        for (const student of students) {
          // Check if a non-cancelled invoice with same due date already exists for this student
          const existing = await tx.feeInvoice.findFirst({
            where: {
              schoolId,
              studentId: student.id,
              dueDate: parsedDueDate,
              status: { not: 'CANCELLED' },
            },
          });

          if (existing) {
            skippedCount++;
            continue;
          }

          // Check sibling concession (count DISTINCT other active students sharing a guardian)
          const guardianUserIds = student.guardians
            .map((g) => g.guardianUserId)
            .filter((id): id is string => Boolean(id));
          let siblingCount = 0;
          if (guardianUserIds.length > 0) {
            const siblingLinks = await tx.studentGuardian.findMany({
              where: {
                schoolId,
                guardianUserId: { in: guardianUserIds },
                studentId: { not: student.id },
                student: { status: 'ACTIVE' },
              },
              select: { studentId: true },
              distinct: ['studentId'],
            });
            siblingCount = siblingLinks.length;
          }

          // siblingCount = number of OTHER active siblings; this is the childIndex for concession
          // 0 siblings = 1st child (0% discount), 1 sibling = 2nd child (15%), 2+ siblings = 3rd+ (25%)

          // Compute invoice items with proper sibling concession
          let totalPaise = BigInt(0);
          const itemsData: {
            schoolId: string;
            feeHeadId: string;
            amountPaise: bigint;
            discountPaise: bigint;
          }[] = [];

          for (const s of structures) {
            let discountPaise = BigInt(0);
            if (s.feeHead.category === 'TUITION' && siblingCount > 0) {
              const concession = calculateSiblingConcession(siblingCount, s.amountPaise);
              discountPaise = concession.discountPaise;
            }
            const netAmount = s.amountPaise - discountPaise;
            totalPaise += netAmount;

            itemsData.push({
              schoolId,
              feeHeadId: s.feeHeadId,
              amountPaise: s.amountPaise,
              discountPaise,
            });
          }

          // If total after discounts is 0, mark as PAID immediately
          const invoiceStatus = totalPaise <= BigInt(0) ? 'PAID' : 'PENDING';

          const invoice = await tx.feeInvoice.create({
            data: {
              schoolId,
              studentId: student.id,
              academicYearId,
              totalPaise: totalPaise > BigInt(0) ? totalPaise : BigInt(0),
              paidPaise: BigInt(0),
              dueDate: parsedDueDate,
              status: invoiceStatus,
              items: {
                createMany: {
                  data: itemsData,
                },
              },
            },
          });

          generatedCount++;
        }
      });

      return reply.send({
        success: true,
        generatedCount,
        skippedCount,
        message: `Successfully generated ${generatedCount} fee invoice(s) (${skippedCount} already existed).`,
      });
    }
  );

  // 17. List Invoices with Filtering
  fastify.get(
    '/invoices',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ACCOUNTANT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const query = request.query as {
        classId?: string;
        status?: string;
        admissionNo?: string;
        limit?: string;
      };

      const where: any = { schoolId };
      if (query.status && query.status !== 'ALL') {
        where.status = query.status;
      }
      if (query.classId) {
        where.student = { classId: query.classId };
      }
      if (query.admissionNo) {
        where.student = {
          ...where.student,
          admissionNo: { contains: query.admissionNo, mode: 'insensitive' },
        };
      }

      const take = Math.min(parseInt(query.limit || '100', 10), 200);

      const invoices = await prisma.feeInvoice.findMany({
        where,
        take,
        orderBy: { dueDate: 'asc' },
        include: {
          student: {
            select: {
              id: true,
              admissionNo: true,
              fullName: true,
              classSection: true,
            },
          },
          items: {
            include: {
              feeHead: {
                select: { code: true, name: true, category: true },
              },
            },
          },
          payments: {
            orderBy: { paymentDate: 'desc' },
            select: {
              receiptNo: true,
              amountPaise: true,
              paymentMode: true,
              paymentDate: true,
            },
          },
        },
      });

      return reply.send({
        invoices: invoices.map((inv) => ({
          id: inv.id,
          student: inv.student,
          totalPaise: inv.totalPaise.toString(),
          paidPaise: inv.paidPaise.toString(),
          totalRupees: (Number(inv.totalPaise) / 100).toFixed(2),
          paidRupees: (Number(inv.paidPaise) / 100).toFixed(2),
          balanceRupees: (Number(inv.totalPaise - inv.paidPaise) / 100).toFixed(2),
          status: inv.status,
          dueDate: inv.dueDate.toISOString().split('T')[0],
          items: inv.items.map((it) => ({
            id: it.id,
            headCode: it.feeHead.code,
            headName: it.feeHead.name,
            amountRupees: (Number(it.amountPaise) / 100).toFixed(2),
            discountRupees: (Number(it.discountPaise) / 100).toFixed(2),
          })),
          recentPayments: inv.payments.map((p) => ({
            receiptNo: p.receiptNo,
            amountRupees: (Number(p.amountPaise) / 100).toFixed(2),
            paymentMode: p.paymentMode,
            paymentDate: p.paymentDate.toISOString(),
          })),
        })),
      });
    }
  );

  // 18. Printable Receipt Lookup by Receipt Number
  fastify.get(
    '/cashier/receipts/:receiptNo',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ACCOUNTANT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { receiptNo } = request.params as { receiptNo: string };

      const payment = await prisma.feePayment.findUnique({
        where: {
          schoolId_receiptNo: {
            schoolId,
            receiptNo,
          },
        },
        include: {
          collector: { select: { id: true, name: true, email: true } },
          invoice: {
            include: {
              student: true,
              items: { include: { feeHead: true } },
            },
          },
          school: { select: { name: true, code: true } },
        },
      });

      if (!payment) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Receipt not found' });
      }

      return reply.send({
        receipt: {
          receiptNo: payment.receiptNo,
          schoolName: payment.school.name,
          paymentDate: payment.paymentDate.toISOString(),
          paymentMode: payment.paymentMode,
          referenceNo: payment.referenceNo,
          amountCollectedRupees: (Number(payment.amountPaise) / 100).toFixed(2),
          remarks: payment.remarks,
          cashierName: payment.collector.name || payment.collector.email,
          student: {
            fullName: payment.invoice.student.fullName,
            admissionNo: payment.invoice.student.admissionNo,
            classSection: payment.invoice.student.classSection,
          },
          invoice: {
            id: payment.invoice.id,
            totalRupees: (Number(payment.invoice.totalPaise) / 100).toFixed(2),
            paidRupees: (Number(payment.invoice.paidPaise) / 100).toFixed(2),
            remainingDuesRupees: (
              Number(payment.invoice.totalPaise - payment.invoice.paidPaise) / 100
            ).toFixed(2),
            status: payment.invoice.status,
            items: payment.invoice.items.map((it) => ({
              head: it.feeHead.name,
              amountRupees: (Number(it.amountPaise) / 100).toFixed(2),
              discountRupees: (Number(it.discountPaise) / 100).toFixed(2),
            })),
          },
        },
      });
    }
  );

  // 19. Real Notifications & Live Pending Tasks Engine
  fastify.get(
    '/notifications',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
          SchoolRole.ACADEMIC_COORDINATOR,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.EXAM_CONTROLLER,
          SchoolRole.ACCOUNTANT,
          SchoolRole.PARENT,
          SchoolRole.STUDENT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const userId = request.userPayload!.userId;
      const role = request.schoolMembership?.role || (request.userPayload!.isSaasAdmin ? 'SAAS_ADMIN' : 'USER');
      const isParentOrStudent = role === 'PARENT' || role === 'STUDENT';

      // Strict privacy guard: Parents & Students ONLY receive their own targeted notifications,
      // never school-wide staff broadcasts (which contain other students' admissions/fee payments).
      const notifications = await prisma.notification.findMany({
        where: {
          schoolId,
          ...(isParentOrStudent
            ? { recipientUserId: userId }
            : { OR: [{ recipientUserId: null }, { recipientUserId: userId }] }),
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      });

      const unreadCount = notifications.filter((n) => !n.isRead).length;

      // Dynamically compute real pending operational tasks from PostgreSQL state
      const pendingTasks: Array<{
        id: string;
        title: string;
        message: string;
        priority: 'HIGH' | 'NORMAL';
        actionHref: string;
      }> = [];

      const isLeadershipOrAdmin = [
        'SAAS_ADMIN',
        'SCHOOL_OWNER',
        'PRINCIPAL',
        'VICE_PRINCIPAL',
        'SCHOOL_ADMIN',
        'ACCOUNTANT',
      ].includes(role);

      if (isLeadershipOrAdmin) {
        const todayDate = await getSchoolTodayDate(schoolId);

        const notifCounts = await withTenantContext(schoolId, async (tx) => {
          const [row] = await tx.$queryRaw<Array<{
            yearCount: bigint;
            classCount: bigint;
            feeHeadCount: bigint;
            pendingInvoicesCount: bigint;
            studentCount: bigint;
            todayAttendanceCount: bigint;
          }>>`
            SELECT
              (SELECT count(*) FROM academic_years WHERE school_id = ${schoolId}::uuid AND is_current = true) AS "yearCount",
              (SELECT count(*) FROM school_classes WHERE school_id = ${schoolId}::uuid) AS "classCount",
              (SELECT count(*) FROM fee_heads WHERE school_id = ${schoolId}::uuid) AS "feeHeadCount",
              (SELECT count(*) FROM fee_invoices WHERE school_id = ${schoolId}::uuid AND status IN ('PENDING', 'PARTIALLY_PAID')) AS "pendingInvoicesCount",
              (SELECT count(*) FROM students WHERE school_id = ${schoolId}::uuid AND status = 'ACTIVE') AS "studentCount",
              (SELECT count(*) FROM attendance_records WHERE school_id = ${schoolId}::uuid AND attendance_date = ${todayDate}::date) AS "todayAttendanceCount"
          `;
          return {
            yearCount: Number(row?.yearCount ?? 0),
            classCount: Number(row?.classCount ?? 0),
            feeHeadCount: Number(row?.feeHeadCount ?? 0),
            pendingInvoicesCount: Number(row?.pendingInvoicesCount ?? 0),
            studentCount: Number(row?.studentCount ?? 0),
            todayAttendanceCount: Number(row?.todayAttendanceCount ?? 0),
          };
        });
        const {
          yearCount,
          classCount,
          feeHeadCount,
          pendingInvoicesCount,
          studentCount,
          todayAttendanceCount,
        } = notifCounts;

        if (yearCount === 0) {
          pendingTasks.push({
            id: 'task-academic-year',
            title: 'Active Academic Year Missing',
            message: 'Configure and activate the current academic session.',
            priority: 'HIGH',
            actionHref: '/finance/structures',
          });
        }
        if (classCount === 0) {
          pendingTasks.push({
            id: 'task-classes',
            title: 'Classes & Sections Required',
            message: 'Create school classes and sections to enable student admission.',
            priority: 'HIGH',
            actionHref: '/admin/students',
          });
        }
        if (feeHeadCount === 0) {
          pendingTasks.push({
            id: 'task-fee-heads',
            title: 'Fee Heads Not Configured',
            message: 'Add fee heads and class fee schedules to generate student invoices.',
            priority: 'NORMAL',
            actionHref: '/finance/structures',
          });
        }
        if (pendingInvoicesCount > 0) {
          pendingTasks.push({
            id: 'task-pending-invoices',
            title: `${pendingInvoicesCount} Pending Fee Invoice(s)`,
            message: 'Unpaid or partially paid student invoices awaiting collection.',
            priority: 'NORMAL',
            actionHref: '/finance/cashier',
          });
        }
        if (studentCount > 0 && todayAttendanceCount === 0) {
          pendingTasks.push({
            id: 'task-today-attendance',
            title: 'Today Roll-Call Pending',
            message: 'No attendance records submitted yet for today.',
            priority: 'HIGH',
            actionHref: '/teacher/attendance',
          });
        }
      } else if (role === 'TEACHER' || role === 'CLASS_TEACHER') {
        const todayDate = await getSchoolTodayDate(schoolId);
        // Check if this teacher is Class Teacher of a specific section, otherwise check school-wide active students
        const mySection = await prisma.classSection.findFirst({
          where: { schoolId, classTeacherUserId: userId },
          select: { id: true },
        });
        const [studentCount, todayAttendanceCount] = await Promise.all([
          prisma.student.count({
            where: {
              schoolId,
              status: 'ACTIVE',
              ...(mySection ? { sectionId: mySection.id } : {}),
            },
          }),
          prisma.attendanceRecord.count({
            where: {
              schoolId,
              attendanceDate: todayDate,
              ...(mySection ? { student: { sectionId: mySection.id } } : {}),
            },
          }),
        ]);
        if (studentCount > 0 && todayAttendanceCount === 0) {
          pendingTasks.push({
            id: 'task-today-attendance',
            title: 'Daily Roll-Call Pending',
            message: 'Please mark today’s class attendance.',
            priority: 'HIGH',
            actionHref: '/teacher/attendance',
          });
        }
      } else if (role === 'PARENT') {
        const guardianships = await prisma.studentGuardian.findMany({
          where: { schoolId, guardianUserId: userId },
          select: { studentId: true },
        });
        const studentIds = guardianships.map((g) => g.studentId);
        if (studentIds.length > 0) {
          const unpaidCount = await prisma.feeInvoice.count({
            where: {
              schoolId,
              studentId: { in: studentIds },
              status: { in: ['PENDING', 'PARTIALLY_PAID'] },
            },
          });
          if (unpaidCount > 0) {
            pendingTasks.push({
              id: 'task-parent-dues',
              title: `${unpaidCount} Unpaid Fee Invoice(s)`,
              message: 'You have pending school fee invoices.',
              priority: 'HIGH',
              actionHref: '/portal/fees',
            });
          }
        }
      }

      return reply.send({
        notifications,
        pendingTasks,
        unreadCount,
        totalAttentionCount: unreadCount + pendingTasks.length,
      });
    }
  );

  // 20. Mark Single Notification Read
  fastify.post(
    '/notifications/:id/read',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
          SchoolRole.ACADEMIC_COORDINATOR,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.EXAM_CONTROLLER,
          SchoolRole.ACCOUNTANT,
          SchoolRole.PARENT,
          SchoolRole.STUDENT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const userId = request.userPayload!.userId;
      const role = request.schoolMembership?.role || (request.userPayload!.isSaasAdmin ? 'SAAS_ADMIN' : 'USER');
      const isParentOrStudent = role === 'PARENT' || role === 'STUDENT';
      const { id } = request.params as { id: string };
      await prisma.notification.updateMany({
        where: {
          id,
          schoolId,
          ...(isParentOrStudent
            ? { recipientUserId: userId }
            : { OR: [{ recipientUserId: userId }, { recipientUserId: null }] }),
        },
        data: { isRead: true, readAt: new Date() },
      });
      return reply.send({ success: true });
    }
  );

  // 21. Mark All Notifications Read
  fastify.post(
    '/notifications/read-all',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
          SchoolRole.ACADEMIC_COORDINATOR,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.EXAM_CONTROLLER,
          SchoolRole.ACCOUNTANT,
          SchoolRole.PARENT,
          SchoolRole.STUDENT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const userId = request.userPayload!.userId;
      const role = request.schoolMembership?.role || (request.userPayload!.isSaasAdmin ? 'SAAS_ADMIN' : 'USER');
      const isParentOrStudent = role === 'PARENT' || role === 'STUDENT';
      await prisma.notification.updateMany({
        where: {
          schoolId,
          isRead: false,
          ...(isParentOrStudent
            ? { recipientUserId: userId }
            : { OR: [{ recipientUserId: null }, { recipientUserId: userId }] }),
        },
        data: { isRead: true, readAt: new Date() },
      });
      return reply.send({ success: true });
    }
  );

  // 22. Get School Profile & Print Branding Details
  fastify.get(
    '/profile',
    {
      preHandler: [
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.ADMISSION_OFFICER,
          SchoolRole.ACADEMIC_COORDINATOR,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.EXAM_CONTROLLER,
          SchoolRole.ACCOUNTANT,
          SchoolRole.PARENT,
          SchoolRole.STUDENT,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const school = await prisma.school.findUnique({
        where: { id: schoolId },
        select: {
          id: true,
          code: true,
          name: true,
          legalName: true,
          shortName: true,
          schoolType: true,
          affiliationBoard: true,
          affiliationNumber: true,
          recognitionNumber: true,
          udiseCode: true,
          establishmentYear: true,
          email: true,
          phone: true,
          alternatePhone: true,
          website: true,
          addressLine1: true,
          addressLine2: true,
          city: true,
          district: true,
          state: true,
          country: true,
          pincode: true,
          logoUrl: true,
          primaryColor: true,
        },
      });
      return reply.send({ school });
    }
  );

  // 23. Update School Profile & Logo (Leadership / Admin Only)
  fastify.patch(
    '/profile',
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
      const body = request.body as Record<string, any>;

      if (body.logoUrl) {
        const isValidLogo =
          typeof body.logoUrl === 'string' &&
          body.logoUrl.length <= 900_000 &&
          /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(body.logoUrl);
        if (!isValidLogo) {
          return reply.status(400).send({
            error: 'INVALID_LOGO',
            message: 'School logo must be a valid PNG, JPEG, or WebP image under 650 KB.',
          });
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        const school = await tx.school.update({
          where: { id: schoolId },
          data: {
            name: body.name !== undefined ? String(body.name).trim() || undefined : undefined,
            legalName: body.legalName !== undefined ? String(body.legalName).trim() || null : undefined,
            shortName: body.shortName !== undefined ? String(body.shortName).trim() || null : undefined,
            schoolType: body.schoolType !== undefined ? String(body.schoolType).trim() || 'PRIVATE' : undefined,
            affiliationBoard: body.affiliationBoard !== undefined ? String(body.affiliationBoard).trim() || null : undefined,
            affiliationNumber: body.affiliationNumber !== undefined ? String(body.affiliationNumber).trim() || null : undefined,
            recognitionNumber: body.recognitionNumber !== undefined ? String(body.recognitionNumber).trim() || null : undefined,
            udiseCode: body.udiseCode !== undefined ? String(body.udiseCode).trim() || null : undefined,
            establishmentYear: body.establishmentYear ? Number(body.establishmentYear) : undefined,
            email: body.email !== undefined ? String(body.email).trim() || null : undefined,
            phone: body.phone !== undefined ? String(body.phone).trim() || null : undefined,
            alternatePhone: body.alternatePhone !== undefined ? String(body.alternatePhone).trim() || null : undefined,
            website: body.website !== undefined ? String(body.website).trim() || null : undefined,
            addressLine1: body.addressLine1 !== undefined ? String(body.addressLine1).trim() || null : undefined,
            addressLine2: body.addressLine2 !== undefined ? String(body.addressLine2).trim() || null : undefined,
            city: body.city !== undefined ? String(body.city).trim() || null : undefined,
            district: body.district !== undefined ? String(body.district).trim() || null : undefined,
            state: body.state !== undefined ? String(body.state).trim() || null : undefined,
            pincode: body.pincode !== undefined ? String(body.pincode).trim() || null : undefined,
            logoUrl: body.logoUrl !== undefined ? body.logoUrl || null : undefined,
            primaryColor: body.primaryColor !== undefined ? String(body.primaryColor).trim() || null : undefined,
          },
        });

        await tx.auditLog.create({
          data: {
            schoolId,
            actorUserId: request.userPayload!.userId,
            action: 'SCHOOL_PROFILE_UPDATED',
            entityType: 'schools',
            entityId: schoolId,
            details: { updatedFields: Object.keys(body) },
          },
        });

        return school;
      });

      return reply.send({ school: updated, message: 'School profile and print branding updated.' });
    }
  );

  // 24. Role-Templated ID Cards Data (Students, Staff, Parents)
  fastify.get(
    '/id-cards',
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

      const [school, academicYear, students, memberships, guardians] = await Promise.all([
        prisma.school.findUnique({
          where: { id: schoolId },
          select: {
            id: true,
            code: true,
            name: true,
            affiliationBoard: true,
            affiliationNumber: true,
            udiseCode: true,
            phone: true,
            email: true,
            addressLine1: true,
            city: true,
            state: true,
            pincode: true,
            logoUrl: true,
            primaryColor: true,
          },
        }),
        prisma.academicYear.findFirst({
          where: { schoolId, isCurrent: true },
          select: { name: true },
        }),
        prisma.student.findMany({
          where: { schoolId, status: 'ACTIVE' },
          orderBy: [{ classSection: 'asc' }, { admissionNo: 'asc' }],
          select: {
            id: true,
            admissionNo: true,
            fullName: true,
            classSection: true,
            rollNumber: true,
            dateOfBirth: true,
            bloodGroup: true,
            profilePhotoUrl: true,
            emergencyContactPhone: true,
          },
        }),
        prisma.schoolMembership.findMany({
          where: { schoolId, isActive: true, role: { not: 'PARENT' } },
          include: {
            user: {
              select: { id: true, email: true, name: true, phone: true, avatarUrl: true },
            },
          },
        }),
        prisma.guardian.findMany({
          where: { schoolId, isActive: true },
          include: {
            studentLinks: {
              include: {
                student: { select: { fullName: true, admissionNo: true, classSection: true } },
              },
            },
          },
        }),
      ]);

      return reply.send({
        school,
        academicYear: academicYear?.name || 'Not set',
        students: students.map((s) => ({
          id: s.id,
          cardType: 'STUDENT' as const,
          fullName: s.fullName,
          code: s.admissionNo,
          roleLabel: 'Student',
          classSection: s.classSection,
          rollNumber: s.rollNumber || '-',
          bloodGroup: s.bloodGroup || '-',
          dateOfBirth: s.dateOfBirth ? s.dateOfBirth.toISOString().split('T')[0] : '-',
          phone: s.emergencyContactPhone || school?.phone || '-',
          photoUrl: s.profilePhotoUrl || '',
        })),
        staff: memberships.map((m) => ({
          id: m.user.id,
          cardType: 'STAFF' as const,
          fullName: m.user.name || m.user.email.split('@')[0],
          code: `EMP-${m.user.id.substring(0, 6).toUpperCase()}`,
          roleLabel: m.role.replace(/_/g, ' '),
          email: m.user.email,
          phone: m.user.phone || '-',
          photoUrl: m.user.avatarUrl || '',
        })),
        parents: guardians.map((g) => ({
          id: g.id,
          cardType: 'PARENT' as const,
          fullName: g.fullName,
          code: g.guardianCode,
          roleLabel: g.relationshipType,
          phone: g.mobileNumber,
          wards: g.studentLinks.map((l) => `${l.student.fullName} (${l.student.classSection})`),
          photoUrl: '',
        })),
      });
    }
  );
}
