import test from 'node:test';
import assert from 'node:assert/strict';
import { FastifyInstance } from 'fastify';
import { prisma, withTenantContext } from '@school-saas/db';
import {
  calculateCbseGrade,
  calculateIcseGrade,
  calculateTermWeightedResult,
  calculateSiblingConcession,
} from '@school-saas/contracts';
import { buildApp } from '../src/application.js';

let app: FastifyInstance;

test('Phase 5 — Indian School Modules & Compliance Verification', async (t) => {
  await prisma.$connect();
  app = await buildApp();
  await app.ready();
  t.after(async () => {
    await app.close();
  });

  // -------------------------------------------------------------
  // 1. UNIT TESTS: Grading & Financial Calculations
  // -------------------------------------------------------------
  await t.test('1. CBSE Grading Scale Compliance', () => {
    assert.equal(calculateCbseGrade(95).grade, 'A1');
    assert.equal(calculateCbseGrade(85).grade, 'A2');
    assert.equal(calculateCbseGrade(75).grade, 'B1');
    assert.equal(calculateCbseGrade(65).grade, 'B2');
    assert.equal(calculateCbseGrade(55).grade, 'C1');
    assert.equal(calculateCbseGrade(45).grade, 'C2');
    assert.equal(calculateCbseGrade(35).grade, 'D');
    assert.equal(calculateCbseGrade(25).grade, 'E1');
    assert.equal(calculateCbseGrade(10).grade, 'E2');
  });

  await t.test('2. ICSE Grading Scale Compliance', () => {
    assert.equal(calculateIcseGrade(92).grade, '1');
    assert.equal(calculateIcseGrade(82).grade, '2');
    assert.equal(calculateIcseGrade(72).grade, '3');
    assert.equal(calculateIcseGrade(62).grade, '4');
    assert.equal(calculateIcseGrade(52).grade, '5');
    assert.equal(calculateIcseGrade(42).grade, '6');
    assert.equal(calculateIcseGrade(36).grade, '7');
    assert.equal(calculateIcseGrade(25).grade, '8');
    assert.equal(calculateIcseGrade(10).grade, '9');
  });

  await t.test('3. Continuous Evaluation Term Weighting (50% Term 1 + 50% Term 2)', () => {
    const result = calculateTermWeightedResult([
      { termName: 'Term 1', weightagePercent: 50, marksObtained: 80, maxMarks: 100 },
      { termName: 'Term 2', weightagePercent: 50, marksObtained: 90, maxMarks: 100 },
    ]);
    assert.equal(result.percentage, 85);
    assert.equal(result.cbseGrade.grade, 'A2');
    assert.equal(result.icseGrade.grade, '2');
  });

  await t.test('4. Sibling Fee Concessions (1st child 0%, 2nd child 15%, 3rd child 25%)', () => {
    const tuitionPaise = BigInt(1000000); // Rs 10,000

    const child1 = calculateSiblingConcession(0, tuitionPaise);
    assert.equal(child1.discountPercent, 0);
    assert.equal(child1.discountPaise, BigInt(0));
    assert.equal(child1.payablePaise, tuitionPaise);

    const child2 = calculateSiblingConcession(1, tuitionPaise);
    assert.equal(child2.discountPercent, 15);
    assert.equal(child2.discountPaise, BigInt(150000));
    assert.equal(child2.payablePaise, BigInt(850000));

    const child3 = calculateSiblingConcession(2, tuitionPaise);
    assert.equal(child3.discountPercent, 25);
    assert.equal(child3.discountPaise, BigInt(250000));
    assert.equal(child3.payablePaise, BigInt(750000));
  });

  // -------------------------------------------------------------
  // 2. INTEGRATION TESTS: End-to-End Academic Workflows
  // -------------------------------------------------------------
  const schoolA = await prisma.school.findUniqueOrThrow({ where: { code: 'school-a' } });
  const schoolB = await prisma.school.findUniqueOrThrow({ where: { code: 'school-b' } });

  // Login tokens
  const adminRes = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'admin@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });
  const adminToken = adminRes.json().accessToken;

  const teacherRes = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'teacher@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });
  const teacherToken = teacherRes.json().accessToken;

  const parentARes = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'parent@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });
  const parentAToken = parentARes.json().accessToken;
  const parentA = await prisma.user.findUniqueOrThrow({ where: { email: 'parent@school-a.com' } });

  // Setup test academic term, subject, and assessment in School A
  let term1Id: string;
  let subjectId: string;
  let assessmentId: string;
  let studentAId: string;
  let studentBId: string;

  const studentA = await prisma.student.findFirstOrThrow({
    where: { schoolId: schoolA.id, admissionNo: 'A001' },
  });
  studentAId = studentA.id;

  const studentB = await prisma.student.findFirstOrThrow({
    where: { schoolId: schoolB.id, admissionNo: 'B001' },
  });
  studentBId = studentB.id;

  const academicYear = await prisma.academicYear.findFirstOrThrow({
    where: { schoolId: schoolA.id, isCurrent: true },
  });

  await withTenantContext(schoolA.id, async (tx) => {
    // Term 1
    const term = await tx.examTerm.create({
      data: {
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        name: 'Term 1',
        weightagePercent: 50,
      },
    });
    term1Id = term.id;

    // Subject
    const subject = await tx.subject.create({
      data: {
        schoolId: schoolA.id,
        code: `MATH-${Date.now()}`,
        name: 'Mathematics',
        type: 'SCHOLASTIC',
      },
    });
    subjectId = subject.id;

    // Assessment
    const assessment = await tx.examAssessment.create({
      data: {
        schoolId: schoolA.id,
        termId: term.id,
        subjectId: subject.id,
        name: 'Half Yearly Examination',
        maxMarks: 100,
        passingMarks: 33,
      },
    });
    assessmentId = assessment.id;
  });

  await t.test('5. Teacher submits bulk marks for assessment', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/academics/marks/bulk',
      headers: { authorization: `Bearer ${teacherToken}` },
      payload: {
        assessmentId,
        entries: [
          {
            studentId: studentAId,
            marksObtained: 88,
            remarks: 'Strong analytical skills demonstrated',
          },
        ],
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.success, true);
    assert.equal(body.count, 1);
  });

  await t.test('6. Generate Student Report Card (CBSE Formatted)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v1/academics/students/${studentAId}/report-card`,
      headers: { authorization: `Bearer ${teacherToken}` },
    });

    assert.equal(res.statusCode, 200);
    const reportCard = res.json();
    assert.equal(reportCard.student.fullName, studentA.fullName);
    assert.equal(reportCard.student.admissionNo, studentA.admissionNo);
    assert.ok(reportCard.subjects.length > 0);
    assert.equal(reportCard.subjects[0].name, 'Mathematics');
    assert.equal(reportCard.overall.result, 'PROMOTED');
  });

  await t.test('7. Parent Authorization Gate on Report Card', async () => {
    // 7.1 Parent A accessing their own child -> 200
    const parentOwnChildRes = await app.inject({
      method: 'GET',
      url: `/v1/academics/students/${studentAId}/report-card`,
      headers: { authorization: `Bearer ${parentAToken}` },
    });
    assert.equal(parentOwnChildRes.statusCode, 200);

    // 7.2 Parent A attempting to access unauthorized child in School B -> 403
    const parentOtherChildRes = await app.inject({
      method: 'GET',
      url: `/v1/academics/students/${studentBId}/report-card`,
      headers: { authorization: `Bearer ${parentAToken}` },
    });
    assert.equal(parentOtherChildRes.statusCode, 403);
  });

  await t.test('8. Issue Transfer Certificate with Tamper-Evident Audit Logging', async () => {
    // Ensure clean state for student before TC issuance
    await prisma.transferCertificate.deleteMany({ where: { studentId: studentAId } });
    await prisma.student.update({ where: { id: studentAId }, data: { status: 'ACTIVE' } });

    const res = await app.inject({
      method: 'POST',
      url: `/v1/academics/students/${studentAId}/transfer-certificate`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        leavingReason: 'Parent relocated to new city for employment',
        conductRemarks: 'Exemplary conduct and leadership',
        lastClassPassed: 'Class 8-A',
        promotedToClass: 'Class 9-A',
      },
    });

    assert.equal(res.statusCode, 201);
    const tc = res.json();
    assert.ok(tc.tcNumber.startsWith('TC/'));
    assert.equal(tc.studentId, studentAId);
    assert.equal(tc.status, 'ISSUED');

    // Verify student status was updated to TRANSFERRED
    const updatedStudent = await prisma.student.findUniqueOrThrow({
      where: { id: studentAId },
    });
    assert.equal(updatedStudent.status, 'TRANSFERRED');

    // Verify AuditLog recorded the tamper-evident issuance
    const auditRecord = await prisma.auditLog.findFirst({
      where: {
        schoolId: schoolA.id,
        action: 'TRANSFER_CERTIFICATE_ISSUED',
        entityId: studentAId,
      },
    });
    assert.ok(auditRecord, 'Audit log entry must be created');
  });

  await t.test('9. Durable in-app notification dispatch and explicit SMS unavailability', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/academics/notifications/dispatch',
      headers: { authorization: `Bearer ${teacherToken}` },
      payload: {
        type: 'ATTENDANCE_ABSENT',
        recipientUserId: parentA.id,
        title: 'Daily Attendance Alert',
        body: 'Your ward was marked ABSENT today.',
      },
    });

    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.success, true);
    assert.equal(body.channel, 'in_app');
    const stored = await prisma.notification.findUniqueOrThrow({ where: { id: body.notificationId } });
    assert.equal(stored.schoolId, schoolA.id);
    assert.equal(stored.recipientUserId, parentA.id);
    assert.equal(stored.notificationType, 'ATTENDANCE_ABSENT');

    const parentFeed = await app.inject({
      method: 'GET',
      url: '/v1/school/notifications',
      headers: { authorization: `Bearer ${parentAToken}` },
    });
    assert.equal(parentFeed.statusCode, 200);
    assert.ok(parentFeed.json().notifications.some((notification: { id: string }) => notification.id === stored.id));

    const sms = await app.inject({
      method: 'POST',
      url: '/v1/academics/notifications/dispatch',
      headers: { authorization: `Bearer ${teacherToken}` },
      payload: {
        type: 'ATTENDANCE_ABSENT',
        recipientPhone: '+919876543210',
        title: 'Daily Attendance Alert',
        body: 'Your ward was marked ABSENT today.',
      },
    });
    assert.equal(sms.statusCode, 503);
    assert.equal(sms.json().error, 'EXTERNAL_NOTIFICATION_UNAVAILABLE');
  });
});
