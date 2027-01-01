import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { prisma } from '@school-saas/db';
import { LoginRequestSchema, RefreshTokenRequestSchema, SchoolRole } from '@school-saas/contracts';
import { authenticateToken } from '../plugins/auth.js';
import { UserTokenPayload } from '../types.js';
import { sendMailForSchool, isSmtpConfigured } from '../lib/mailer.js';
import { hashPassword, verifyPassword } from '../lib/password.js';

function isStrongPassword(password: string | undefined): password is string {
  return Boolean(
    password && password.length >= 12 && /[a-z]/.test(password) && /[A-Z]/.test(password) &&
    /\d/.test(password) && /[^A-Za-z0-9]/.test(password),
  );
}

export async function authRoutes(fastify: FastifyInstance) {
  // POST /v1/auth/login
  fastify.post('/login', { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } }, async (request, reply) => {
    const parseResult = LoginRequestSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parseResult.error.format() });
    }

    const { email, password } = parseResult.data;
    let schoolId = parseResult.data.schoolId;
    if (parseResult.data.schoolDomain) {
      const suppliedAddress = parseResult.data.schoolDomain.trim().toLowerCase().replace(/\.$/, '');
      const host = suppliedAddress.includes('.') ? suppliedAddress.split('.')[0] : suppliedAddress;
      const domain = await prisma.schoolDomain.findUnique({ where: { hostname: host }, select: { schoolId: true, status: true } });
      if (!domain || domain.status !== 'ACTIVE') {
        return reply.status(404).send({ error: 'SCHOOL_DOMAIN_NOT_FOUND', message: 'This school address is not active.' });
      }
      if (schoolId && schoolId !== domain.schoolId) {
        return reply.status(400).send({ error: 'SCHOOL_DOMAIN_MISMATCH', message: 'School address does not match the selected school.' });
      }
      schoolId = domain.schoolId;
    }

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: {
        memberships: {
          where: { isActive: true },
          include: { school: true },
        },
      },
    });

    if (!user) {
      return reply.status(401).send({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    }

    if (!user.isActive) {
      return reply.status(401).send({ error: 'ACCOUNT_DEACTIVATED', message: 'User account is deactivated' });
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const waitMins = Math.max(1, Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000));
      return reply.status(423).send({
        error: 'ACCOUNT_LOCKED',
        message: `Account temporarily locked after repeated failed attempts. Try again in ${waitMins} minute(s).`,
      });
    }

    const { valid: isMatch, needsRehash } = await verifyPassword(password, user.passwordHash);
    if (!isMatch) {
      const nextAttempts = (user.failedLoginAttempts || 0) + 1;
      const shouldLock = nextAttempts >= 5;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : nextAttempts,
          lockedUntil: shouldLock ? new Date(Date.now() + 15 * 60 * 1000) : undefined,
        },
      });
      return reply.status(shouldLock ? 423 : 401).send({
        error: shouldLock ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
        message: shouldLock
          ? 'Too many failed login attempts. Account locked for 15 minutes.'
          : 'Invalid email or password',
      });
    }

    const upgradedHash = needsRehash ? await hashPassword(password) : undefined;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        ...(upgradedHash ? { passwordHash: upgradedHash } : {}),
      },
    });

    let activeRole: SchoolRole | undefined;
    if (schoolId) {
      const targetMembership = user.memberships.find((m) => m.schoolId === schoolId);
      if (!targetMembership && !user.isSaasAdmin) {
        return reply.status(403).send({ error: 'FORBIDDEN', message: 'No active membership in specified school' });
      }
      activeRole = targetMembership ? (targetMembership.role as SchoolRole) : SchoolRole.SAAS_ADMIN;
    } else if (user.memberships.length > 0) {
      activeRole = user.memberships[0].role as SchoolRole;
    }

    const tokenPayload: UserTokenPayload = {
      userId: user.id,
      email: user.email,
      tokenVersion: user.tokenVersion,
      isSaasAdmin: user.isSaasAdmin,
      tokenType: 'access',
      schoolId: schoolId || (user.memberships[0]?.schoolId ?? undefined),
      role: activeRole,
    };

    const accessToken = fastify.jwt.sign(tokenPayload, { expiresIn: '15m' });
    const refreshToken = fastify.jwt.sign(
      {
        userId: user.id,
        tokenVersion: user.tokenVersion,
        tokenType: 'refresh',
        schoolId: tokenPayload.schoolId,
      },
      { expiresIn: '7d' }
    );

    return reply.send({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        isSaasAdmin: user.isSaasAdmin,
        activeSchoolId: schoolId || null,
        mustChangePassword: user.mustChangePassword,
        memberships: user.memberships.map((m) => ({
          schoolId: m.schoolId,
          schoolName: m.school.name,
          role: m.role as SchoolRole,
        })),
      },
    });
  });

  // POST /v1/auth/refresh
  fastify.post('/refresh', { config: { rateLimit: { max: 30, timeWindow: '15 minutes' } } }, async (request, reply) => {
    const parseResult = RefreshTokenRequestSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parseResult.error.format() });
    }

    try {
      const decoded = fastify.jwt.verify<{
        userId: string;
        tokenVersion: number;
        tokenType?: string;
        schoolId?: string;
      }>(parseResult.data.refreshToken);

      if (decoded.tokenType !== 'refresh') {
        return reply.status(401).send({ error: 'INVALID_TOKEN_TYPE', message: 'Invalid refresh token type' });
      }

      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        include: { memberships: { where: { isActive: true }, include: { school: true } } },
      });

      if (!user || !user.isActive || user.tokenVersion !== decoded.tokenVersion) {
        return reply.status(401).send({ error: 'TOKEN_REVOKED', message: 'Refresh token is expired or revoked' });
      }

      if (!user.isSaasAdmin && user.memberships.length === 0) {
        return reply.status(403).send({
          error: 'MEMBERSHIP_INACTIVE',
          message: 'No active school membership found',
        });
      }

      const targetMembership =
        (decoded.schoolId && user.memberships.find((m) => m.schoolId === decoded.schoolId)) ||
        user.memberships[0];

      const tokenPayload: UserTokenPayload = {
        userId: user.id,
        email: user.email,
        tokenVersion: user.tokenVersion,
        isSaasAdmin: user.isSaasAdmin,
        tokenType: 'access',
        schoolId: targetMembership?.schoolId,
        role: targetMembership ? (targetMembership.role as SchoolRole) : SchoolRole.SAAS_ADMIN,
      };

      const accessToken = fastify.jwt.sign(tokenPayload, { expiresIn: '15m' });
      return reply.send({ accessToken });
    } catch {
      return reply.status(401).send({ error: 'INVALID_TOKEN', message: 'Invalid refresh token' });
    }
  });

  // POST /v1/auth/logout (Revocation Kill-Switch: increments token_version)
  fastify.post('/logout', { preHandler: [authenticateToken] }, async (request, reply) => {
    if (!request.userPayload) {
      return reply.status(401).send({ error: 'UNAUTHORIZED' });
    }

    await prisma.user.update({
      where: { id: request.userPayload.userId },
      data: { tokenVersion: { increment: 1 } },
    });

    return reply.send({ success: true, message: 'Logged out successfully. All sessions revoked.' });
  });

  // POST /v1/auth/forgot-password
  fastify.post('/forgot-password', { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } }, async (request, reply) => {
    const body = request.body as { email?: string };
    const email = body?.email?.trim().toLowerCase();
    if (!email) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'Email is required.' });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { isActive: true },
          select: { schoolId: true },
          take: 1,
        },
      },
    });
    const primarySchoolId = user?.memberships[0]?.schoolId;
    const schoolEmailEnabled = primarySchoolId
      ? Boolean(
          await prisma.schoolEmailConfig.findFirst({
            where: { schoolId: primarySchoolId, enabled: true, notifyPasswordReset: true },
            select: { id: true },
          }),
        )
      : false;

    if (!isSmtpConfigured() && !schoolEmailEnabled) {
      return reply.send({
        success: true,
        emailSent: false,
        message:
          'Automated email (SMTP) is not configured on this server. Please contact your School Principal or School Admin to reset your password from Staff Administration.',
      });
    }

    if (user && user.isActive) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      await prisma.user.update({
        where: { id: user.id },
        data: { resetTokenHash: tokenHash, resetTokenExpiresAt: expiresAt },
      });

      const webBase = process.env.WEB_APP_URL || 'http://localhost:3000';
      const resetUrl = `${webBase}/reset-password?token=${rawToken}`;
      const delivery = await sendMailForSchool(primarySchoolId, {
        to: user.email,
        subject: 'WavesEdu — Password Reset Link',
        text: `Reset your password using this link (valid for 30 minutes):\n${resetUrl}`,
        event: 'password_reset',
      });
      if (!delivery.sent) request.log.error({ code: 'RESET_EMAIL_DELIVERY_FAILED', reason: delivery.reason }, 'Password reset delivery failed');
    }

    return reply.send({
      success: true,
      message: 'If an active account exists for that email, a password reset link has been sent.',
    });
  });

  // POST /v1/auth/reset-password
  fastify.post('/reset-password', { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } }, async (request, reply) => {
    const body = request.body as { token?: string; newPassword?: string };
    if (!body?.token || !isStrongPassword(body?.newPassword)) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'New password must be at least 12 characters and include uppercase, lowercase, number, and symbol.',
      });
    }

    const tokenHash = crypto.createHash('sha256').update(body.token).digest('hex');
    const user = await prisma.user.findFirst({
      where: {
        resetTokenHash: tokenHash,
        resetTokenExpiresAt: { gt: new Date() },
      },
    });

    if (!user) {
      return reply.status(400).send({
        error: 'INVALID_OR_EXPIRED_TOKEN',
        message: 'Reset link is invalid or has expired.',
      });
    }

    const newHash = await hashPassword(body.newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        tokenVersion: { increment: 1 },
      },
    });

    return reply.send({
      success: true,
      message: 'Password reset successfully. You can now sign in with your new password.',
    });
  });
}
