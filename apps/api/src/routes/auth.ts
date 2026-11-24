import { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { prisma } from '@school-saas/db';
import { LoginRequestSchema, RefreshTokenRequestSchema, SchoolRole } from '@school-saas/contracts';
import { authenticateToken } from '../plugins/auth.js';
import { UserTokenPayload } from '../types.js';

export async function authRoutes(fastify: FastifyInstance) {
  // POST /v1/auth/login
  fastify.post('/login', async (request, reply) => {
    const parseResult = LoginRequestSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parseResult.error.format() });
    }

    const { email, password, schoolId } = parseResult.data;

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

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return reply.status(401).send({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    }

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
      schoolId: schoolId || (user.memberships[0]?.schoolId ?? undefined),
      role: activeRole,
    };

    const accessToken = fastify.jwt.sign(tokenPayload, { expiresIn: '15m' });
    const refreshToken = fastify.jwt.sign(
      { userId: user.id, tokenVersion: user.tokenVersion },
      { expiresIn: '7d' }
    );

    return reply.send({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        isSaasAdmin: user.isSaasAdmin,
        memberships: user.memberships.map((m) => ({
          schoolId: m.schoolId,
          schoolName: m.school.name,
          role: m.role as SchoolRole,
        })),
      },
    });
  });

  // POST /v1/auth/refresh
  fastify.post('/refresh', async (request, reply) => {
    const parseResult = RefreshTokenRequestSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parseResult.error.format() });
    }

    try {
      const decoded = fastify.jwt.verify<{ userId: string; tokenVersion: number }>(parseResult.data.refreshToken);

      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        include: { memberships: { where: { isActive: true }, include: { school: true } } },
      });

      if (!user || !user.isActive || user.tokenVersion !== decoded.tokenVersion) {
        return reply.status(401).send({ error: 'TOKEN_REVOKED', message: 'Refresh token is expired or revoked' });
      }

      const tokenPayload: UserTokenPayload = {
        userId: user.id,
        email: user.email,
        tokenVersion: user.tokenVersion,
        isSaasAdmin: user.isSaasAdmin,
        schoolId: user.memberships[0]?.schoolId,
        role: user.memberships[0]?.role as SchoolRole,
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
}
