import { FastifyInstance } from 'fastify';
import { prisma } from '@school-saas/db';
import { authenticateToken } from '../plugins/auth.js';
import { hashPassword, verifyPassword } from '../lib/password.js';

function validateImageDataUrl(dataUrl: string | null | undefined): boolean {
  if (!dataUrl) return true;
  if (dataUrl.length > 900_000) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl);
}

function isStrongPassword(password: string | undefined): password is string {
  return Boolean(
    password && password.length >= 12 && /[a-z]/.test(password) && /[A-Z]/.test(password) &&
    /\d/.test(password) && /[^A-Za-z0-9]/.test(password),
  );
}

export async function profileRoutes(fastify: FastifyInstance) {
  // GET /v1/profile — Current Authenticated User Profile + Role-Specific ID Card Data
  fastify.get('/', { preHandler: [authenticateToken] }, async (request, reply) => {
    const userId = request.userPayload!.userId;
    const activeSchoolId =
      (request.headers['x-school-id'] as string) || request.userPayload?.schoolId;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        avatarUrl: true,
        isSaasAdmin: true,
        mustChangePassword: true,
        createdAt: true,
        memberships: {
          where: { isActive: true },
          include: {
            school: {
              select: {
                id: true,
                code: true,
                name: true,
                legalName: true,
                shortName: true,
                affiliationBoard: true,
                affiliationNumber: true,
                udiseCode: true,
                email: true,
                phone: true,
                addressLine1: true,
                city: true,
                state: true,
                pincode: true,
                logoUrl: true,
                primaryColor: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      return reply.status(404).send({ error: 'NOT_FOUND', message: 'User not found' });
    }

    const activeMembership = activeSchoolId
      ? user.memberships.find((m) => m.schoolId === activeSchoolId) || user.memberships[0]
      : user.memberships[0];

    const school = activeMembership?.school || null;
    const role = user.isSaasAdmin
      ? 'SAAS_ADMIN'
      : activeMembership?.role || request.userPayload?.role || 'USER';

    // Fetch current academic year & linked wards if Parent
    let currentAcademicYear = 'Not set';
    let linkedChildren: Array<{ fullName: string; admissionNo: string; classSection: string }> = [];

    if (school) {
      const year = await prisma.academicYear.findFirst({
        where: { schoolId: school.id, isCurrent: true },
        select: { name: true },
      });
      if (year) currentAcademicYear = year.name;

      if (role === 'PARENT') {
        const wards = await prisma.studentGuardian.findMany({
          where: { schoolId: school.id, guardianUserId: userId },
          include: {
            student: { select: { fullName: true, admissionNo: true, classSection: true } },
          },
        });
        linkedChildren = wards.map((w) => w.student);
      }
    }

    return reply.send({
      profile: {
        id: user.id,
        email: user.email,
        name: user.name || user.email.split('@')[0],
        phone: user.phone || '',
        avatarUrl: user.avatarUrl || '',
        isSaasAdmin: user.isSaasAdmin,
        mustChangePassword: user.mustChangePassword,
        role,
        memberCode: `EMP-${user.id.substring(0, 6).toUpperCase()}`,
        createdAt: user.createdAt,
        school,
        currentAcademicYear,
        linkedChildren,
      },
    });
  });

  // PATCH /v1/profile — Self-Update Display Name, Phone, Avatar
  fastify.patch('/', { preHandler: [authenticateToken] }, async (request, reply) => {
    const userId = request.userPayload!.userId;
    const body = request.body as {
      name?: string;
      phone?: string;
      avatarUrl?: string | null;
    };

    if (body.avatarUrl !== undefined && !validateImageDataUrl(body.avatarUrl)) {
      return reply.status(400).send({
        error: 'INVALID_IMAGE',
        message: 'Avatar must be a valid PNG, JPEG, or WebP image under 650 KB.',
      });
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        name: body.name !== undefined ? body.name.trim() || null : undefined,
        phone: body.phone !== undefined ? body.phone.trim() || null : undefined,
        avatarUrl: body.avatarUrl !== undefined ? body.avatarUrl || null : undefined,
      },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        avatarUrl: true,
      },
    });

    return reply.send({ profile: updated, message: 'Profile updated successfully.' });
  });

  // POST /v1/profile/change-password — Self-Service Password Rotation
  fastify.post('/change-password', { preHandler: [authenticateToken] }, async (request, reply) => {
    const userId = request.userPayload!.userId;
    const body = request.body as {
      currentPassword?: string;
      newPassword?: string;
    };

    if (!body.currentPassword || !isStrongPassword(body.newPassword)) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'New password must be at least 12 characters and include uppercase, lowercase, number, and symbol.',
      });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return reply.status(404).send({ error: 'NOT_FOUND' });
    }

    const { valid } = await verifyPassword(body.currentPassword, user.passwordHash);
    if (!valid) {
      return reply.status(400).send({
        error: 'INVALID_PASSWORD',
        message: 'Current password is incorrect.',
      });
    }

    const newHash = await hashPassword(body.newPassword);
    await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
        tokenVersion: { increment: 1 },
      },
    });

    return reply.send({
      success: true,
      message: 'Password changed successfully. Please sign in again with your new password.',
    });
  });
}
