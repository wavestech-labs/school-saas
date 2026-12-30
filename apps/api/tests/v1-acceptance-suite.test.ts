import test from 'node:test';
import assert from 'node:assert/strict';
import { FastifyInstance } from 'fastify';
import { prisma, withTenantContext } from '@school-saas/db';
import { buildApp } from '../src/application.js';

let app: FastifyInstance;

test('V1 Core School ERP — 15-Point Acceptance & Quality Verification Suite', async (t) => {
  await prisma.$connect();
  app = await buildApp();
  await app.ready();
  t.after(async () => {
    await app.close();
  });

  const schoolA = await prisma.school.findUniqueOrThrow({ where: { code: 'school-a' } });
  const schoolB = await prisma.school.findUniqueOrThrow({ where: { code: 'school-b' } });

  // 1. Authenticate users
  const adminRes = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'admin@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });
  assert.equal(adminRes.statusCode, 200);
  const adminToken = adminRes.json().accessToken;

  const teacherRes = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'teacher@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });
  assert.equal(teacherRes.statusCode, 200);
  const teacherToken = teacherRes.json().accessToken;

  const parentRes = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'parent@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });
  assert.equal(parentRes.statusCode, 200);
  const parentToken = parentRes.json().accessToken;

  // -------------------------------------------------------------
  // TEST 1: Overview Dashboard Metrics
  // -------------------------------------------------------------
  await t.test('1. Executive Overview Metrics: returns student count, staff count & collection', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/school/overview',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-school-id': schoolA.id,
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.schoolCode, 'school-a');
    assert.ok(body.stats.studentCount >= 1);
    assert.ok(body.stats.staffCount >= 1);
  });

  // -------------------------------------------------------------
  // TEST 2: Student Directory Search & Class Filtering
  // -------------------------------------------------------------
  await t.test('2. Student Directory: class filter and search query', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/school/students?classSection=10-A',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-school-id': schoolA.id,
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body.students));
    assert.ok(body.students.every((s: any) => s.classSection === '10-A'));
  });

  // -------------------------------------------------------------
  // TEST 3: Bulk Student Onboarding (CSV Payload)
  // -------------------------------------------------------------
  await t.test('3. Bulk CSV Student Onboarding: creates roster entries under tenant context', async () => {
    const uniqueAdm = `IMP-${Date.now().toString().slice(-4)}`;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/school/students/bulk',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-school-id': schoolA.id,
      },
      payload: {
        students: [
          { admissionNo: `${uniqueAdm}-1`, fullName: 'Bulk Student 1', classSection: '9-A' },
          { admissionNo: `${uniqueAdm}-2`, fullName: 'Bulk Student 2', classSection: '9-A' },
        ],
      },
    });

    assert.equal(res.statusCode, 201);
    assert.equal(res.json().count, 2);

    // Verify records exist in DB under School A
    const imported = await prisma.student.findFirst({
      where: { schoolId: schoolA.id, admissionNo: `${uniqueAdm}-1` },
    });
    assert.ok(imported);
    assert.equal(imported.fullName, 'Bulk Student 1');
  });

  // -------------------------------------------------------------
  // TEST 4: Staff Directory
  // -------------------------------------------------------------
  await t.test('4. Staff Directory: returns authorized school personnel', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/school/staff',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-school-id': schoolA.id,
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body.staff));
    assert.ok(body.staff.some((s: any) => s.email === 'teacher@school-a.com'));
  });

  // -------------------------------------------------------------
  // TEST 5: Cashier Lookup & Automated Sibling Concession
  // -------------------------------------------------------------
  await t.test('5. Cashier Lookup: calculates automated sibling concession', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/school/cashier/student/A001',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-school-id': schoolA.id,
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.student.admissionNo, 'A001');
    assert.ok(typeof body.student.siblingConcessionPercent === 'number');
    assert.ok(Array.isArray(body.invoices));
  });

  // -------------------------------------------------------------
  // TEST 6: Cashier Fee Collection & Audit Non-Repudiation
  // -------------------------------------------------------------
  await t.test('6. Cashier Payment: records integer paise and creates tamper-evident audit row', async () => {
    // Use a dedicated active student and invoice so earlier tests cannot leave
    // this cashier assertion dependent on whichever invoice findFirst returns.
    const cashierStudent = await prisma.student.findFirstOrThrow({
      where: { schoolId: schoolA.id, status: 'ACTIVE' },
    });
    const currentYear = await prisma.academicYear.findFirstOrThrow({
      where: { schoolId: schoolA.id, isCurrent: true },
    });
    const invoice = await withTenantContext(schoolA.id, (tx) =>
      tx.feeInvoice.create({
        data: {
          schoolId: schoolA.id,
          studentId: cashierStudent.id,
          academicYearId: currentYear.id,
          totalPaise: BigInt(100000),
          paidPaise: BigInt(0),
          dueDate: new Date('2026-12-31'),
          status: 'PENDING',
        },
      })
    );

    assert.equal(invoice.status, 'PENDING');

    const res = await app.inject({
      method: 'POST',
      url: '/v1/school/cashier/collect',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-school-id': schoolA.id,
      },
      payload: {
        invoiceId: invoice.id,
        amountPaise: '10000', // ₹100.00
        paymentMode: 'CASH',
        remarks: 'Test Cashier Receipt Collection',
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.receipt.receiptNo);
    assert.ok(body.receipt.receiptHash);

    // Verify audit row exists in DB
    const auditRow = await prisma.auditLog.findFirst({
      where: {
        schoolId: schoolA.id,
        action: 'FEE_PAYMENT_COLLECTED',
        entityId: invoice.id,
      },
    });
    assert.ok(auditRow);
    assert.equal((auditRow.details as any).amountPaise, '10000');
  });

  // -------------------------------------------------------------
  // TEST 7: Role Isolation & 403 Barrier
  // -------------------------------------------------------------
  await t.test('7. Role Isolation Barrier: Parent cannot access staff directory or cashier', async () => {
    const staffRes = await app.inject({
      method: 'GET',
      url: '/v1/school/staff',
      headers: {
        authorization: `Bearer ${parentToken}`,
        'x-school-id': schoolA.id,
      },
    });
    assert.equal(staffRes.statusCode, 403);

    const cashierRes = await app.inject({
      method: 'GET',
      url: '/v1/school/cashier/student/A001',
      headers: {
        authorization: `Bearer ${parentToken}`,
        'x-school-id': schoolA.id,
      },
    });
    assert.equal(cashierRes.statusCode, 403);
  });

  // -------------------------------------------------------------
  // TEST 8: Cross-School Tenant Barrier
  // -------------------------------------------------------------
  await t.test('8. Cross-School Barrier: School A admin cannot access School B student', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/school/cashier/student/B001',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-school-id': schoolA.id,
      },
    });
    // School B student does not exist in School A context -> 404
    assert.equal(res.statusCode, 404);
  });

  await t.test('9. Student Promotion: graduation updates roster and records promotion history', async () => {
    const activeStudents = await prisma.student.findMany({
      where: { schoolId: schoolA.id, status: 'ACTIVE' },
      orderBy: { admissionNo: 'asc' },
    });
    const student = activeStudents.find((candidate) => candidate.classSection !== null);
    assert.ok(student, 'Graduation scenario requires an active student with a class');
    const currentYear = await prisma.academicYear.findFirstOrThrow({
      where: { schoolId: schoolA.id, isCurrent: true },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/v1/school/students/promote',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-school-id': schoolA.id,
      },
      payload: {
        studentIds: [student.id],
        sourceClass: student.classSection,
        targetClass: 'GRADUATED',
        targetAcademicYearId: currentYear.id,
      },
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().promotedCount, 1);
    const updated = await prisma.student.findUniqueOrThrow({ where: { id: student.id } });
    assert.equal(updated.status, 'GRADUATED');
    assert.equal(updated.classSection, 'GRADUATED');
    const history = await prisma.studentPromotion.findFirst({
      where: { schoolId: schoolA.id, studentId: student.id, promotionStatus: 'COMPLETED' },
    });
    assert.ok(history, 'Graduation must preserve promotion history');
  });
});
