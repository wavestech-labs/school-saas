import { FastifyInstance } from 'fastify';
import { SchoolRole } from '@school-saas/contracts';
import { withTenantContext } from '@school-saas/db';
import { authenticateToken, requireActiveSchool, requireSchoolRole } from '../plugins/auth.js';

const SCHOOL_STAFF_ROLES = [
  SchoolRole.SCHOOL_OWNER,
  SchoolRole.PRINCIPAL,
  SchoolRole.VICE_PRINCIPAL,
  SchoolRole.SCHOOL_ADMIN,
  SchoolRole.ACADEMIC_COORDINATOR,
  SchoolRole.TEACHER,
  SchoolRole.CLASS_TEACHER,
];

const NOTICE_ADMIN_ROLES = [
  SchoolRole.SCHOOL_OWNER,
  SchoolRole.PRINCIPAL,
  SchoolRole.VICE_PRINCIPAL,
  SchoolRole.SCHOOL_ADMIN,
];

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function communityRoutes(fastify: FastifyInstance) {
  // GET /v1/school/homework
  fastify.get('/homework', { preHandler: [authenticateToken, requireActiveSchool] }, async (request, reply) => {
    const schoolId = request.schoolContext!.id;
    const { className } = (request.query || {}) as { className?: string };
    const items = await withTenantContext(schoolId, (tx) =>
      tx.homework.findMany({
        where: {
          schoolId,
          ...(className?.trim() ? { className: className.trim() } : {}),
        },
        orderBy: [{ assignedDate: 'desc' }, { createdAt: 'desc' }],
        take: 50,
      }),
    );
    return reply.send({ items });
  });

  // POST /v1/school/homework
  fastify.post(
    '/homework',
    { preHandler: [authenticateToken, requireActiveSchool, requireSchoolRole(SCHOOL_STAFF_ROLES)] },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = (request.body || {}) as {
        className?: string;
        subject?: string;
        title?: string;
        details?: string;
        assignedDate?: string;
        dueDate?: string;
      };
      const className = body.className?.trim();
      const subject = body.subject?.trim();
      const title = body.title?.trim();
      if (!className || !subject || !title) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'className, subject, and title are required.',
        });
      }
      const assignedDate = body.assignedDate ? new Date(`${body.assignedDate}T00:00:00.000Z`) : new Date();
      const dueDate = body.dueDate?.trim() ? new Date(`${body.dueDate.trim()}T00:00:00.000Z`) : null;

      const item = await withTenantContext(schoolId, (tx) =>
        tx.homework.create({
          data: {
            schoolId,
            className: className.slice(0, 80),
            subject: subject.slice(0, 80),
            title: title.slice(0, 200),
            details: body.details?.trim() || null,
            assignedDate,
            dueDate,
            createdById: request.userPayload?.userId || null,
          },
        }),
      );
      return reply.status(201).send({ item });
    },
  );

  // DELETE /v1/school/homework/:id
  fastify.delete(
    '/homework/:id',
    { preHandler: [authenticateToken, requireActiveSchool, requireSchoolRole(SCHOOL_STAFF_ROLES)] },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { id } = request.params as { id: string };
      if (!uuidPattern.test(id)) {
        return reply.status(400).send({ error: 'INVALID_ID', message: 'Invalid homework ID.' });
      }
      const deleted = await withTenantContext(schoolId, (tx) =>
        tx.homework.deleteMany({ where: { id, schoolId } }),
      );
      if (deleted.count === 0) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Homework item not found.' });
      }
      return reply.send({ deleted: true });
    },
  );

  // GET /v1/school/notices
  fastify.get('/notices', { preHandler: [authenticateToken, requireActiveSchool] }, async (request, reply) => {
    const schoolId = request.schoolContext!.id;
    const notices = await withTenantContext(schoolId, (tx) =>
      tx.schoolNotice.findMany({
        where: { schoolId },
        orderBy: [{ publishedAt: 'desc' }],
        take: 50,
      }),
    );
    return reply.send({ notices });
  });

  // POST /v1/school/notices
  fastify.post(
    '/notices',
    { preHandler: [authenticateToken, requireActiveSchool, requireSchoolRole(NOTICE_ADMIN_ROLES)] },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const body = (request.body || {}) as {
        title?: string;
        body?: string;
        audience?: 'ALL' | 'PARENTS' | 'STAFF';
        priority?: 'HIGH' | 'NORMAL' | 'LOW';
      };
      const title = body.title?.trim();
      const content = body.body?.trim();
      if (!title || !content) {
        return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'Notice title and message are required.' });
      }
      const audience = body.audience && ['ALL', 'PARENTS', 'STAFF'].includes(body.audience) ? body.audience : 'ALL';
      const priority = body.priority && ['HIGH', 'NORMAL', 'LOW'].includes(body.priority) ? body.priority : 'NORMAL';

      const notice = await withTenantContext(schoolId, (tx) =>
        tx.schoolNotice.create({
          data: {
            schoolId,
            title: title.slice(0, 160),
            body: content.slice(0, 2000),
            audience,
            priority,
            createdById: request.userPayload?.userId || null,
          },
        }),
      );
      return reply.status(201).send({ notice });
    },
  );

  // DELETE /v1/school/notices/:id
  fastify.delete(
    '/notices/:id',
    { preHandler: [authenticateToken, requireActiveSchool, requireSchoolRole(NOTICE_ADMIN_ROLES)] },
    async (request, reply) => {
      const schoolId = request.schoolContext!.id;
      const { id } = request.params as { id: string };
      if (!uuidPattern.test(id)) {
        return reply.status(400).send({ error: 'INVALID_ID', message: 'Invalid notice ID.' });
      }
      const deleted = await withTenantContext(schoolId, (tx) =>
        tx.schoolNotice.deleteMany({ where: { id, schoolId } }),
      );
      if (deleted.count === 0) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Notice not found.' });
      }
      return reply.send({ deleted: true });
    },
  );
}
