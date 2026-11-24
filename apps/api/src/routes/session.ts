import { FastifyInstance } from 'fastify';
import { prisma } from '@school-saas/db';
import { SchoolRole, SchoolStatus } from '@school-saas/contracts';
import { authenticateToken } from '../plugins/auth.js';

export async function sessionRoutes(fastify: FastifyInstance) {
  // GET /v1/session/verify (Heartbeat polled every 15 seconds)
  fastify.get('/verify', { preHandler: [authenticateToken] }, async (request, reply) => {
    const userPayload = request.userPayload!;
    const schoolId = (request.headers['x-school-id'] as string) || userPayload.schoolId;
    const clientAppVersion = request.headers['x-app-version'] as string | undefined;

    let schoolData = null;

    if (schoolId) {
      const school = await prisma.school.findUnique({
        where: { id: schoolId },
        select: { id: true, code: true, name: true, status: true, minAppVersion: true },
      });

      if (!school) {
        return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'Selected school was not found' });
      }

      if (school.status === 'SUSPENDED') {
        return reply.status(403).send({
          error: 'SCHOOL_SUSPENDED',
          message: 'School subscription has been suspended or expired',
        });
      }

      let userRole: SchoolRole | undefined = userPayload.role;
      if (!userRole && !userPayload.isSaasAdmin) {
        const membership = await prisma.schoolMembership.findUnique({
          where: { schoolId_userId: { schoolId: school.id, userId: userPayload.userId } },
        });
        if (!membership || !membership.isActive) {
          return reply.status(403).send({ error: 'MEMBERSHIP_INACTIVE', message: 'Membership is inactive or revoked' });
        }
        userRole = membership.role as SchoolRole;
      }

      schoolData = {
        id: school.id,
        code: school.code,
        name: school.name,
        status: school.status as SchoolStatus,
        minAppVersion: school.minAppVersion,
        role: userRole || SchoolRole.SAAS_ADMIN,
      };
    }

    return reply.send({
      valid: true,
      userId: userPayload.userId,
      email: userPayload.email,
      isActive: true,
      isSaasAdmin: userPayload.isSaasAdmin,
      tokenVersion: userPayload.tokenVersion,
      school: schoolData,
    });
  });
}
