import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { FastifyInstance } from 'fastify';
import { prisma, withTenantContext } from '@school-saas/db';
import { calculateSiblingConcession } from '@school-saas/contracts';
import { buildApp } from '../src/application.js';

let app: FastifyInstance;

test('Deep Testing 7: Complete Multi-Persona End-to-End SaaS Workflow', async (t) => {
  await prisma.$connect();
  app = await buildApp();
  await app.ready();
  t.after(async () => {
    await app.close();
  });

  const dummyHash = await bcrypt.hash('Password@123', 10);
  let saasAdminToken = '';
  let newSchoolId = '';
  let schoolAdminId = '';
  let schoolAdminToken = '';
  let teacherId = '';
  let teacherToken = '';
  let parentId = '';
  let parentToken = '';
  let student1Id = '';
  let student2Id = '';
  let assessmentId = '';

  // ---------------------------------------------------------------------------
  // STEP 1: SaaS Admin Provisions New School
  // ---------------------------------------------------------------------------
  await t.test('Step 1: SaaS Admin provisions new tenant school', async () => {
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: 'admin@saas.local', password: 'Password@123' },
    });
    assert.equal(adminLogin.statusCode, 200);
    saasAdminToken = adminLogin.json().accessToken;

    const createSchoolRes = await app.inject({
      method: 'POST',
      url: '/v1/admin/schools',
      headers: { authorization: `Bearer ${saasAdminToken}` },
      payload: {
        code: `e2e-${Date.now()}`,
        name: 'Kendriya Vidyalaya Model School',
        domainSlug: `kvm-${Date.now()}`,
        plan: 'ENTERPRISE',
        minAppVersion: '1.0.0',
      },
    });

    assert.equal(createSchoolRes.statusCode, 201);
    const body = createSchoolRes.json();
    assert.ok(body.school.id);
    assert.ok(body.school.trialEndsAt);
    const trialDaysRemaining = (new Date(body.school.trialEndsAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    assert.ok(trialDaysRemaining > 14.9 && trialDaysRemaining <= 15, 'new schools should receive a default 15-day trial');
    newSchoolId = body.school.id;
  });

  // ---------------------------------------------------------------------------
  // STEP 2: Setup School Admin, Staff, and Students in Tenant Context
  // ---------------------------------------------------------------------------
  await t.test('Step 2: Provision School Admin, Teacher, Parent, and Sibling Students', async () => {
    // 2.1 Create Users
    const schoolAdminUser = await prisma.user.create({
      data: { email: `admin-${Date.now()}@kvm.edu`, passwordHash: dummyHash, isActive: true },
    });
    schoolAdminId = schoolAdminUser.id;

    const teacherUser = await prisma.user.create({
      data: { email: `teacher-${Date.now()}@kvm.edu`, passwordHash: dummyHash, isActive: true },
    });
    teacherId = teacherUser.id;

    const parentUser = await prisma.user.create({
      data: { email: `parent-${Date.now()}@gmail.com`, passwordHash: dummyHash, isActive: true },
    });
    parentId = parentUser.id;

    // 2.2 Assign Memberships
    await prisma.schoolMembership.createMany({
      data: [
        { schoolId: newSchoolId, userId: schoolAdminId, role: 'SCHOOL_ADMIN' },
        { schoolId: newSchoolId, userId: teacherId, role: 'TEACHER' },
        { schoolId: newSchoolId, userId: parentId, role: 'PARENT' },
      ],
    });

    // 2.3 Setup Academic Year and Students in Tenant Context
    await withTenantContext(newSchoolId, async (tx) => {
      // School provisioning creates the current academic year already.
      const year = await tx.academicYear.findFirstOrThrow({
        where: { schoolId: newSchoolId, isCurrent: true },
      });

      const s1 = await tx.student.create({
        data: {
          schoolId: newSchoolId,
          admissionNo: 'KVM-001',
          fullName: 'Rohan Verma',
          classSection: '8-A',
          status: 'ACTIVE',
        },
      });
      student1Id = s1.id;

      const s2 = await tx.student.create({
        data: {
          schoolId: newSchoolId,
          admissionNo: 'KVM-002',
          fullName: 'Ananya Verma',
          classSection: '5-B',
          status: 'ACTIVE',
        },
      });
      student2Id = s2.id;

      // Link Parent to both siblings
      await tx.studentGuardian.createMany({
        data: [
          { schoolId: newSchoolId, guardianUserId: parentId, studentId: s1.id, relation: 'FATHER' },
          { schoolId: newSchoolId, guardianUserId: parentId, studentId: s2.id, relation: 'FATHER' },
        ],
      });

      // Setup Sibling Fee Invoices (Child 1: 0% discount, Child 2: 15% sibling discount)
      const baseTuition = BigInt(2000000); // ₹20,000.00
      const child2Calc = calculateSiblingConcession(1, baseTuition);

      await tx.feeInvoice.create({
        data: {
          schoolId: newSchoolId,
          studentId: s1.id,
          academicYearId: year.id,
          totalPaise: baseTuition,
          paidPaise: BigInt(0),
          dueDate: new Date('2026-12-31'),
          status: 'PENDING',
        },
      });

      await tx.feeInvoice.create({
        data: {
          schoolId: newSchoolId,
          studentId: s2.id,
          academicYearId: year.id,
          totalPaise: child2Calc.payablePaise, // ₹17,000.00 (with 15% sibling discount applied)
          paidPaise: BigInt(0),
          dueDate: new Date('2026-12-31'),
          status: 'PENDING',
        },
      });

      // Setup Term, Subject, Assessment
      const term = await tx.examTerm.create({
        data: { schoolId: newSchoolId, academicYearId: year.id, name: 'Mid Term', weightagePercent: 100 },
      });
      const subject = await tx.subject.create({
        data: { schoolId: newSchoolId, code: 'ENG8', name: 'English Literature', type: 'SCHOLASTIC' },
      });
      const assess = await tx.examAssessment.create({
        data: { schoolId: newSchoolId, termId: term.id, subjectId: subject.id, name: 'Term Exam', maxMarks: 100, passingMarks: 33 },
      });
      assessmentId = assess.id;
    });

    // Acquire Teacher and Parent Tokens
    const teacherLogin = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: (await prisma.user.findUniqueOrThrow({ where: { id: teacherId } })).email, password: 'Password@123', schoolId: newSchoolId },
    });
    teacherToken = teacherLogin.json().accessToken;

    const parentLogin = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: (await prisma.user.findUniqueOrThrow({ where: { id: parentId } })).email, password: 'Password@123', schoolId: newSchoolId },
    });
    parentToken = parentLogin.json().accessToken;
  });

  // ---------------------------------------------------------------------------
  // STEP 3: Teacher Marks Daily Attendance & Mid-Term Exam Marks
  // ---------------------------------------------------------------------------
  await t.test('Step 3: Teacher marks attendance and exam marks', async () => {
    // 3.1 Attendance Roll-Call
    const attendanceRes = await app.inject({
      method: 'POST',
      url: '/v1/attendance/bulk',
      headers: { authorization: `Bearer ${teacherToken}`, 'x-school-id': newSchoolId },
      payload: {
        date: '2026-11-24',
        records: [
          { studentId: student1Id, status: 'PRESENT' },
          { studentId: student2Id, status: 'ABSENT' },
        ],
        idempotencyKey: `e2e-rollcall-${Date.now()}`,
      },
    });
    assert.equal(attendanceRes.statusCode, 200);

    // 3.2 Exam Marks Submission
    const marksRes = await app.inject({
      method: 'POST',
      url: '/v1/academics/marks/bulk',
      headers: { authorization: `Bearer ${teacherToken}`, 'x-school-id': newSchoolId },
      payload: {
        assessmentId,
        entries: [
          { studentId: student1Id, marksObtained: 94, remarks: 'Outstanding work' },
          { studentId: student2Id, marksObtained: 86, remarks: 'Very good grasp' },
        ],
      },
    });
    assert.equal(marksRes.statusCode, 200);
  });

  // ---------------------------------------------------------------------------
  // STEP 4: Parent Reviews Children, Sibling Concession Fees & Report Cards
  // ---------------------------------------------------------------------------
  await t.test('Step 4: Parent accesses multi-child view, sibling invoices & report card', async () => {
    // 4.1 Multi-child roster
    const childrenRes = await app.inject({
      method: 'GET',
      url: '/v1/parent/children',
      headers: { authorization: `Bearer ${parentToken}`, 'x-school-id': newSchoolId },
    });
    assert.equal(childrenRes.statusCode, 200);
    const children = childrenRes.json().children;
    assert.equal(children.length, 2, 'Parent must see both enrolled siblings');

    // 4.2 Sibling Fee Invoice verification (₹20,000 for child 1, ₹17,000 for child 2)
    const child1Fees = await app.inject({
      method: 'GET',
      url: `/v1/parent/children/${student1Id}/fees`,
      headers: { authorization: `Bearer ${parentToken}`, 'x-school-id': newSchoolId },
    });
    assert.equal(child1Fees.statusCode, 200);
    assert.equal(child1Fees.json().invoices[0].totalPaise, '2000000'); // ₹20,000

    const child2Fees = await app.inject({
      method: 'GET',
      url: `/v1/parent/children/${student2Id}/fees`,
      headers: { authorization: `Bearer ${parentToken}`, 'x-school-id': newSchoolId },
    });
    assert.equal(child2Fees.statusCode, 200);
    assert.equal(child2Fees.json().invoices[0].totalPaise, '1700000'); // ₹17,000 (15% sibling discount!)

    // 4.3 Child 1 Report Card
    const reportCardRes = await app.inject({
      method: 'GET',
      url: `/v1/academics/students/${student1Id}/report-card`,
      headers: { authorization: `Bearer ${parentToken}`, 'x-school-id': newSchoolId },
    });
    assert.equal(reportCardRes.statusCode, 200);
    const card = reportCardRes.json();
    assert.equal(card.student.fullName, 'Rohan Verma');
    assert.equal(card.overall.cbseGrade.grade, 'A1'); // 94% -> A1
    assert.equal(card.overall.result, 'PROMOTED');
  });
});
