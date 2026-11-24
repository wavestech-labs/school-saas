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
import { enqueueNotification } from '../services/notifications.js';

export async function academicRoutes(fastify: FastifyInstance) {
  // 0. List Assessments in School
  fastify.get(
    '/assessments',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([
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
      const assessments = await prisma.examAssessment.findMany({
        where: { schoolId },
        include: {
          term: true,
          subject: true,
        },
        orderBy: { createdAt: 'desc' },
      });

      return reply.send({
        assessments: assessments.map((a) => ({
          id: a.id,
          name: a.name,
          maxMarks: a.maxMarks,
          termName: a.term.name,
          subjectName: a.subject.name,
          subjectCode: a.subject.code,
        })),
      });
    }
  );

  // 1. Bulk marks entry for an assessment (Teacher / School Admin)
  fastify.post(
    '/marks/bulk',
    {
      preHandler: [
        authenticateToken,
        requireActiveSchool,
        requireSchoolRole([SchoolRole.SCHOOL_ADMIN, SchoolRole.TEACHER]),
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

      // Upsert marks within tenant context
      const savedMarks = await withTenantContext(schoolId, async () => {
        const records = [];
        for (const entry of entries) {
          const percentage =
            assessment.maxMarks > 0
              ? (entry.marksObtained / assessment.maxMarks) * 100
              : 0;
          const cbse = calculateCbseGrade(percentage);

          const record = await prisma.studentMark.upsert({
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
        requireSchoolRole([SchoolRole.SCHOOL_ADMIN, SchoolRole.TEACHER, SchoolRole.PARENT]),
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
        requireSchoolRole([SchoolRole.SCHOOL_ADMIN]),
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

  // 4. Dispatch Push Notification via BullMQ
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

      const jobId = await enqueueNotification(parsed.data);

      return reply.status(202).send({
        success: true,
        jobId,
        message: 'Notification enqueued for delivery',
      });
    }
  );
}
