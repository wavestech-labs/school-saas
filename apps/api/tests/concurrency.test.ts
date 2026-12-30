import test from 'node:test';
import assert from 'node:assert/strict';
import { FastifyInstance } from 'fastify';
import { prisma, withTenantContext } from '@school-saas/db';
import { buildApp } from '../src/application.js';

let app: FastifyInstance;

test('Deep Testing 3: Concurrency & Race-Condition Verification', async (t) => {
  await prisma.$connect();
  app = await buildApp();
  await app.ready();

  const schoolA = await prisma.school.findUniqueOrThrow({ where: { code: 'school-a' } });

  const teacherLogin = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'teacher@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });
  const teacherToken = teacherLogin.json().accessToken;

  const adminLogin = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'admin@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });
  const adminToken = adminLogin.json().accessToken;

  const students = await prisma.student.findMany({
    // Earlier academic workflows deliberately issue a transfer certificate
    // for A001. Cashier scenarios must use active students, independent of
    // test-file execution order, so they exercise payment integrity rather
    // than the separate inactive-student guard.
    where: { schoolId: schoolA.id, status: 'ACTIVE' },
    orderBy: { admissionNo: 'asc' },
    take: 3,
  });

  t.after(async () => {
    await app.close();
  });

  // ---------------------------------------------------------------------------
  // 1. Concurrent In-Flight Attendance with Same Idempotency Key (Deduplication)
  // ---------------------------------------------------------------------------
  await t.test('1. Parallel Attendance Submissions: Identical idempotencyKey resolves safely with 0 duplicates', async () => {
    const sharedKey = `race-idemp-${Date.now()}`;
    const testDate = '2026-11-25';
    await prisma.attendanceRecord.deleteMany({
      where: {
        schoolId: schoolA.id,
        studentId: { in: [students[0].id, students[1].id] },
        attendanceDate: new Date(testDate),
      },
    });

    const payload = {
      date: testDate,
      records: [
        { studentId: students[0].id, status: 'PRESENT' },
        { studentId: students[1].id, status: 'PRESENT' },
      ],
      idempotencyKey: sharedKey,
    };

    // Fire 5 identical requests concurrently in parallel
    const requests = Array.from({ length: 5 }, () =>
      app.inject({
        method: 'POST',
        url: '/v1/attendance/bulk',
        headers: { authorization: `Bearer ${teacherToken}`, 'x-school-id': schoolA.id },
        payload,
      })
    );

    const responses = await Promise.all(requests);

    // All must succeed (200 OK) without 500 error or crash
    for (const res of responses) {
      assert.equal(res.statusCode, 200, `Concurrent request failed: ${res.body}`);
      assert.equal(res.json().success, true);
    }

    // Verify exactly 2 rows exist in DB for this date (no duplicate student entries)
    const count = await prisma.attendanceRecord.count({
      where: {
        schoolId: schoolA.id,
        studentId: { in: [students[0].id, students[1].id] },
        attendanceDate: new Date(testDate),
      },
    });

    assert.equal(count, 2, 'Must have exactly 2 records, duplicate rows were created!');

    // Reusing the idempotency key with a changed value must not overwrite the
    // already accepted attendance row.
    const changedRetry = await app.inject({
      method: 'POST',
      url: '/v1/attendance/bulk',
      headers: { authorization: `Bearer ${teacherToken}`, 'x-school-id': schoolA.id },
      payload: {
        ...payload,
        records: [
          { studentId: students[0].id, status: 'ABSENT' },
          { studentId: students[1].id, status: 'PRESENT' },
        ],
      },
    });
    assert.equal(changedRetry.statusCode, 409);
    assert.equal(changedRetry.json().error, 'ATTENDANCE_CONFLICT');
    const unchanged = await prisma.attendanceRecord.findUniqueOrThrow({
      where: { schoolId_studentId_attendanceDate: {
        schoolId: schoolA.id,
        studentId: students[0].id,
        attendanceDate: new Date(testDate),
      } },
    });
    assert.equal(unchanged.status, 'PRESENT', 'Changed retry must not overwrite the accepted attendance.');
  });

  // ---------------------------------------------------------------------------
  // 2. High-Contention Concurrent Roll-Call Updates (First accepted write wins)
  // ---------------------------------------------------------------------------
  await t.test('2. Concurrent conflicting attendance updates are rejected without overwriting', async () => {
    const testDate = '2026-11-26';
    const targetStudentId = students[0].id;
    await prisma.attendanceRecord.deleteMany({
      where: {
        schoolId: schoolA.id,
        studentId: targetStudentId,
        attendanceDate: new Date(testDate),
      },
    });

    // Fire 10 simultaneous conflicting status updates (alternating PRESENT and ABSENT)
    const requests = Array.from({ length: 10 }, (_, i) =>
      app.inject({
        method: 'POST',
        url: '/v1/attendance/bulk',
        headers: { authorization: `Bearer ${teacherToken}`, 'x-school-id': schoolA.id },
        payload: {
          date: testDate,
          records: [{ studentId: targetStudentId, status: i % 2 === 0 ? 'PRESENT' : 'ABSENT' }],
          idempotencyKey: `contention-${Date.now()}-${i}`,
        },
      })
    );

    const responses = await Promise.all(requests);

    // Exactly one request creates the row; conflicting submissions receive a
    // useful 409 rather than silently overwriting the accepted attendance.
    assert.equal(responses.filter((res) => res.statusCode === 200).length, 1);
    assert.equal(responses.filter((res) => res.statusCode === 409).length, 9);
    for (const res of responses.filter((response) => response.statusCode === 409)) {
      assert.equal(res.json().error, 'ATTENDANCE_CONFLICT');
    }

    // Must still have exactly 1 record for this student/date
    const record = await prisma.attendanceRecord.findMany({
      where: {
        schoolId: schoolA.id,
        studentId: targetStudentId,
        attendanceDate: new Date(testDate),
      },
    });

    assert.equal(record.length, 1, 'Only 1 attendance record must exist per student per day');
    assert.ok(['PRESENT', 'ABSENT'].includes(record[0].status));
  });

  // ---------------------------------------------------------------------------
  // 3. Concurrent Transfer Certificate Issuance Race Condition
  // ---------------------------------------------------------------------------
  await t.test('3. Concurrent TC Issuance Race: Exactly 1 succeeds, remaining get 400', async () => {
    const candidateStudent = students[2];

    // Ensure student has clean status and no TC before test
    await prisma.transferCertificate.deleteMany({ where: { studentId: candidateStudent.id } });
    await prisma.student.update({ where: { id: candidateStudent.id }, data: { status: 'ACTIVE' } });

    // 2 administrators simultaneously click "Issue TC"
    const req1 = app.inject({
      method: 'POST',
      url: `/v1/academics/students/${candidateStudent.id}/transfer-certificate`,
      headers: { authorization: `Bearer ${adminToken}`, 'x-school-id': schoolA.id },
      payload: {
        leavingReason: 'Relocation Admin 1',
        lastClassPassed: '10-A',
      },
    });

    const req2 = app.inject({
      method: 'POST',
      url: `/v1/academics/students/${candidateStudent.id}/transfer-certificate`,
      headers: { authorization: `Bearer ${adminToken}`, 'x-school-id': schoolA.id },
      payload: {
        leavingReason: 'Relocation Admin 2',
        lastClassPassed: '10-A',
      },
    });

    const [res1, res2] = await Promise.all([req1, req2]);

    const statuses = [res1.statusCode, res2.statusCode].sort();
    // Exactly one 201 (Created) and one 400 (Already Issued)
    assert.deepEqual(statuses, [201, 400], `Expected [201, 400] on race, got [${res1.statusCode}, ${res2.statusCode}]`);

    // Verify in DB that only 1 TC exists
    const tcs = await prisma.transferCertificate.findMany({
      where: { studentId: candidateStudent.id },
    });
    assert.equal(tcs.length, 1, 'Exactly 1 TC must exist');
  });

  // ---------------------------------------------------------------------------
  // 4. Concurrent Marks Upsert Contention
  // ---------------------------------------------------------------------------
  await t.test('4. Concurrent Marks Entry: Parallel marks entries upsert cleanly', async () => {
    // Fetch an assessment in School A
    const assessment = await prisma.examAssessment.findFirstOrThrow({
      where: { schoolId: schoolA.id },
    });

    const requests = Array.from({ length: 6 }, (_, i) =>
      app.inject({
        method: 'POST',
        url: '/v1/academics/marks/bulk',
        headers: { authorization: `Bearer ${teacherToken}`, 'x-school-id': schoolA.id },
        payload: {
          assessmentId: assessment.id,
          entries: [
            { studentId: students[0].id, marksObtained: 70 + i, remarks: `Attempt ${i}` },
          ],
        },
      })
    );

    const responses = await Promise.all(requests);
    for (const res of responses) {
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().success, true);
    }

    // Must have exactly 1 mark row for (school, student, assessment)
    const marks = await prisma.studentMark.findMany({
      where: {
        schoolId: schoolA.id,
        studentId: students[0].id,
        assessmentId: assessment.id,
      },
    });

    assert.equal(marks.length, 1, 'Only 1 student mark row must exist');
  });

  // ---------------------------------------------------------------------------
  // 5. Fee payment idempotency and invoice balance locking
  // ---------------------------------------------------------------------------
  await t.test('5. Concurrent cashier retries create exactly one payment', async () => {
    const academicYear = await prisma.academicYear.findFirstOrThrow({
      where: { schoolId: schoolA.id, isCurrent: true },
    });
    const invoice = await prisma.feeInvoice.create({
      data: {
        schoolId: schoolA.id,
        studentId: students[0].id,
        academicYearId: academicYear.id,
        totalPaise: 1000n,
        paidPaise: 0n,
        dueDate: new Date('2040-01-01'),
        status: 'PENDING',
      },
    });
    const idempotencyKey = `fee-retry-${Date.now()}`;
    const requests = Array.from({ length: 5 }, () => app.inject({
      method: 'POST',
      url: '/v1/school/cashier/collect',
      headers: { authorization: `Bearer ${adminToken}`, 'x-school-id': schoolA.id },
      payload: { invoiceId: invoice.id, amountPaise: '1000', paymentMode: 'CASH', idempotencyKey },
    }));

    const responses = await Promise.all(requests);
    assert.ok(
      responses.every((response) => response.statusCode === 200),
      `Expected 200 for every replay; got ${JSON.stringify(responses.map((response) => ({ statusCode: response.statusCode, body: response.body })))}`,
    );
    assert.equal(responses.filter((response) => response.json().idempotentReplay === true).length, 4);
    assert.equal(await prisma.feePayment.count({ where: { schoolId: schoolA.id, invoiceId: invoice.id } }), 1);
    assert.equal((await prisma.feeInvoice.findUniqueOrThrow({ where: { id: invoice.id } })).paidPaise, 1000n);
  });

  await t.test('6. Concurrent cashier payments cannot lose updates or overpay', async () => {
    const academicYear = await prisma.academicYear.findFirstOrThrow({
      where: { schoolId: schoolA.id, isCurrent: true },
    });
    const invoice = await prisma.feeInvoice.create({
      data: {
        schoolId: schoolA.id,
        studentId: students[1].id,
        academicYearId: academicYear.id,
        totalPaise: 1000n,
        paidPaise: 0n,
        dueDate: new Date('2040-01-02'),
        status: 'PENDING',
      },
    });
    const requests = Array.from({ length: 3 }, (_, index) => app.inject({
      method: 'POST',
      url: '/v1/school/cashier/collect',
      headers: { authorization: `Bearer ${adminToken}`, 'x-school-id': schoolA.id },
      payload: {
        invoiceId: invoice.id,
        amountPaise: '600',
        paymentMode: 'CASH',
        idempotencyKey: `fee-balance-${Date.now()}-${index}`,
      },
    }));

    const responses = await Promise.all(requests);
    assert.equal(
      responses.filter((response) => response.statusCode === 200).length,
      1,
      `Expected one successful concurrent payment; got ${JSON.stringify(responses.map((response) => ({ statusCode: response.statusCode, body: response.body })))}`,
    );
    assert.equal(
      responses.filter((response) => response.statusCode === 400 && response.json().error === 'OVERPAYMENT').length,
      2,
      `Expected two overpayment rejections; got ${JSON.stringify(responses.map((response) => ({ statusCode: response.statusCode, body: response.body })))}`,
    );
    assert.equal(await prisma.feePayment.count({ where: { schoolId: schoolA.id, invoiceId: invoice.id } }), 1);
    assert.equal((await prisma.feeInvoice.findUniqueOrThrow({ where: { id: invoice.id } })).paidPaise, 600n);
  });
});
