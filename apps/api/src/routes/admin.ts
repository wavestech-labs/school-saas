import { FastifyInstance } from 'fastify';
import { prisma } from '@school-saas/db';
import { SchoolRole } from '@school-saas/contracts';
import { authenticateToken, requireSaasAdmin } from '../plugins/auth.js';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

export async function adminRoutes(fastify: FastifyInstance) {
  // Enforce SaaS Admin authentication on all routes in this plugin
  fastify.addHook('preHandler', authenticateToken);
  fastify.addHook('preHandler', requireSaasAdmin);

  // GET /v1/admin/schools
  fastify.get('/schools', async (request, reply) => {
    const schools = await prisma.school.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { students: true, memberships: true },
        },
        memberships: {
          where: { role: { in: [SchoolRole.SCHOOL_OWNER, SchoolRole.SCHOOL_ADMIN] } },
          include: {
            user: { select: { email: true, isActive: true } },
          },
          take: 1,
        },
      },
    });
    return reply.send({ schools });
  });

  // POST /v1/admin/schools - Coordinated Atomic School & Owner Account Provisioning
  fastify.post('/schools', async (request, reply) => {
    const body = request.body as {
      code: string;
      name: string;
      plan?: string;
      minAppVersion?: string;
      ownerEmail?: string;
      ownerName?: string;
      ownerPassword?: string;
      academicYear?: string;
    };

    if (!body.code || !body.name) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'School code and school name are required',
      });
    }

    const schoolCode = body.code.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const schoolName = body.name.trim();
    const ownerEmail = (body.ownerEmail || `admin@${schoolCode}.edu`).trim().toLowerCase();
    const ownerPassword = body.ownerPassword?.trim() || `${schoolCode.charAt(0).toUpperCase() + schoolCode.slice(1)}@2026!`;

    // 1. Idempotency Check: Verify school code is not already registered
    const existingSchool = await prisma.school.findUnique({
      where: { code: schoolCode },
    });

    if (existingSchool) {
      return reply.status(409).send({
        error: 'SCHOOL_EXISTS',
        message: `School with code "${schoolCode}" already exists. Please choose a unique identifier.`,
      });
    }

    // 2. Coordinated Provisioning Transaction
    const passwordHash = await bcrypt.hash(ownerPassword, 10);
    const currentYear = new Date().getFullYear();
    const academicYearName = body.academicYear?.trim() || `${currentYear}-${currentYear + 1}`;

    const provisioningResult = await prisma.$transaction(async (tx) => {
      // Step A: Create School Tenant Record
      const school = await tx.school.create({
        data: {
          code: schoolCode,
          name: schoolName,
          plan: body.plan || 'STANDARD',
          minAppVersion: body.minAppVersion || '1.0.0',
          status: 'ACTIVE',
        },
      });

      // Step B: Create / Upsert School Owner User Account
      const ownerUser = await tx.user.upsert({
        where: { email: ownerEmail },
        update: { isActive: true },
        create: {
          email: ownerEmail,
          passwordHash,
          isActive: true,
          isSaasAdmin: false,
        },
      });

      // Step C: Provision School Owner Role & Tenant Membership
      const membership = await tx.schoolMembership.create({
        data: {
          schoolId: school.id,
          userId: ownerUser.id,
          role: SchoolRole.SCHOOL_OWNER,
          isActive: true,
        },
      });

      // Step D: Create Initial Academic Year
      const academicYear = await tx.academicYear.create({
        data: {
          schoolId: school.id,
          name: academicYearName,
          isCurrent: true,
        },
      });

      // Step E: Provision Default Fee Heads
      await tx.feeHead.createMany({
        data: [
          { schoolId: school.id, code: 'TUITION', name: 'Tuition Fee', category: 'TUITION' },
          { schoolId: school.id, code: 'ANNUAL', name: 'Annual Development Fee', category: 'ANNUAL' },
          { schoolId: school.id, code: 'TRANSPORT', name: 'Bus Transport Fee', category: 'TRANSPORT' },
          { schoolId: school.id, code: 'EXAM', name: 'Examination & Assessment Fee', category: 'EXAM' },
        ],
        skipDuplicates: true,
      });

      // Step F: Record Provisioning in Audit Log
      await tx.auditLog.create({
        data: {
          schoolId: school.id,
          actorUserId: request.userPayload!.userId,
          action: 'SCHOOL_PROVISIONED_WITH_OWNER',
          entityType: 'schools',
          entityId: school.id,
          details: {
            schoolCode: school.code,
            schoolName: school.name,
            ownerEmail,
            academicYear: academicYear.name,
            provisionedAt: new Date().toISOString(),
          },
        },
      });

      return {
        school,
        owner: {
          id: ownerUser.id,
          email: ownerUser.email,
          role: membership.role,
          initialPassword: ownerPassword,
        },
        academicYear: {
          id: academicYear.id,
          name: academicYear.name,
        },
      };
    });

    return reply.status(201).send({
      success: true,
      message: `School "${schoolName}" and Owner Account "${ownerEmail}" successfully provisioned.`,
      ...provisioningResult,
    });
  });

  // PATCH /v1/admin/schools/:id/status
  fastify.patch('/schools/:id/status', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { status } = request.body as { status: 'ACTIVE' | 'SUSPENDED' };

    if (!['ACTIVE', 'SUSPENDED'].includes(status)) {
      return reply.status(400).send({ error: 'INVALID_STATUS', message: 'Status must be ACTIVE or SUSPENDED' });
    }

    const school = await prisma.school.update({
      where: { id },
      data: { status },
    });

    return reply.send({ school });
  });

  // PATCH /v1/admin/schools/:id/version
  fastify.patch('/schools/:id/version', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { minAppVersion } = request.body as { minAppVersion: string };

    if (!minAppVersion) {
      return reply.status(400).send({ error: 'MISSING_VERSION', message: 'minAppVersion is required' });
    }

    const school = await prisma.school.update({
      where: { id },
      data: { minAppVersion },
    });

    return reply.send({ school });
  });
}
