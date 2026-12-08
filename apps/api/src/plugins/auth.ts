import { FastifyRequest, FastifyReply } from 'fastify';
import { SchoolRole } from '@school-saas/contracts';
import { prisma, setCurrentTenantScope, withTenantContext } from '@school-saas/db';
import { UserTokenPayload } from '../types.js';

/**
 * Layer 1: Authenticate short-lived JWT & token_version kill-switch
 */
export async function authenticateToken(request: FastifyRequest, reply: FastifyReply) {
  try {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return reply.status(401).send({ error: 'UNAUTHORIZED', message: 'Missing or malformed Authorization header' });
    }

    const token = authHeader.substring(7);
    const decoded = request.server.jwt.verify<UserTokenPayload>(token);

    if (decoded.tokenType === 'refresh') {
      return reply.status(401).send({
        error: 'INVALID_TOKEN_TYPE',
        message: 'Refresh token cannot be used to access API resources',
      });
    }

    // Live kill-switch check against database
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, email: true, isActive: true, isSaasAdmin: true, tokenVersion: true, mustChangePassword: true },
    });

    if (!user) {
      return reply.status(401).send({ error: 'USER_NOT_FOUND', message: 'User account does not exist' });
    }

    if (!user.isActive) {
      return reply.status(401).send({ error: 'ACCOUNT_DEACTIVATED', message: 'User account is deactivated' });
    }

    if (user.tokenVersion !== decoded.tokenVersion) {
      return reply.status(401).send({
        error: 'TOKEN_REVOKED',
        message: 'Token has been revoked by a new login or password reset',
      });
    }

    const path = request.url.split('?')[0].replace(/\/+$/, '') || '/';
    const allowedDuringPasswordChange =
      (request.method === 'GET' && path === '/v1/session/verify') ||
      (request.method === 'POST' && (path === '/v1/profile/change-password' || path === '/v1/auth/logout'));
    if (user.mustChangePassword && !allowedDuringPasswordChange) {
      return reply.status(403).send({
        error: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Change your temporary password before using school data.',
      });
    }

    request.userPayload = {
      userId: user.id,
      email: user.email,
      tokenVersion: user.tokenVersion,
      isSaasAdmin: user.isSaasAdmin,
      mustChangePassword: user.mustChangePassword,
      schoolId: decoded.schoolId,
      role: decoded.role,
    };
    if (decoded.schoolId) setCurrentTenantScope(decoded.schoolId);
  } catch (err) {
    return reply.status(401).send({ error: 'INVALID_TOKEN', message: 'Token verification failed' });
  }
}

/**
 * Layer 2: School Subscription & Status Gate
 */
export async function requireActiveSchool(request: FastifyRequest, reply: FastifyReply) {
  const schoolId =
    (request.headers['x-school-id'] as string) ||
    request.userPayload?.schoolId ||
    (request.params as Record<string, string>)?.schoolId;

  if (!schoolId) {
    return reply.status(400).send({ error: 'MISSING_SCHOOL_ID', message: 'School ID must be specified' });
  }

  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRe.test(schoolId)) {
    return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'Invalid School ID format' });
  }

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, code: true, name: true, status: true, minAppVersion: true, trialEndsAt: true, subscriptionEndsAt: true },
  });

  if (!school) {
    return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'School does not exist' });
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

  request.schoolContext = school;
  setCurrentTenantScope(school.id);
}

/**
 * Layer 3: RBAC Membership Guard
 */
export function requireSchoolRole(allowedRoles: SchoolRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.userPayload || !request.schoolContext) {
      return reply.status(500).send({ error: 'SERVER_ERROR', message: 'Security pipeline not initialized' });
    }

    // SaaS Admin bypasses school-level membership checks
    if (request.userPayload.isSaasAdmin) {
      return;
    }

    const membership = await prisma.schoolMembership.findUnique({
      where: {
        schoolId_userId: {
          schoolId: request.schoolContext.id,
          userId: request.userPayload.userId,
        },
      },
    });

    if (!membership || !membership.isActive) {
      return reply.status(403).send({
        error: 'MEMBERSHIP_INACTIVE',
        message: 'No active membership found for this school',
      });
    }

    if (!allowedRoles.includes(membership.role as SchoolRole)) {
      return reply.status(403).send({
        error: 'FORBIDDEN_ROLE',
        message: `Role ${membership.role} does not have access to this resource`,
      });
    }

    request.schoolMembership = {
      id: membership.id,
      role: membership.role as SchoolRole,
      isActive: membership.isActive,
    };
  };
}

/**
 * Layer 4: Parent-Child Relational Link Verification
 */
export async function verifyParentStudentRelation(request: FastifyRequest, reply: FastifyReply) {
  if (!request.userPayload || !request.schoolContext) {
    return reply.status(500).send({ error: 'SERVER_ERROR', message: 'Security pipeline not initialized' });
  }

  const studentId = (request.params as Record<string, string>)?.studentId;
  if (!studentId) {
    return reply.status(400).send({ error: 'MISSING_STUDENT_ID', message: 'Student ID parameter is required' });
  }

  const schoolId = request.schoolContext.id;
  const guardianUserId = request.userPayload.userId;
  const guardianLink = await withTenantContext(schoolId, (tx) => tx.studentGuardian.findUnique({
    where: {
      schoolId_guardianUserId_studentId: {
        schoolId,
        guardianUserId,
        studentId: studentId,
      },
    },
  }));

  if (!guardianLink) {
    return reply.status(403).send({
      error: 'UNAUTHORIZED_STUDENT_ACCESS',
      message: 'Parent is not authorized to access this student record',
    });
  }
}

/**
 * SaaS Admin Gate
 */
export async function requireSaasAdmin(request: FastifyRequest, reply: FastifyReply) {
  if (!request.userPayload || !request.userPayload.isSaasAdmin) {
    return reply.status(403).send({ error: 'FORBIDDEN', message: 'SaaS Admin privileges required' });
  }
}
