import { FastifyInstance } from 'fastify';
import { prisma, withTenantContext } from '@school-saas/db';
import {
  BulkMarksEntrySchema,
  IssueTransferCertificateSchema,
  NotificationJobSchema,
  calculateCbseGrade,
  SchoolRole,
} from '@school-saas/contracts';
import {
  authenticateToken,
  requireActiveSchool,
  requireSchoolRole,
  verifyParentStudentRelation,
} from '../plugins/auth.js';
import { generateStudentReportCard } from '../services/reportCard.js';
import { issueTransferCertificate } from '../services/transferCertificate.js';

export async function academicRoutes(fastify: FastifyInstance) {
  // 0. List Assessments in School
  fastify.get(
    '/assessments',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.EXAM_CONTROLLER,
          SchoolRole.PRINCIPAL,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const assessments = await withTenantContext(schoolId, (tx) => tx.examAssessment.findMany({
        where: { schoolId },
        include: {
          term: true,
          subject: true,
        },
        orderBy: { createdAt: 'desc' },
      }));

      return reply.send({
        assessments: assessments.map((a) => ({
          id: a.id,
          name: a.name,
          maxMarks: a.maxMarks,
          passingMarks: a.passingMarks,
          termName: a.term.name,
          subjectName: a.subject.name,
          subjectCode: a.subject.code,
        })),
      });
    }
  );

  // 0.1 List / Create Exam Terms
  fastify.get(
    '/terms',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.PRINCIPAL,
          SchoolRole.TEACHER,
          SchoolRole.EXAM_CONTROLLER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const terms = await withTenantContext(schoolId, (tx) => tx.examTerm.findMany({
        where: { schoolId },
        include: { academicYear: true },
        orderBy: { createdAt: 'asc' },
      }));

      return reply.send({
        terms: terms.map((t) => ({
          id: t.id,
          name: t.name,
          weightagePercent: t.weightagePercent,
          academicYearName: t.academicYear.name,
        })),
      });
    }
  );

  fastify.post(
    '/terms',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.PRINCIPAL,
          SchoolRole.ACADEMIC_COORDINATOR,
          SchoolRole.EXAM_CONTROLLER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as { name: string; weightagePercent?: number; academicYearId?: string };

      if (!body.name || !body.name.trim()) {
        return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'Term name is required' });
      }

      let academicYearId = body.academicYearId;
      if (!academicYearId) {
        const activeYear = await prisma.academicYear.findFirst({
          where: { schoolId, isCurrent: true },
        });
        if (!activeYear) {
          return reply.status(400).send({ error: 'NO_ACADEMIC_YEAR', message: 'No active academic year found' });
        }
        academicYearId = activeYear.id;
      }

      const academicYear = await prisma.academicYear.findFirst({
        where: { id: academicYearId, schoolId },
        select: { id: true },
      });
      if (!academicYear) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'The selected academic year does not belong to this school.',
        });
      }

      const weightagePercent = body.weightagePercent ?? 50;
      if (!Number.isFinite(weightagePercent) || weightagePercent < 0 || weightagePercent > 100) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Term weightage must be between 0 and 100 percent.',
        });
      }

      const term = await prisma.examTerm.create({
        data: {
          schoolId,
          academicYearId,
          name: body.name.trim(),
          weightagePercent,
        },
      });

      return reply.status(201).send({ term });
    }
  );

  // 0.2 Create Exam Assessment
  fastify.post(
    '/assessments',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.PRINCIPAL,
          SchoolRole.ACADEMIC_COORDINATOR,
          SchoolRole.EXAM_CONTROLLER,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
        ]),
      ],
    },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = request.body as {
        termId: string;
        subjectId: string;
        name: string;
        maxMarks: number;
        passingMarks?: number;
      };

      if (!body.termId || !body.subjectId || !body.name || !Number.isFinite(body.maxMarks) || body.maxMarks <= 0) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Term, subject, assessment name, and a maximum mark value greater than zero are required.',
        });
      }

      const [term, subject] = await Promise.all([
        prisma.examTerm.findFirst({ where: { id: body.termId, schoolId }, select: { id: true } }),
        prisma.subject.findFirst({ where: { id: body.subjectId, schoolId }, select: { id: true } }),
      ]);
      if (!term || !subject) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'The selected term and subject must belong to this school.',
        });
      }

      const passingMarks = body.passingMarks ?? Math.round(body.maxMarks * 0.33);
      if (!Number.isFinite(passingMarks) || passingMarks < 0 || passingMarks > body.maxMarks) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Passing marks must be between zero and the assessment maximum.',
        });
      }

      const assessment = await prisma.examAssessment.create({
        data: {
          schoolId,
          termId: body.termId,
          subjectId: body.subjectId,
          name: body.name.trim(),
          maxMarks: body.maxMarks,
          passingMarks,
        },
        include: {
          term: true,
          subject: true,
        },
      });

      return reply.status(201).send({ assessment });
    }
  );

  // 0.3 Get Saved Marks for an Assessment (prevents overwriting with 0 on reload)
  fastify.get(
    '/marks',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.ACADEMIC_COORDINATOR,
          SchoolRole.EXAM_CONTROLLER,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
        ]),
      ],
    },
    async (request, reply) => {
      const { assessmentId } = request.query as { assessmentId?: string };
      if (!assessmentId) {
        return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'assessmentId is required' });
      }
      const schoolId = request.schoolContext!.id;
      const marks = await withTenantContext(schoolId, (tx) => tx.studentMark.findMany({
        where: { schoolId, assessmentId },
        select: {
          studentId: true,
          marksObtained: true,
          grade: true,
          remarks: true,
        },
      }));
      return reply.send({ marks });
    }
  );

  // 1. Bulk marks entry for an assessment (Teacher / School Admin)
  fastify.post(
    '/marks/bulk',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.PRINCIPAL,
          SchoolRole.ACADEMIC_COORDINATOR,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.EXAM_CONTROLLER,
        ]),
      ],
    },
    async (request, reply) => {
      const parsed = BulkMarksEntrySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: parsed.error.issues[0]?.message || 'Invalid marks payload',
        });
      }

      const { assessmentId, entries } = parsed.data;
      const schoolId = request.schoolContext!.id;

      // Verify assessment belongs to this school
      const assessment = await prisma.examAssessment.findFirst({
        where: { id: assessmentId, schoolId },
      });

      if (!assessment) {
        return reply.status(404).send({
          statusCode: 404,
          error: 'Not Found',
          message: 'Assessment not found in this school',
        });
      }

      const studentIds = entries.map((entry) => entry.studentId);
      const uniqueStudentIds = new Set(studentIds);
      if (uniqueStudentIds.size !== studentIds.length) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'A student can appear only once in a marks submission.',
        });
      }

      if (entries.some((entry) => entry.marksObtained > assessment.maxMarks)) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: `Marks cannot exceed the assessment maximum of ${assessment.maxMarks}.`,
        });
      }

      const students = await prisma.student.findMany({
        where: { schoolId, id: { in: studentIds }, status: 'ACTIVE' },
        select: { id: true },
      });
      if (students.length !== uniqueStudentIds.size) {
        return reply.status(400).send({
          error: 'INVALID_STUDENT',
          message: 'Every selected student must be active and belong to this school.',
        });
      }

      // Upsert marks within tenant context
      const savedMarks = await withTenantContext(schoolId, async (tx) => {
        const records = [];
        for (const entry of entries) {
          const percentage =
            assessment.maxMarks > 0
              ? (entry.marksObtained / assessment.maxMarks) * 100
              : 0;
          const cbse = calculateCbseGrade(percentage);

          const record = await tx.studentMark.upsert({
            where: {
              schoolId_studentId_assessmentId: {
                schoolId,
                studentId: entry.studentId,
                assessmentId,
              },
            },
            update: {
              marksObtained: entry.marksObtained,
              grade: cbse.grade,
              remarks: entry.remarks || cbse.remarks,
            },
            create: {
              schoolId,
              studentId: entry.studentId,
              assessmentId,
              marksObtained: entry.marksObtained,
              grade: cbse.grade,
              remarks: entry.remarks || cbse.remarks,
            },
          });
          records.push(record);
        }
        return records;
      });

      return reply.send({
        success: true,
        count: savedMarks.length,
        assessmentId,
      });
    }
  );

  // 2. Report Card generation endpoint
  fastify.get(
    '/students/:studentId/report-card',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
          SchoolRole.TEACHER,
          SchoolRole.CLASS_TEACHER,
          SchoolRole.EXAM_CONTROLLER,
          SchoolRole.PARENT,
        ]),
      ],
    },
    async (request, reply) => {
      const { studentId } = request.params as { studentId: string };
      const schoolId = request.schoolContext!.id;

      // If user is a parent, verify parent-child relation (Layer 4)
      if (request.schoolMembership?.role === SchoolRole.PARENT) {
        const guardianLink = await prisma.studentGuardian.findUnique({
          where: {
            schoolId_guardianUserId_studentId: {
              schoolId,
              guardianUserId: request.userPayload!.userId,
              studentId,
            },
          },
        });
        if (!guardianLink) {
          return reply.status(403).send({
            error: 'FORBIDDEN',
            message: "You are not authorized to view this student's report card",
          });
        }
      }

      const reportCard = await generateStudentReportCard(schoolId, studentId);
      if (!reportCard) {
        return reply.status(404).send({
          statusCode: 404,
          error: 'Not Found',
          message: 'Student report card could not be generated',
        });
      }

      return reply.send(reportCard);
    }
  );

  // 3. Issue Transfer Certificate (School Admin only)
  fastify.post(
    '/students/:studentId/transfer-certificate',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
          SchoolRole.SCHOOL_OWNER,
          SchoolRole.PRINCIPAL,
          SchoolRole.VICE_PRINCIPAL,
          SchoolRole.SCHOOL_ADMIN,
        ]),
      ],
    },
    async (request, reply) => {
      const { studentId } = request.params as { studentId: string };
      const body = (request.body || {}) as any;
      const parsed = IssueTransferCertificateSchema.safeParse({
        ...body,
        studentId,
      });

      if (!parsed.success) {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: parsed.error.issues[0]?.message || 'Invalid TC request payload',
        });
      }

      try {
        const tc = await issueTransferCertificate(
          request.schoolContext!.id,
          request.userPayload!.userId,
          parsed.data
        );

        return reply.status(201).send(tc);
      } catch (err: any) {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: err.message || 'Failed to issue Transfer Certificate',
        });
      }
    }
  );

  // 4. Persist a school-scoped in-app notification.
  fastify.post(
    '/notifications/dispatch',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([SchoolRole.SCHOOL_ADMIN, SchoolRole.TEACHER]),
      ],
    },
    async (request, reply) => {
      const parsed = NotificationJobSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: parsed.error.issues[0]?.message || 'Invalid notification payload',
        });
      }

      const schoolId = request.schoolContext!.id;
      if (parsed.data.recipientPhone) {
        return reply.status(503).send({
          success: false,
          error: 'EXTERNAL_NOTIFICATION_UNAVAILABLE',
          message: 'SMS delivery is not configured. Send this notification in-app by recipientUserId or omit recipientPhone for a school-wide in-app alert.',
        });
      }

      if (parsed.data.recipientUserId) {
        const recipientMembership = await prisma.schoolMembership.findUnique({
          where: {
            schoolId_userId: {
              schoolId,
              userId: parsed.data.recipientUserId,
            },
          },
        });
        if (!recipientMembership || !recipientMembership.isActive) {
          return reply.status(400).send({
            statusCode: 400,
            error: 'INVALID_RECIPIENT',
            message: 'Notification recipient does not have an active membership in this school',
          });
        }
      }

      const notification = await prisma.notification.create({
        data: {
          schoolId,
          recipientUserId: parsed.data.recipientUserId ?? null,
          notificationType: parsed.data.type,
          priority: ['ATTENDANCE_ABSENT', 'FEE_DUE'].includes(parsed.data.type) ? 'HIGH' : 'NORMAL',
          title: parsed.data.title,
          message: parsed.data.body,
        },
      });

      return reply.status(201).send({
        success: true,
        notificationId: notification.id,
        channel: 'in_app',
        message: 'Notification saved to the school in-app feed',
      });
    }
  );
}
