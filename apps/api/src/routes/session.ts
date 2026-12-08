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
      const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidRe.test(schoolId)) {
        return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'Invalid School ID format' });
      }

      const school = await prisma.school.findUnique({
        where: { id: schoolId },
        select: { id: true, code: true, name: true, status: true, minAppVersion: true, trialEndsAt: true, subscriptionEndsAt: true },
      });

      if (!school) {
        return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'Selected school was not found' });
      }

      if (school.status === 'SUSPENDED') {
        return reply.status(403).send({
          error: 'SCHOOL_SUSPENDED',
          message: 'School access is suspended. Contact your Main Admin.',
        });
      }

      const accessEndsAt = school.subscriptionEndsAt ?? school.trialEndsAt;
      if (accessEndsAt && accessEndsAt <= new Date()) {
        const subscriptionSettings = await prisma.platformSubscriptionSettings.findUnique({
          where: { id: 1 },
          select: { gracePeriodDays: true, supportEmail: true, supportPhone: true },
        });
        const graceEndsAt = new Date(accessEndsAt.getTime() + (subscriptionSettings?.gracePeriodDays ?? 0) * 24 * 60 * 60 * 1000);
        if (graceEndsAt <= new Date()) {
          return reply.status(403).send({
            error: school.subscriptionEndsAt ? 'SUBSCRIPTION_EXPIRED' : 'TRIAL_EXPIRED',
            message: 'School access has expired. Contact WavesEdu Main Admin to renew access.',
            supportEmail: subscriptionSettings?.supportEmail ?? null,
            supportPhone: subscriptionSettings?.supportPhone ?? null,
          });
        }
      }

      let userRole: SchoolRole | undefined = userPayload.isSaasAdmin ? SchoolRole.SAAS_ADMIN : undefined;
      if (!userPayload.isSaasAdmin) {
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

    const memberships = await prisma.schoolMembership.findMany({
      where: { userId: userPayload.userId, isActive: true },
      include: {
        school: {
          select: { id: true, name: true, code: true, status: true },
        },
      },
    });

    const membershipsData = memberships.map((m) => ({
      schoolId: m.schoolId,
      schoolName: m.school.name,
      role: m.role,
    }));

    return reply.send({
      valid: true,
      userId: userPayload.userId,
      email: userPayload.email,
      isActive: true,
      isSaasAdmin: userPayload.isSaasAdmin,
      mustChangePassword: userPayload.mustChangePassword ?? false,
      tokenVersion: userPayload.tokenVersion,
      school: schoolData,
      user: {
        id: userPayload.userId,
        email: userPayload.email,
        isSaasAdmin: userPayload.isSaasAdmin,
        mustChangePassword: userPayload.mustChangePassword ?? false,
      },
      memberships: membershipsData,
    });
  });
}
