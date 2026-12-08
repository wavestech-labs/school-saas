import test from 'node:test';
import assert from 'node:assert/strict';
import { FastifyInstance } from 'fastify';
import { prisma } from '@school-saas/db';
import { buildApp } from '../src/application.js';

let app: FastifyInstance;
let schoolA: { id: string; code: string; name: string };
let schoolB: { id: string; code: string; name: string };

test('Phase 2 — Core API & SaaS Control Plane Security Acceptance Tests', async (t) => {
  app = await buildApp();
  await app.ready();

  const fetchedSchoolA = await prisma.school.findUnique({ where: { code: 'school-a' } });
  const fetchedSchoolB = await prisma.school.findUnique({ where: { code: 'school-b' } });

  assert.ok(fetchedSchoolA, 'School A must exist in database');
  assert.ok(fetchedSchoolB, 'School B must exist in database');

  schoolA = fetchedSchoolA;
  schoolB = fetchedSchoolB;

  let saasAdminToken: string;
  let teacherSchoolAToken: string;
  let parentSchoolAToken: string;
  let parentSchoolBToken: string;

  await t.test('1. Authentication: Login and acquire JWT tokens for seeded users', async () => {
    // 1.1 SaaS Admin login
    const adminRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: 'admin@saas.local', password: 'Password@123' },
    });
    assert.equal(adminRes.statusCode, 200);
    const adminBody = adminRes.json();
    assert.ok(adminBody.accessToken);
    assert.equal(adminBody.user.isSaasAdmin, true);
    saasAdminToken = adminBody.accessToken;

    // 1.2 Teacher School A login
    const teacherRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: 'teacher@school-a.com', password: 'Password@123', schoolId: schoolA.id },
    });
    assert.equal(teacherRes.statusCode, 200);
    teacherSchoolAToken = teacherRes.json().accessToken;

    // 1.3 Parent School A login
    const parentARes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: 'parent@school-a.com', password: 'Password@123', schoolId: schoolA.id },
    });
    assert.equal(parentARes.statusCode, 200);
    parentSchoolAToken = parentARes.json().accessToken;

    // 1.4 Parent School B login
    const parentBRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: 'parent@school-b.com', password: 'Password@123', schoolId: schoolB.id },
    });
    assert.equal(parentBRes.statusCode, 200);
    parentSchoolBToken = parentBRes.json().accessToken;
  });

  await t.test('2. Heartbeat: Session verification returns valid user & school state', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/session/verify',
      headers: {
        authorization: `Bearer ${teacherSchoolAToken}`,
        'x-school-id': schoolA.id,
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.valid, true);
    assert.equal(body.email, 'teacher@school-a.com');
    assert.equal(body.school.id, schoolA.id);
    assert.equal(body.school.role, 'TEACHER');
  });

  await t.test('3. Token Revocation Kill-Switch: 401 on incremented token_version', async () => {
    // Acquire a temporary token
    const loginRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: 'teacher@school-a.com', password: 'Password@123' },
    });
    const tempToken = loginRes.json().accessToken;

    // Verify token works
    const check1 = await app.inject({
      method: 'GET',
      url: '/v1/session/verify',
      headers: { authorization: `Bearer ${tempToken}` },
    });
    assert.equal(check1.statusCode, 200);

    // Logout revoking all active sessions (increments token_version)
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: { authorization: `Bearer ${tempToken}` },
    });
    assert.equal(logoutRes.statusCode, 200);

    // Re-attempt using the old token must return 401 TOKEN_REVOKED
    const check2 = await app.inject({
      method: 'GET',
      url: '/v1/session/verify',
      headers: { authorization: `Bearer ${tempToken}` },
    });
    assert.equal(check2.statusCode, 401);
    assert.equal(check2.json().error, 'TOKEN_REVOKED');

    // Refresh teacherSchoolAToken for remaining tests
    const relogin = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: 'teacher@school-a.com', password: 'Password@123', schoolId: schoolA.id },
    });
    teacherSchoolAToken = relogin.json().accessToken;
  });

  await t.test('4. School Subscription Gate: 403 SCHOOL_SUSPENDED on suspended school', async () => {
    // Suspend School A via SaaS Admin route
    const suspendRes = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/schools/${schoolA.id}/status`,
      headers: { authorization: `Bearer ${saasAdminToken}` },
      payload: { status: 'SUSPENDED' },
    });
    assert.equal(suspendRes.statusCode, 200);
    assert.equal(suspendRes.json().school.status, 'SUSPENDED');

    // Teacher attempting session check or attendance should be rejected with 403
    const sessionRes = await app.inject({
      method: 'GET',
      url: '/v1/session/verify',
      headers: {
        authorization: `Bearer ${teacherSchoolAToken}`,
        'x-school-id': schoolA.id,
      },
    });
    assert.equal(sessionRes.statusCode, 403);
    assert.equal(sessionRes.json().error, 'SCHOOL_SUSPENDED');

    // Reactivate School A
    const reactivateRes = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/schools/${schoolA.id}/status`,
      headers: { authorization: `Bearer ${saasAdminToken}` },
      payload: { status: 'ACTIVE' },
    });
    assert.equal(reactivateRes.statusCode, 200);
    assert.equal(reactivateRes.json().school.status, 'ACTIVE');
  });

  await t.test('5. Trial expiry blocks school access and Main Admin paid-through date restores it', async () => {
    const previous = await prisma.school.findUniqueOrThrow({ where: { id: schoolA.id } });
    const previousSettings = await prisma.platformSubscriptionSettings.findUnique({ where: { id: 1 } });
    await prisma.school.update({
      where: { id: schoolA.id },
      data: { trialEndsAt: new Date(Date.now() - 60_000), subscriptionEndsAt: null },
    });

    try {
      const forbiddenSettings = await app.inject({
        method: 'GET',
        url: '/v1/admin/billing/settings',
        headers: { authorization: `Bearer ${teacherSchoolAToken}`, 'x-school-id': schoolA.id },
      });
      assert.equal(forbiddenSettings.statusCode, 403);

      const invalidSettings = await app.inject({
        method: 'PATCH',
        url: '/v1/admin/billing/settings',
        headers: { authorization: `Bearer ${saasAdminToken}` },
        payload: { defaultTrialDays: 366 },
      });
      assert.equal(invalidSettings.statusCode, 400);

      const graceRes = await app.inject({
        method: 'PATCH',
        url: '/v1/admin/billing/settings',
        headers: { authorization: `Bearer ${saasAdminToken}` },
        payload: {
          defaultTrialDays: 15,
          gracePeriodDays: 2,
          planCatalog: {
            STANDARD: { monthlyPerStudentPaise: null, yearlyDiscountPercent: 0, setupFeePaise: null },
            PREMIUM: { monthlyPerStudentPaise: 2500, yearlyDiscountPercent: 10, setupFeePaise: 0 },
            ENTERPRISE: { monthlyPerStudentPaise: null, yearlyDiscountPercent: 0, setupFeePaise: null },
          },
          supportEmail: 'support@example.com',
          supportPhone: '+91 98765 43210',
        },
      });
      assert.equal(graceRes.statusCode, 200);
      assert.equal(graceRes.json().settings.gracePeriodDays, 2);

      const withinGrace = await app.inject({
        method: 'GET',
        url: '/v1/session/verify',
        headers: { authorization: `Bearer ${teacherSchoolAToken}`, 'x-school-id': schoolA.id },
      });
      assert.equal(withinGrace.statusCode, 200);

      await prisma.school.update({ where: { id: schoolA.id }, data: { trialEndsAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) } });
      const expired = await app.inject({
        method: 'GET',
        url: '/v1/session/verify',
        headers: { authorization: `Bearer ${teacherSchoolAToken}`, 'x-school-id': schoolA.id },
      });
      assert.equal(expired.statusCode, 403);
      assert.equal(expired.json().error, 'TRIAL_EXPIRED');

      const extendedTrial = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const trialUpdate = await app.inject({
        method: 'PATCH',
        url: `/v1/admin/schools/${schoolA.id}/trial`,
        headers: { authorization: `Bearer ${saasAdminToken}` },
        payload: { trialEndsAt: extendedTrial },
      });
      assert.equal(trialUpdate.statusCode, 200);
      assert.ok(trialUpdate.json().school.trialEndsAt);

      const paidThrough = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const update = await app.inject({
        method: 'PATCH',
        url: `/v1/admin/schools/${schoolA.id}/subscription`,
        headers: { authorization: `Bearer ${saasAdminToken}` },
        payload: { paidThrough, billingPeriod: 'YEARLY' },
      });
      assert.equal(update.statusCode, 200);
      assert.equal(update.json().school.trialEndsAt, null);
      assert.ok(update.json().school.subscriptionEndsAt);
      assert.equal(update.json().school.subscriptionPeriod, 'YEARLY');

      const restored = await app.inject({
        method: 'GET',
        url: '/v1/session/verify',
        headers: { authorization: `Bearer ${teacherSchoolAToken}`, 'x-school-id': schoolA.id },
      });
      assert.equal(restored.statusCode, 200);

      const historyRes = await app.inject({
        method: 'GET',
        url: `/v1/admin/schools/${schoolA.id}/subscription/history`,
        headers: { authorization: `Bearer ${saasAdminToken}` },
      });
      assert.equal(historyRes.statusCode, 200);
      assert.ok(historyRes.json().history.some((item: { action: string }) => item.action === 'SCHOOL_TRIAL_EXTENDED'));
      assert.ok(historyRes.json().history.some((item: { action: string }) => item.action === 'SCHOOL_SUBSCRIPTION_PAID_THROUGH_UPDATED'));
    } finally {
      await prisma.school.update({
        where: { id: schoolA.id },
        data: { trialEndsAt: previous.trialEndsAt, subscriptionEndsAt: previous.subscriptionEndsAt },
      });
      if (previousSettings) {
        await prisma.platformSubscriptionSettings.update({ where: { id: 1 }, data: previousSettings });
      } else {
        await prisma.platformSubscriptionSettings.deleteMany({ where: { id: 1 } });
      }
    }
  });

  await t.test('6. Bulk Attendance: Idempotent bulk submission in tenant context', async () => {
    const students = await prisma.student.findMany({
      where: { schoolId: schoolA.id },
      take: 2,
    });
    assert.equal(students.length, 2);

    const idempotencyKey = `bulk-test-${Date.now()}`;
    const payload = {
      date: '2026-11-24',
      records: [
        { studentId: students[0].id, status: 'PRESENT' },
        { studentId: students[1].id, status: 'ABSENT' },
      ],
      idempotencyKey,
    };

    // First submission
    const res1 = await app.inject({
      method: 'POST',
      url: '/v1/attendance/bulk',
      headers: {
        authorization: `Bearer ${teacherSchoolAToken}`,
        'x-school-id': schoolA.id,
      },
      payload,
    });
    assert.equal(res1.statusCode, 200);
    assert.equal(res1.json().success, true);
    assert.equal(res1.json().count, 2);

    // Duplicate submission with identical idempotencyKey succeeds idempotently
    const res2 = await app.inject({
      method: 'POST',
      url: '/v1/attendance/bulk',
      headers: {
        authorization: `Bearer ${teacherSchoolAToken}`,
        'x-school-id': schoolA.id,
      },
      payload,
    });
    assert.equal(res2.statusCode, 200);
  });

  await t.test('6. Parent-Child Relational Guard: 403 when Parent A requests Parent B student ID', async () => {
    // 6.1 Parent A retrieves their linked children
    const myChildrenRes = await app.inject({
      method: 'GET',
      url: '/v1/parent/children',
      headers: {
        authorization: `Bearer ${parentSchoolAToken}`,
        'x-school-id': schoolA.id,
      },
    });
    assert.equal(myChildrenRes.statusCode, 200);
    const childA = myChildrenRes.json().children[0];
    assert.ok(childA, 'Parent A should have at least one linked child');

    // 6.2 Parent A views own child fees -> 200 OK
    const feesRes = await app.inject({
      method: 'GET',
      url: `/v1/parent/children/${childA.id}/fees`,
      headers: {
        authorization: `Bearer ${parentSchoolAToken}`,
        'x-school-id': schoolA.id,
      },
    });
    assert.equal(feesRes.statusCode, 200);
    const invoices = feesRes.json().invoices;
    assert.ok(Array.isArray(invoices));
    if (invoices.length > 0) {
      assert.ok(invoices[0].totalPaise);
      assert.ok(invoices[0].totalRupees);
    }

    // 6.3 Find School B student linked to Parent B
    const childB = await prisma.student.findFirst({
      where: { schoolId: schoolB.id },
    });
    assert.ok(childB, 'Child B must exist in School B');

    // 6.4 Parent A attempts to query child B fees in School A context -> 403 UNAUTHORIZED_STUDENT_ACCESS
    const attackRes1 = await app.inject({
      method: 'GET',
      url: `/v1/parent/children/${childB.id}/fees`,
      headers: {
        authorization: `Bearer ${parentSchoolAToken}`,
        'x-school-id': schoolA.id,
      },
    });
    assert.equal(attackRes1.statusCode, 403);
    assert.equal(attackRes1.json().error, 'UNAUTHORIZED_STUDENT_ACCESS');

    // 6.5 Parent A attempts to query child B fees pretending to be in School B -> 403 FORBIDDEN (no membership in School B)
    const attackRes2 = await app.inject({
      method: 'GET',
      url: `/v1/parent/children/${childB.id}/fees`,
      headers: {
        authorization: `Bearer ${parentSchoolAToken}`,
        'x-school-id': schoolB.id,
      },
    });
    assert.equal(attackRes2.statusCode, 403);
    assert.equal(attackRes2.json().error, 'MEMBERSHIP_INACTIVE');
  });

  t.after(async () => {
    await app.close();
  });
});
