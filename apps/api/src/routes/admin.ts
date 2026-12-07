import { FastifyInstance } from 'fastify';
import { prisma } from '@school-saas/db';
import { SchoolRole } from '@school-saas/contracts';
import { authenticateToken, requireSaasAdmin } from '../plugins/auth.js';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

export async function adminRoutes(fastify: FastifyInstance) {
  const subscriptionPlans = new Set(['STANDARD', 'PREMIUM', 'ENTERPRISE']);
  const schoolIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  // Enforce SaaS Admin authentication on all routes in this plugin
  fastify.addHook('preHandler', authenticateToken);
  fastify.addHook('preHandler', requireSaasAdmin);

  const updateSchoolWithAudit = async (
    schoolId: string,
    actorUserId: string,
    action: string,
    changes: { status?: string; plan?: string; minAppVersion?: string },
  ) => prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_school_id', ${schoolId}, true)`;
    const previous = await tx.school.findUnique({ where: { id: schoolId } });
    if (!previous) return null;

    const changed = Object.entries(changes).some(([key, value]) => (previous as unknown as Record<string, unknown>)[key] !== value);
    if (!changed) return previous;

    const school = await tx.school.update({ where: { id: schoolId }, data: changes });
    const details: Record<string, { from: string; to: string }> = {};
    if (changes.status !== undefined) details.status = { from: previous.status, to: changes.status };
    if (changes.plan !== undefined) details.plan = { from: previous.plan, to: changes.plan };
    if (changes.minAppVersion !== undefined) {
      details.minAppVersion = { from: previous.minAppVersion, to: changes.minAppVersion };
    }
    await tx.auditLog.create({
      data: {
        schoolId,
        actorUserId,
        action,
        entityType: 'schools',
        entityId: schoolId,
        details,
      },
    });
    return school;
  });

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
      trialDays?: number;
      minAppVersion?: string;
      ownerEmail?: string;
      ownerName?: string;
      ownerPassword?: string;
      academicYear?: string;
    };

    if (typeof body.code !== 'string' || typeof body.name !== 'string' || !body.code.trim() || !body.name.trim()) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'School code and school name are required',
      });
    }

    const schoolCode = body.code.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const schoolName = body.name.trim();
    if (body.ownerEmail !== undefined && typeof body.ownerEmail !== 'string') {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'Owner email must be a string.' });
    }
    const ownerEmail = (body.ownerEmail || `admin@${schoolCode}.edu`).trim().toLowerCase();
    if (schoolCode.length > 64 || schoolName.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'School code, name, or owner email is invalid.' });
    }
    if (body.plan !== undefined && !subscriptionPlans.has(body.plan)) {
      return reply.status(400).send({ error: 'INVALID_PLAN', message: 'Choose STANDARD, PREMIUM, or ENTERPRISE.' });
    }
    const trialDays = body.trialDays === undefined ? 15 : body.trialDays;
    if (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 365) {
      return reply.status(400).send({ error: 'INVALID_TRIAL_DAYS', message: 'Trial days must be a whole number from 0 to 365.' });
    }
    const suppliedOwnerPassword = body.ownerPassword?.trim();
    if (suppliedOwnerPassword && (
      suppliedOwnerPassword.length < 12 ||
      !/[a-z]/.test(suppliedOwnerPassword) ||
      !/[A-Z]/.test(suppliedOwnerPassword) ||
      !/\d/.test(suppliedOwnerPassword) ||
      !/[^A-Za-z0-9]/.test(suppliedOwnerPassword)
    )) {
      return reply.status(400).send({
        error: 'WEAK_OWNER_PASSWORD',
        message: 'Owner password must be at least 12 characters and include uppercase, lowercase, number, and symbol.',
      });
    }
    const ownerPassword = suppliedOwnerPassword || `${crypto.randomBytes(24).toString('hex')}Aa1!`;
    const ownerPasswordGenerated = !suppliedOwnerPassword;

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

    const existingOwner = await prisma.user.findUnique({ where: { email: ownerEmail }, select: { id: true } });

    // 2. Coordinated Provisioning Transaction
    const passwordHash = await bcrypt.hash(ownerPassword, 10);
    const currentYear = new Date().getFullYear();
    const academicYearName = body.academicYear?.trim() || `${currentYear}-${currentYear + 1}`;
    const trialEndsAt = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000);

    const provisioningResult = await prisma.$transaction(async (tx) => {
      // Step A: Create School Tenant Record
      const school = await tx.school.create({
        data: {
          code: schoolCode,
          name: schoolName,
          plan: body.plan || 'STANDARD',
          minAppVersion: body.minAppVersion || '1.0.0',
          status: 'ACTIVE',
          trialEndsAt,
        },
      });

      // The rest of provisioning writes school-scoped rows under forced RLS.
      // Carry this school context only for the duration of the transaction.
      await tx.$executeRaw`SELECT set_config('app.current_school_id', ${school.id}, true)`;

      // Step B: Create / Upsert School Owner User Account
      const ownerUser = await tx.user.upsert({
        where: { email: ownerEmail },
        update: { isActive: true },
        create: {
          email: ownerEmail,
          passwordHash,
          isActive: true,
          isSaasAdmin: false,
          mustChangePassword: ownerPasswordGenerated,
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
          initialPassword: existingOwner ? null : ownerPassword,
          mustChangePassword: existingOwner ? ownerUser.mustChangePassword : ownerPasswordGenerated,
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
    const { status } = (request.body || {}) as { status?: 'ACTIVE' | 'SUSPENDED' };

    if (!schoolIdPattern.test(id)) {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'School ID is invalid.' });
    }
    if (status !== 'ACTIVE' && status !== 'SUSPENDED') {
      return reply.status(400).send({ error: 'INVALID_STATUS', message: 'Status must be ACTIVE or SUSPENDED' });
    }

    const school = await updateSchoolWithAudit(
      id,
      request.userPayload!.userId,
      'SCHOOL_STATUS_UPDATED',
      { status },
    );
    if (!school) return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'School does not exist.' });

    return reply.send({ school });
  });

  // PATCH /v1/admin/schools/:id/plan
  fastify.patch('/schools/:id/plan', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { plan } = (request.body || {}) as { plan?: string };
    if (!schoolIdPattern.test(id)) {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'School ID is invalid.' });
    }
    if (!plan || !subscriptionPlans.has(plan)) {
      return reply.status(400).send({ error: 'INVALID_PLAN', message: 'Choose STANDARD, PREMIUM, or ENTERPRISE.' });
    }

    const school = await updateSchoolWithAudit(
      id,
      request.userPayload!.userId,
      'SCHOOL_PLAN_UPDATED',
      { plan },
    );
    if (!school) return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'School does not exist.' });
    return reply.send({ school });
  });

  // PATCH /v1/admin/schools/:id/subscription - mark a school paid through a date
  fastify.patch('/schools/:id/subscription', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { paidThrough } = (request.body || {}) as { paidThrough?: string };
    if (!schoolIdPattern.test(id)) {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'School ID is invalid.' });
    }
    if (typeof paidThrough !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(paidThrough)) {
      return reply.status(400).send({ error: 'INVALID_PAID_THROUGH', message: 'Choose a valid paid-through date.' });
    }
    const endDate = new Date(`${paidThrough}T18:29:59.999Z`);
    const now = new Date();
    if (
      !Number.isFinite(endDate.getTime()) ||
      endDate.toISOString().slice(0, 10) !== paidThrough ||
      endDate <= now ||
      endDate.getTime() > now.getTime() + 10 * 366 * 24 * 60 * 60 * 1000
    ) {
      return reply.status(400).send({ error: 'INVALID_PAID_THROUGH', message: 'Paid-through date must be in the future and within 10 years.' });
    }
    const school = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_school_id', ${id}, true)`;
      const previous = await tx.school.findUnique({ where: { id } });
      if (!previous) return null;
      const updated = await tx.school.update({ where: { id }, data: { subscriptionEndsAt: endDate, trialEndsAt: null } });
      await tx.auditLog.create({
        data: {
          schoolId: id,
          actorUserId: request.userPayload!.userId,
          action: 'SCHOOL_SUBSCRIPTION_PAID_THROUGH_UPDATED',
          entityType: 'schools',
          entityId: id,
          details: {
            previousTrialEndsAt: previous.trialEndsAt?.toISOString() ?? null,
            previousSubscriptionEndsAt: previous.subscriptionEndsAt?.toISOString() ?? null,
            subscriptionEndsAt: endDate.toISOString(),
          },
        },
      });
      return updated;
    });
    if (!school) return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'School does not exist.' });
    return reply.send({ school });
  });

  // PATCH /v1/admin/schools/:id/version
  fastify.patch('/schools/:id/version', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { minAppVersion } = (request.body || {}) as { minAppVersion?: string };

    if (!schoolIdPattern.test(id)) {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'School ID is invalid.' });
    }
    if (typeof minAppVersion !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(minAppVersion)) {
      return reply.status(400).send({ error: 'INVALID_VERSION', message: 'minAppVersion must use semantic version format, such as 1.0.0.' });
    }

    const school = await updateSchoolWithAudit(
      id,
      request.userPayload!.userId,
      'SCHOOL_MIN_APP_VERSION_UPDATED',
      { minAppVersion },
    );
    if (!school) return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'School does not exist.' });

    return reply.send({ school });
  });
}
