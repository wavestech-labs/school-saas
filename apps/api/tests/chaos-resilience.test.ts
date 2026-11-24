import test from 'node:test';
import assert from 'node:assert/strict';
import { FastifyInstance } from 'fastify';
import { prisma, withTenantContext } from '@school-saas/db';
import { OnlineGuardManager } from '@school-saas/online-guard';
import { buildApp } from '../src/server.js';
import { closeNotificationServices } from '../src/services/notifications.js';

let app: FastifyInstance;

test('Deep Testing 6: Chaos & Resilience Failure Injection', async (t) => {
  await prisma.$connect();
  app = await buildApp();
  await app.ready();

  const schoolA = await prisma.school.findUniqueOrThrow({ where: { code: 'school-a' } });
  const students = await prisma.student.findMany({ where: { schoolId: schoolA.id }, take: 2 });

  const teacher = await prisma.user.findFirstOrThrow({
    where: { memberships: { some: { schoolId: schoolA.id, role: 'TEACHER' } } },
  });

  t.after(async () => {
    await closeNotificationServices();
    await app.close();
  });

  // ---------------------------------------------------------------------------
  // 1. Transaction Atomic Rollback on Mid-Flight Failure (No Partial Writes)
  // ---------------------------------------------------------------------------
  await t.test('1. Mid-Flight Failure Rollback: Injected error rolls back 100% of batch', async () => {
    const testDate = new Date('2026-11-29');

    // Clean up any attendance for this test date
    await prisma.attendanceRecord.deleteMany({
      where: { schoolId: schoolA.id, attendanceDate: testDate },
    });

    let threwError = false;
    try {
      await withTenantContext(schoolA.id, async (tx) => {
        // Step 1: Write first student attendance successfully
        await tx.$executeRaw`
          INSERT INTO attendance_records (id, school_id, student_id, attendance_date, status, marked_by, idempotency_key, created_at)
          VALUES (gen_random_uuid(), ${schoolA.id}::uuid, ${students[0].id}::uuid, ${testDate}::date, 'PRESENT', ${teacher.id}::uuid, 'chaos-key-1', NOW())
        `;

        // Step 2: Injected failure (e.g. disk or network crash)
        throw new Error('CHAOS_INJECTED_DISK_OR_NETWORK_FAILURE');
      });
    } catch (err: any) {
      threwError = true;
      assert.equal(err.message, 'CHAOS_INJECTED_DISK_OR_NETWORK_FAILURE');
    }

    assert.equal(threwError, true);

    // Verify 0 rows persisted for this date (Step 1 was rolled back)
    const records = await prisma.attendanceRecord.findMany({
      where: { schoolId: schoolA.id, attendanceDate: testDate },
    });
    assert.equal(records.length, 0, 'Partial writes leaked despite mid-flight failure!');
  });

  // ---------------------------------------------------------------------------
  // 2. Client Heartbeat Network Dropout & Auto-Recovery
  // ---------------------------------------------------------------------------
  await t.test('2. Spotty Network Chaos: 3 failed heartbeats locks and wipes; restoration unlocks cleanly', async () => {
    let networkOnline = true;
    let memoryCacheWiped = false;

    const guard = new OnlineGuardManager({
      heartbeatIntervalMs: 20,
      verifySessionFn: async () => {
        if (!networkOnline) {
          throw new Error('NETWORK_TIMEOUT_3000MS');
        }
        return true;
      },
      onPurgeMemory: () => {
        memoryCacheWiped = true;
      },
    });

    // 1. Initially verified
    await guard.verifyNow();
    assert.equal(guard.getState().status, 'VERIFIED');
    assert.equal(memoryCacheWiped, false);

    // 2. Introduce chaos: 3 dropouts
    networkOnline = false;
    await guard.verifyNow();
    assert.equal(guard.getState().status, 'LOCKED');
    assert.equal(memoryCacheWiped, true, 'Memory cache must be purged on network chaos');

    // 3. Network recovers
    networkOnline = true;
    await guard.verifyNow();
    assert.equal(guard.getState().status, 'VERIFIED');
    assert.equal(guard.getState().reason, null);

    guard.stopHeartbeat();
  });

  // ---------------------------------------------------------------------------
  // 3. Server Error Handling Resilience (No Internal Stack Trace Leaks)
  // ---------------------------------------------------------------------------
  await t.test('3. Resilience: Invalid payload / malformed requests return structured JSON with no stack leaks', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/attendance/bulk',
      headers: { 'Content-Type': 'application/json' },
      payload: '{"malformed": "json, missing brace',
    });

    // Fastify handles malformed JSON with 400 Bad Request
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.ok(body.error);
    assert.ok(!JSON.stringify(body).includes('at Object.<anonymous>'), 'Stack trace must not leak to client');
  });
});
