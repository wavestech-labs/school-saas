import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { prisma } from '@school-saas/db';
import { buildApp } from '../src/server.js';
import { closeNotificationServices } from '../src/services/notifications.js';

let app: FastifyInstance;

test('Deep Security Penetration 1: API 4-Layer Authorization & IDOR Penetration Tests', async (t) => {
  await prisma.$connect();
  app = await buildApp();
  await app.ready();

  const schoolA = await prisma.school.findUniqueOrThrow({ where: { code: 'school-a' } });
  const schoolB = await prisma.school.findUniqueOrThrow({ where: { code: 'school-b' } });

  const teacherA = await prisma.user.findUniqueOrThrow({ where: { email: 'teacher@school-a.com' } });
  const parentA = await prisma.user.findUniqueOrThrow({ where: { email: 'parent@school-a.com' } });
  const parentB = await prisma.user.findUniqueOrThrow({ where: { email: 'parent@school-b.com' } });

  const studentA = await prisma.student.findFirstOrThrow({ where: { schoolId: schoolA.id, admissionNo: 'A001' } });
  const studentB = await prisma.student.findFirstOrThrow({ where: { schoolId: schoolB.id, admissionNo: 'B001' } });

  // Acquire legitimate tokens
  const teacherLogin = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'teacher@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });
  const validTeacherToken = teacherLogin.json().accessToken;

  const parentALogin = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'parent@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });
  const validParentAToken = parentALogin.json().accessToken;

  t.after(async () => {
    await closeNotificationServices();
    await app.close();
  });

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 1: JWT Signature Tampering & Alg None Attack
  // ---------------------------------------------------------------------------
  await t.test('1. JWT Forgery: Forged signature, wrong secret, or alg none rejected with 401', async () => {
    // 1.1 Alg none token
    const algNoneToken = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') +
      '.' +
      Buffer.from(JSON.stringify({ userId: teacherA.id, schoolId: schoolA.id, role: 'SCHOOL_ADMIN' })).toString('base64url') +
      '.';

    const algNoneRes = await app.inject({
      method: 'GET',
      url: '/v1/session/verify',
      headers: { authorization: `Bearer ${algNoneToken}`, 'x-school-id': schoolA.id },
    });
    assert.equal(algNoneRes.statusCode, 401, 'Alg none token was not rejected');

    // 1.2 Forged signature with bogus secret
    const forgedHeader = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const forgedPayload = Buffer.from(
      JSON.stringify({ userId: teacherA.id, schoolId: schoolA.id, role: 'SAAS_ADMIN', tokenVersion: 0 })
    ).toString('base64url');
    const forgedSig = crypto
      .createHmac('sha256', 'attacker_compromised_secret_key_123456789')
      .update(`${forgedHeader}.${forgedPayload}`)
      .digest('base64url');
    const forgedToken = `${forgedHeader}.${forgedPayload}.${forgedSig}`;

    const forgedRes = await app.inject({
      method: 'GET',
      url: '/v1/session/verify',
      headers: { authorization: `Bearer ${forgedToken}`, 'x-school-id': schoolA.id },
    });
    assert.equal(forgedRes.statusCode, 401, 'Forged token was not rejected');

    // 1.3 Missing Bearer prefix
    const rawRes = await app.inject({
      method: 'GET',
      url: '/v1/session/verify',
      headers: { authorization: validTeacherToken, 'x-school-id': schoolA.id },
    });
    assert.equal(rawRes.statusCode, 401, 'Missing Bearer prefix was not rejected');
  });

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 2: Tenant Header Spoofing & Cross-School IDOR
  // ---------------------------------------------------------------------------
  await t.test('2. Tenant Header Spoofing: School A Teacher supplying School B header receives 403', async () => {
    // Teacher belongs to School A, but passes x-school-id of School B
    const spoofRes = await app.inject({
      method: 'POST',
      url: '/v1/attendance/bulk',
      headers: {
        authorization: `Bearer ${validTeacherToken}`,
        'x-school-id': schoolB.id,
      },
      payload: {
        date: '2026-11-24',
        records: [{ studentId: studentB.id, status: 'PRESENT' }],
        idempotencyKey: `spoof-attack-${Date.now()}`,
      },
    });

    assert.equal(spoofRes.statusCode, 403);
    assert.equal(spoofRes.json().error, 'MEMBERSHIP_INACTIVE');
  });

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 3: Horizontal IDOR across Parents
  // ---------------------------------------------------------------------------
  await t.test('3. Horizontal IDOR: Parent A cannot access Parent B child fees or report card', async () => {
    // 3.1 Parent A attempts to query Student B fees
    const feesRes = await app.inject({
      method: 'GET',
      url: `/v1/parent/children/${studentB.id}/fees`,
      headers: {
        authorization: `Bearer ${validParentAToken}`,
        'x-school-id': schoolA.id,
      },
    });
    assert.equal(feesRes.statusCode, 403);
    assert.equal(feesRes.json().error, 'UNAUTHORIZED_STUDENT_ACCESS');

    // 3.2 Parent A attempts to query Student B report card
    const cardRes = await app.inject({
      method: 'GET',
      url: `/v1/academics/students/${studentB.id}/report-card`,
      headers: {
        authorization: `Bearer ${validParentAToken}`,
        'x-school-id': schoolA.id,
      },
    });
    assert.equal(cardRes.statusCode, 403);
    assert.equal(cardRes.json().error, 'FORBIDDEN');
  });

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 4: Vertical Privilege Escalation
  // ---------------------------------------------------------------------------
  await t.test('4. Vertical Privilege Escalation: Lower roles blocked from administrative operations', async () => {
    // 4.1 Parent attempts to submit bulk marks (requires Teacher or School Admin)
    const parentMarksRes = await app.inject({
      method: 'POST',
      url: '/v1/academics/marks/bulk',
      headers: {
        authorization: `Bearer ${validParentAToken}`,
        'x-school-id': schoolA.id,
      },
      payload: {
        assessmentId: '00000000-0000-0000-0000-000000000000',
        entries: [{ studentId: studentA.id, marksObtained: 99 }],
      },
    });
    assert.equal(parentMarksRes.statusCode, 403);
    assert.equal(parentMarksRes.json().error, 'FORBIDDEN_ROLE');

    // 4.2 Teacher attempts to issue Transfer Certificate (requires School Admin)
    const teacherTcRes = await app.inject({
      method: 'POST',
      url: `/v1/academics/students/${studentA.id}/transfer-certificate`,
      headers: {
        authorization: `Bearer ${validTeacherToken}`,
        'x-school-id': schoolA.id,
      },
      payload: {
        leavingReason: 'Illicit withdrawal attempt',
        lastClassPassed: '10-A',
      },
    });
    assert.equal(teacherTcRes.statusCode, 403);
    assert.equal(teacherTcRes.json().error, 'FORBIDDEN_ROLE');

    // 4.3 Teacher attempts to call SaaS Control Plane
    const teacherAdminRes = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/schools/${schoolA.id}/status`,
      headers: {
        authorization: `Bearer ${validTeacherToken}`,
      },
      payload: { status: 'SUSPENDED' },
    });
    assert.equal(teacherAdminRes.statusCode, 403);
    assert.equal(teacherAdminRes.json().error, 'FORBIDDEN');
  });

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 5: Live Kill-Switch Verification
  // ---------------------------------------------------------------------------
  await t.test('5. Kill-Switch Defense: Token revoked immediately when user is deactivated', async () => {
    // Temporarily deactivate Teacher A
    await prisma.user.update({
      where: { id: teacherA.id },
      data: { isActive: false },
    });

    const deadRes = await app.inject({
      method: 'GET',
      url: '/v1/session/verify',
      headers: {
        authorization: `Bearer ${validTeacherToken}`,
        'x-school-id': schoolA.id,
      },
    });

    assert.equal(deadRes.statusCode, 401);
    assert.equal(deadRes.json().error, 'ACCOUNT_DEACTIVATED');

    // Restore Teacher A
    await prisma.user.update({
      where: { id: teacherA.id },
      data: { isActive: true },
    });
  });
});
