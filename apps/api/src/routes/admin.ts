import { FastifyInstance } from 'fastify';
import { prisma } from '@school-saas/db';
import { SchoolRole } from '@school-saas/contracts';
import { authenticateToken, requireSaasAdmin } from '../plugins/auth.js';
import crypto from 'node:crypto';
import { hashPassword } from '../lib/password.js';
import { encryptSecret, isEmailConfigEncryptionReady } from '../lib/secret-box.js';
import { sendMailForSchool } from '../lib/mailer.js';
import { schoolDomainSuggestions, schoolRouteForSlug, validateSchoolDomainSlug } from '../lib/school-routing.js';

export async function adminRoutes(fastify: FastifyInstance) {
  const subscriptionPlans = new Set(['STANDARD', 'PREMIUM', 'ENTERPRISE']);
  const schoolIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const defaultPlanCatalog = {
    STANDARD: { monthlyPerStudentPaise: null, yearlyDiscountPercent: 0, setupFeePaise: null },
    PREMIUM: { monthlyPerStudentPaise: null, yearlyDiscountPercent: 0, setupFeePaise: null },
    ENTERPRISE: { monthlyPerStudentPaise: null, yearlyDiscountPercent: 0, setupFeePaise: null },
  };

  // Enforce SaaS Admin authentication on all routes in this plugin
  fastify.addHook('preHandler', authenticateToken);
  fastify.addHook('preHandler', requireSaasAdmin);

  fastify.get('/billing/settings', async (_request, reply) => {
    const settings = await prisma.platformSubscriptionSettings.findUnique({ where: { id: 1 } });
    return reply.send({ settings: settings ?? {
      id: 1,
      defaultTrialDays: 15,
      gracePeriodDays: 0,
      planCatalog: defaultPlanCatalog,
      supportEmail: null,
      supportPhone: null,
      updatedAt: null,
    } });
  });

  fastify.patch('/billing/settings', async (request, reply) => {
    const body = (request.body || {}) as Record<string, unknown>;
    const previous = await prisma.platformSubscriptionSettings.findUnique({ where: { id: 1 } });
    const defaultTrialDays = body.defaultTrialDays ?? previous?.defaultTrialDays ?? 15;
    const gracePeriodDays = body.gracePeriodDays ?? previous?.gracePeriodDays ?? 0;
    if (!Number.isInteger(defaultTrialDays) || Number(defaultTrialDays) < 0 || Number(defaultTrialDays) > 365) {
      return reply.status(400).send({ error: 'INVALID_TRIAL_DAYS', message: 'Default trial must be a whole number from 0 to 365.' });
    }
    if (!Number.isInteger(gracePeriodDays) || Number(gracePeriodDays) < 0 || Number(gracePeriodDays) > 60) {
      return reply.status(400).send({ error: 'INVALID_GRACE_PERIOD', message: 'Grace period must be a whole number from 0 to 60 days.' });
    }

    const supportEmail = body.supportEmail === undefined ? previous?.supportEmail ?? null : body.supportEmail;
    const supportPhone = body.supportPhone === undefined ? previous?.supportPhone ?? null : body.supportPhone;
    if (supportEmail !== null && (typeof supportEmail !== 'string' || supportEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail))) {
      return reply.status(400).send({ error: 'INVALID_SUPPORT_EMAIL', message: 'Enter a valid support email or leave it blank.' });
    }
    if (supportPhone !== null && (typeof supportPhone !== 'string' || supportPhone.length > 30 || !/^[+()\d .-]+$/.test(supportPhone))) {
      return reply.status(400).send({ error: 'INVALID_SUPPORT_PHONE', message: 'Enter a valid support phone number or leave it blank.' });
    }

    let planCatalog = body.planCatalog ?? previous?.planCatalog ?? defaultPlanCatalog;
    if (body.planCatalog !== undefined) {
      if (!planCatalog || typeof planCatalog !== 'object' || Array.isArray(planCatalog)) {
        return reply.status(400).send({ error: 'INVALID_PLAN_CATALOG', message: 'Plan prices must be provided for the three plan names.' });
      }
      const catalog = planCatalog as Record<string, unknown>;
      for (const plan of subscriptionPlans) {
        const item = catalog[plan];
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          return reply.status(400).send({ error: 'INVALID_PLAN_CATALOG', message: `Missing settings for ${plan}.` });
        }
        const values = item as Record<string, unknown>;
        for (const field of ['monthlyPerStudentPaise', 'yearlyDiscountPercent', 'setupFeePaise']) {
          const value = values[field];
          if (value !== null && (!Number.isInteger(value) || Number(value) < 0 || Number(value) > 1_000_000_000)) {
            return reply.status(400).send({ error: 'INVALID_PLAN_CATALOG', message: `${plan} ${field} must be blank or a whole non-negative amount.` });
          }
        }
        if (Number(values.yearlyDiscountPercent) > 100) {
          return reply.status(400).send({ error: 'INVALID_PLAN_CATALOG', message: `${plan} yearly discount must be from 0 to 100 percent.` });
        }
      }
      planCatalog = Object.fromEntries([...subscriptionPlans].map((plan) => [plan, catalog[plan]]));
    }

    const settings = await prisma.platformSubscriptionSettings.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        defaultTrialDays: Number(defaultTrialDays),
        gracePeriodDays: Number(gracePeriodDays),
        planCatalog: planCatalog as object,
        supportEmail: supportEmail as string | null,
        supportPhone: supportPhone as string | null,
        updatedByUserId: request.userPayload!.userId,
      },
      update: {
        defaultTrialDays: Number(defaultTrialDays),
        gracePeriodDays: Number(gracePeriodDays),
        planCatalog: planCatalog as object,
        supportEmail: supportEmail as string | null,
        supportPhone: supportPhone as string | null,
        updatedByUserId: request.userPayload!.userId,
      },
    });
    return reply.send({ settings });
  });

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
        domains: { where: { isPrimary: true }, take: 1 },
      },
    });
    return reply.send({ schools });
  });

  fastify.get('/school-domains/check', async (request, reply) => {
    const { slug } = request.query as { slug?: string };
    const normalized = (slug || '').trim().toLowerCase();
    const validationError = validateSchoolDomainSlug(normalized);
    if (validationError === 'INVALID') {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ADDRESS', message: 'Use 2–63 letters, numbers, or hyphens. Do not start or end with a hyphen.' });
    }
    if (validationError === 'RESERVED') return reply.status(400).send({ error: 'RESERVED_SCHOOL_ADDRESS', message: 'This school address is reserved. Choose another name.' });
    const hostname = normalized;
    const local = await prisma.schoolDomain.findUnique({ where: { hostname }, select: { id: true } });
    if (local) return reply.send({ available: false, hostname, route: schoolRouteForSlug(normalized), message: 'This school route is already assigned.', suggestions: schoolDomainSuggestions(normalized) });

    return reply.send({ available: true, hostname, route: schoolRouteForSlug(normalized), suggestions: [] });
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
      domainSlug?: string;
    };

    if (typeof body.code !== 'string' || typeof body.name !== 'string' || !body.code.trim() || !body.name.trim()) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'School code and school name are required',
      });
    }

    const schoolCode = body.code.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const schoolName = body.name.trim();
    const domainSlug = (body.domainSlug || '').trim().toLowerCase();
    const domainValidationError = validateSchoolDomainSlug(domainSlug);
    if (domainValidationError === 'INVALID') {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ADDRESS', message: 'Enter a valid school address name (letters, numbers, and hyphens only).' });
    }
    if (domainValidationError === 'RESERVED') return reply.status(400).send({ error: 'RESERVED_SCHOOL_ADDRESS', message: 'This school address is reserved. Choose another name.' });
    const hostname = domainSlug;
    const webAppUrl = process.env.WEB_APP_URL?.trim().replace(/\/$/, '');
    if (process.env.NODE_ENV === 'production') {
      let isSecureWebAppUrl = false;
      try { isSecureWebAppUrl = new URL(webAppUrl || '').protocol === 'https:'; } catch { /* fail closed */ }
      if (!isSecureWebAppUrl) {
        request.log.error('WEB_APP_URL must be a valid HTTPS origin for school registration links.');
        return reply.status(503).send({ error: 'SERVICE_CONFIGURATION_ERROR', message: 'School routing is temporarily unavailable.' });
      }
    }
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
    const persistedTrialDefault = await prisma.platformSubscriptionSettings.findUnique({
      where: { id: 1 },
      select: { defaultTrialDays: true },
    });
    const trialDays = body.trialDays === undefined ? persistedTrialDefault?.defaultTrialDays ?? 15 : body.trialDays;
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

    const existingDomain = await prisma.schoolDomain.findUnique({ where: { hostname }, select: { id: true } });
    if (existingDomain) {
      return reply.status(409).send({ error: 'SCHOOL_ADDRESS_IN_USE', message: 'This school address is already assigned. Choose another address.' });
    }

    const existingOwner = await prisma.user.findUnique({ where: { email: ownerEmail }, select: { id: true } });

    // 2. Coordinated Provisioning Transaction
    const passwordHash = await hashPassword(ownerPassword);
    const currentYear = new Date().getFullYear();
    const academicYearName = body.academicYear?.trim() || `${currentYear}-${currentYear + 1}`;
    const trialEndsAt = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000);

    let provisioningResult;
    try {
      provisioningResult = await prisma.$transaction(async (tx) => {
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

      await tx.schoolDomain.create({ data: { schoolId: school.id, hostname, isPrimary: true, status: 'ACTIVE' } });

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
    } catch (error) {
      throw error;
    }

    return reply.status(201).send({
      success: true,
      message: `School "${schoolName}" and Owner Account "${ownerEmail}" successfully provisioned.`,
      ...provisioningResult,
      domain: { hostname, route: schoolRouteForSlug(domainSlug), url: `${webAppUrl || 'http://localhost:3000'}${schoolRouteForSlug(domainSlug)}` },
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
    const { paidThrough, billingPeriod } = (request.body || {}) as { paidThrough?: string; billingPeriod?: 'MONTHLY' | 'YEARLY' };
    if (!schoolIdPattern.test(id)) {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'School ID is invalid.' });
    }
    if (typeof paidThrough !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(paidThrough)) {
      return reply.status(400).send({ error: 'INVALID_PAID_THROUGH', message: 'Choose a valid paid-through date.' });
    }
    if (billingPeriod !== undefined && billingPeriod !== 'MONTHLY' && billingPeriod !== 'YEARLY') {
      return reply.status(400).send({ error: 'INVALID_BILLING_PERIOD', message: 'Choose monthly or yearly billing.' });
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
      const updated = await tx.school.update({ where: { id }, data: {
        subscriptionEndsAt: endDate,
        subscriptionPeriod: billingPeriod ?? previous.subscriptionPeriod ?? 'MONTHLY',
        trialEndsAt: null,
      } });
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
            previousSubscriptionPeriod: previous.subscriptionPeriod,
            subscriptionPeriod: updated.subscriptionPeriod,
          },
        },
      });
      return updated;
    });
    if (!school) return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'School does not exist.' });
    return reply.send({ school });
  });

  fastify.patch('/schools/:id/trial', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { trialEndsAt } = (request.body || {}) as { trialEndsAt?: string };
    if (!schoolIdPattern.test(id)) {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'School ID is invalid.' });
    }
    if (typeof trialEndsAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(trialEndsAt)) {
      return reply.status(400).send({ error: 'INVALID_TRIAL_END', message: 'Choose a valid trial end date.' });
    }
    const endDate = new Date(`${trialEndsAt}T18:29:59.999Z`);
    const now = new Date();
    if (!Number.isFinite(endDate.getTime()) || endDate.toISOString().slice(0, 10) !== trialEndsAt || endDate <= now || endDate.getTime() > now.getTime() + 366 * 24 * 60 * 60 * 1000) {
      return reply.status(400).send({ error: 'INVALID_TRIAL_END', message: 'Trial end date must be in the future and within one year.' });
    }
    const school = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_school_id', ${id}, true)`;
      const previous = await tx.school.findUnique({ where: { id } });
      if (!previous) return null;
      if (previous.subscriptionEndsAt && previous.subscriptionEndsAt > now) {
        return 'ACTIVE_PAID_SUBSCRIPTION' as const;
      }
      const updated = await tx.school.update({ where: { id }, data: { trialEndsAt: endDate, subscriptionEndsAt: null, subscriptionPeriod: null } });
      await tx.auditLog.create({
        data: {
          schoolId: id,
          actorUserId: request.userPayload!.userId,
          action: 'SCHOOL_TRIAL_EXTENDED',
          entityType: 'schools',
          entityId: id,
          details: {
            previousTrialEndsAt: previous.trialEndsAt?.toISOString() ?? null,
            previousSubscriptionEndsAt: previous.subscriptionEndsAt?.toISOString() ?? null,
            trialEndsAt: endDate.toISOString(),
          },
        },
      });
      return updated;
    });
    if (school === 'ACTIVE_PAID_SUBSCRIPTION') {
      return reply.status(409).send({ error: 'ACTIVE_PAID_SUBSCRIPTION', message: 'A paid subscription is active. Change its paid-through date instead of extending a trial.' });
    }
    if (!school) return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'School does not exist.' });
    return reply.send({ school });
  });

  fastify.get('/schools/:id/subscription/history', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!schoolIdPattern.test(id)) {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'School ID is invalid.' });
    }
    const history = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_school_id', ${id}, true)`;
      const school = await tx.school.findUnique({ where: { id }, select: { id: true } });
      if (!school) return null;
      return tx.auditLog.findMany({
        where: { schoolId: id, action: { in: [
          'SCHOOL_SUBSCRIPTION_PAID_THROUGH_UPDATED',
          'SCHOOL_TRIAL_EXTENDED',
          'SCHOOL_PLAN_UPDATED',
        ] } },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { id: true, action: true, details: true, createdAt: true, actor: { select: { email: true } } },
      });
    });
    if (!history) return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'School does not exist.' });
    return reply.send({ history });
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

  // GET /v1/admin/schools/:id/email-config (never returns smtpPass)
  fastify.get('/schools/:id/email-config', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!schoolIdPattern.test(id)) {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'School ID is invalid.' });
    }
    const school = await prisma.school.findUnique({ where: { id }, select: { id: true, name: true, email: true } });
    if (!school) return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'School does not exist.' });

    const config = await prisma.schoolEmailConfig.findUnique({ where: { schoolId: id } });
    return reply.send({
      encryptionReady: isEmailConfigEncryptionReady(),
      config: config
        ? {
            enabled: config.enabled,
            smtpHost: config.smtpHost,
            smtpPort: config.smtpPort,
            smtpUser: config.smtpUser,
            hasPassword: Boolean(config.smtpPassEncrypted),
            fromName: config.fromName,
            fromEmail: config.fromEmail,
            replyToEmail: config.replyToEmail,
            notifyPasswordReset: config.notifyPasswordReset,
            notifyFeeReceipt: config.notifyFeeReceipt,
            notifyAbsentAlert: config.notifyAbsentAlert,
            lastTestedAt: config.lastTestedAt,
            lastTestStatus: config.lastTestStatus,
          }
        : null,
      school: { id: school.id, name: school.name, email: school.email },
    });
  });

  // PUT /v1/admin/schools/:id/email-config
  fastify.put('/schools/:id/email-config', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!schoolIdPattern.test(id)) {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'School ID is invalid.' });
    }
    if (!isEmailConfigEncryptionReady()) {
      return reply.status(503).send({
        error: 'ENCRYPTION_KEY_MISSING',
        message: 'EMAIL_CONFIG_ENCRYPTION_KEY is not configured on the server.',
      });
    }

    const school = await prisma.school.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!school) return reply.status(404).send({ error: 'SCHOOL_NOT_FOUND', message: 'School does not exist.' });

    const body = (request.body || {}) as {
      enabled?: boolean;
      smtpHost?: string;
      smtpPort?: number;
      smtpUser?: string;
      smtpPass?: string;
      fromName?: string;
      fromEmail?: string;
      replyToEmail?: string | null;
      notifyPasswordReset?: boolean;
      notifyFeeReceipt?: boolean;
      notifyAbsentAlert?: boolean;
    };

    const smtpHost = body.smtpHost?.trim();
    const smtpUser = body.smtpUser?.trim();
    const fromEmail = body.fromEmail?.trim();
    const fromName = (body.fromName?.trim() || school.name).slice(0, 120);
    const smtpPort = Number(body.smtpPort ?? 587);

    if (!smtpHost || !smtpUser || !fromEmail) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'SMTP host, username, and From email are required.',
      });
    }
    if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'SMTP port must be between 1 and 65535.',
      });
    }

    const existing = await prisma.schoolEmailConfig.findUnique({ where: { schoolId: id } });
    const rawPass = body.smtpPass?.trim();
    if (!existing && !rawPass) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'SMTP password / App Password is required for initial setup.',
      });
    }

    const smtpPassEncrypted = rawPass ? encryptSecret(rawPass) : existing!.smtpPassEncrypted;
    const saved = await prisma.schoolEmailConfig.upsert({
      where: { schoolId: id },
      create: {
        schoolId: id,
        enabled: Boolean(body.enabled),
        smtpHost,
        smtpPort,
        smtpUser,
        smtpPassEncrypted,
        fromName,
        fromEmail,
        replyToEmail: body.replyToEmail?.trim() || null,
        notifyPasswordReset: body.notifyPasswordReset ?? true,
        notifyFeeReceipt: body.notifyFeeReceipt ?? true,
        notifyAbsentAlert: body.notifyAbsentAlert ?? false,
      },
      update: {
        enabled: Boolean(body.enabled),
        smtpHost,
        smtpPort,
        smtpUser,
        smtpPassEncrypted,
        fromName,
        fromEmail,
        replyToEmail: body.replyToEmail?.trim() || null,
        notifyPasswordReset: body.notifyPasswordReset ?? true,
        notifyFeeReceipt: body.notifyFeeReceipt ?? true,
        notifyAbsentAlert: body.notifyAbsentAlert ?? false,
      },
    });

    return reply.send({
      config: {
        enabled: saved.enabled,
        smtpHost: saved.smtpHost,
        smtpPort: saved.smtpPort,
        smtpUser: saved.smtpUser,
        hasPassword: true,
        fromName: saved.fromName,
        fromEmail: saved.fromEmail,
        replyToEmail: saved.replyToEmail,
        notifyPasswordReset: saved.notifyPasswordReset,
        notifyFeeReceipt: saved.notifyFeeReceipt,
        notifyAbsentAlert: saved.notifyAbsentAlert,
        lastTestedAt: saved.lastTestedAt,
        lastTestStatus: saved.lastTestStatus,
      },
    });
  });

  // POST /v1/admin/schools/:id/email-config/test
  fastify.post('/schools/:id/email-config/test', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { to } = (request.body || {}) as { to?: string };
    if (!schoolIdPattern.test(id)) {
      return reply.status(400).send({ error: 'INVALID_SCHOOL_ID', message: 'School ID is invalid.' });
    }
    const targetEmail = to?.trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'Enter a valid test recipient email.' });
    }

    const result = await sendMailForSchool(id, {
      to: targetEmail,
      subject: 'WavesEdu — Test Email Configuration',
      text: 'This is a test email confirming your school SMTP configuration is working in WavesEdu.',
      event: 'general',
    });

    await prisma.schoolEmailConfig.updateMany({
      where: { schoolId: id },
      data: {
        lastTestedAt: new Date(),
        lastTestStatus: result.sent ? 'SUCCESS' : `FAILED: ${result.reason || 'Unknown error'}`.slice(0, 200),
      },
    });

    if (!result.sent) {
      return reply.status(502).send({
        error: 'EMAIL_TEST_FAILED',
        message: result.reason || 'Failed to send test email.',
      });
    }

    return reply.send({ sent: true, source: result.source });
  });
}
