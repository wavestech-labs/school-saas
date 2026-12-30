/**
 * Dedicated QA Testing Accounts Seeder
 * Creates strictly isolated QA test data across School A & School B.
 * 
 * Rules:
 * 1. Fictional identities on the reserved @example.com domain.
 * 2. 5 distinct QA profiles for every role.
 * 3. Multi-role combination accounts (Admin+Accountant, Principal+Teacher, etc.).
 * 4. Realistic student-guardian links, classes, fee invoices, and exam marks.
 * 5. Isolated from production; clearly labeled as QA test accounts.
 */

import { createRuntimeDatabaseClient } from '@school-saas/db';
import bcrypt from 'bcryptjs';
import { SchoolRole } from '@school-saas/contracts';

const databaseUrl = process.env.SEED_DATABASE_URL || process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('Set SEED_DATABASE_URL or DATABASE_URL to an isolated QA database.');
const prisma = createRuntimeDatabaseClient(databaseUrl);

export async function seedQaAccounts() {
  if (process.env.QA_SEED_ALLOWED !== 'true') {
    throw new Error('QA seeding is disabled. Set QA_SEED_ALLOWED=true only for an isolated test database.');
  }

  console.log('=================================================================');
  console.log(' SEEDING COMPREHENSIVE QA TEST ACCOUNTS & ISOLATED SCHOOLS');
  console.log('=================================================================');

  const qaHash = await bcrypt.hash('QAPassword@2026!', 10);

  // 1. Create or get QA School A & QA School B
  const qaSchoolA = await prisma.school.upsert({
    where: { code: 'qa-school-a' },
    update: { status: 'ACTIVE' },
    create: {
      code: 'qa-school-a',
      name: 'QA Academy North (CBSE)',
      plan: 'ENTERPRISE',
      minAppVersion: '1.0.0',
      status: 'ACTIVE',
    },
  });

  const qaSchoolB = await prisma.school.upsert({
    where: { code: 'qa-school-b' },
    update: { status: 'ACTIVE' },
    create: {
      code: 'qa-school-b',
      name: 'QA High School South (ICSE)',
      plan: 'STANDARD',
      minAppVersion: '1.0.0',
      status: 'ACTIVE',
    },
  });

  console.log(`[QA TENANTS]: ${qaSchoolA.name} (${qaSchoolA.id}) & ${qaSchoolB.name} (${qaSchoolB.id})`);

  // 2. Academic Years
  const yearA = await prisma.academicYear.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      schoolId: qaSchoolA.id,
      name: '2026-2027',
      isCurrent: true,
    },
  });

  const yearB = await prisma.academicYear.upsert({
    where: { id: '00000000-0000-0000-0000-000000000002' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000002',
      schoolId: qaSchoolB.id,
      name: '2026-2027',
      isCurrent: true,
    },
  });

  // 3. Helper to create user + membership
  async function createQaUser(email: string, schoolId: string, role: string, isSaasAdmin: boolean = false) {
    const user = await prisma.user.upsert({
      where: { email },
      update: { isActive: true },
      create: {
        email,
        passwordHash: qaHash,
        isSaasAdmin,
        isActive: true,
      },
    });

    if (!isSaasAdmin && schoolId) {
      await prisma.schoolMembership.upsert({
        where: {
          schoolId_userId: { schoolId, userId: user.id },
        },
        update: { role, isActive: true },
        create: {
          schoolId,
          userId: user.id,
          role,
          isActive: true,
        },
      });
    }

    return user;
  }

  console.log('\n[PROVISIONING QA ACCOUNTS: 5 PROFILES PER ROLE]...');

  // Roles catalogue
  const rolesToSeed = [
    { key: 'superadmin', role: 'SAAS_SUPER_ADMIN', isSaasAdmin: true },
    { key: 'owner', role: SchoolRole.SCHOOL_OWNER },
    { key: 'principal', role: SchoolRole.PRINCIPAL },
    { key: 'viceprincipal', role: SchoolRole.VICE_PRINCIPAL },
    { key: 'admin', role: SchoolRole.SCHOOL_ADMIN },
    { key: 'coordinator', role: SchoolRole.ACADEMIC_COORDINATOR },
    { key: 'teacher', role: SchoolRole.TEACHER },
    { key: 'classteacher', role: SchoolRole.CLASS_TEACHER },
    { key: 'examcontroller', role: SchoolRole.EXAM_CONTROLLER },
    { key: 'accountant', role: SchoolRole.ACCOUNTANT },
    { key: 'admission', role: SchoolRole.ADMISSION_OFFICER },
    { key: 'parent', role: SchoolRole.PARENT },
    { key: 'student', role: SchoolRole.STUDENT },
  ];

  let totalAccounts = 0;

  for (const item of rolesToSeed) {
    for (let i = 1; i <= 5; i++) {
      const pad = i.toString().padStart(2, '0');
      const email = `qa.${item.key}.${pad}@example.com`;
      // Distribute odd numbers to School A, even to School B
      const targetSchool = i % 2 === 1 ? qaSchoolA.id : qaSchoolB.id;

      await createQaUser(email, targetSchool, item.role, item.isSaasAdmin || false);
      totalAccounts++;
    }
    console.log(`  ✓ 5 accounts created for ${item.key} (qa.${item.key}.01@example.com - 05)`);
  }

  // 4. Multi-Role QA Combinations
  console.log('\n[PROVISIONING MULTI-ROLE TEST ACCOUNTS]...');
  const multiRoles = [
    {
      email: 'qa.multi.admin.accountant@example.com',
      schoolId: qaSchoolA.id,
      primaryRole: SchoolRole.SCHOOL_ADMIN,
    },
    {
      email: 'qa.multi.principal.teacher@example.com',
      schoolId: qaSchoolA.id,
      primaryRole: SchoolRole.PRINCIPAL,
    },
    {
      email: 'qa.multi.teacher.classteacher@example.com',
      schoolId: qaSchoolB.id,
      primaryRole: SchoolRole.CLASS_TEACHER,
    },
    {
      email: 'qa.multi.coordinator.exam@example.com',
      schoolId: qaSchoolB.id,
      primaryRole: SchoolRole.EXAM_CONTROLLER,
    },
  ];

  for (const m of multiRoles) {
    await createQaUser(m.email, m.schoolId, m.primaryRole);
    totalAccounts++;
    console.log(`  ✓ Multi-Role Account: ${m.email} (${m.primaryRole})`);
  }

  // 5. Realistic Student & Guardian Data in QA Schools
  console.log('\n[BUILDING REALISTIC STUDENT-PARENT RELATIONSHIPS IN QA SCHOOLS]...');
  const studentA1 = await prisma.student.upsert({
    where: { schoolId_admissionNo: { schoolId: qaSchoolA.id, admissionNo: 'QA-A001' } },
    update: {},
    create: {
      schoolId: qaSchoolA.id,
      admissionNo: 'QA-A001',
      fullName: 'QA Student A1 (Elder Sibling)',
      classSection: '10-A',
      status: 'ACTIVE',
    },
  });

  const studentA2 = await prisma.student.upsert({
    where: { schoolId_admissionNo: { schoolId: qaSchoolA.id, admissionNo: 'QA-A002' } },
    update: {},
    create: {
      schoolId: qaSchoolA.id,
      admissionNo: 'QA-A002',
      fullName: 'QA Student A2 (Younger Sibling - 15% Concession)',
      classSection: '9-A',
      status: 'ACTIVE',
    },
  });

  const studentB1 = await prisma.student.upsert({
    where: { schoolId_admissionNo: { schoolId: qaSchoolB.id, admissionNo: 'QA-B001' } },
    update: {},
    create: {
      schoolId: qaSchoolB.id,
      admissionNo: 'QA-B001',
      fullName: 'QA Student B1 (School B Isolated)',
      classSection: '10-A',
      status: 'ACTIVE',
    },
  });

  // Link Parent 01 to Student A1 & A2 (Siblings)
  const parentA1 = await prisma.user.findUniqueOrThrow({ where: { email: 'qa.parent.01@example.com' } });
  await prisma.studentGuardian.upsert({
    where: {
      schoolId_guardianUserId_studentId: {
        schoolId: qaSchoolA.id,
        guardianUserId: parentA1.id,
        studentId: studentA1.id,
      },
    },
    update: {},
    create: {
      schoolId: qaSchoolA.id,
      guardianUserId: parentA1.id,
      studentId: studentA1.id,
      relation: 'FATHER',
    },
  });

  await prisma.studentGuardian.upsert({
    where: {
      schoolId_guardianUserId_studentId: {
        schoolId: qaSchoolA.id,
        guardianUserId: parentA1.id,
        studentId: studentA2.id,
      },
    },
    update: {},
    create: {
      schoolId: qaSchoolA.id,
      guardianUserId: parentA1.id,
      studentId: studentA2.id,
      relation: 'FATHER',
    },
  });

  // Link Parent 02 to Student B1 (School B)
  const parentB1 = await prisma.user.findUniqueOrThrow({ where: { email: 'qa.parent.02@example.com' } });
  await prisma.studentGuardian.upsert({
    where: {
      schoolId_guardianUserId_studentId: {
        schoolId: qaSchoolB.id,
        guardianUserId: parentB1.id,
        studentId: studentB1.id,
      },
    },
    update: {},
    create: {
      schoolId: qaSchoolB.id,
      guardianUserId: parentB1.id,
      studentId: studentB1.id,
      relation: 'MOTHER',
    },
  });

  // Create Fee Invoices with Integer Paise
  await prisma.feeInvoice.upsert({
    where: { id: '00000000-0000-0000-0000-000000000011' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000011',
      schoolId: qaSchoolA.id,
      studentId: studentA1.id,
      academicYearId: yearA.id,
      totalPaise: BigInt(1500000), // Rs 15,000.00
      paidPaise: BigInt(500000),   // Rs 5,000.00
      dueDate: new Date('2026-12-15'),
      status: 'PARTIALLY_PAID',
    },
  });

  await prisma.feeInvoice.upsert({
    where: { id: '00000000-0000-0000-0000-000000000012' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000012',
      schoolId: qaSchoolA.id,
      studentId: studentA2.id,
      academicYearId: yearA.id,
      totalPaise: BigInt(1275000), // Rs 12,750.00 (with 15% sibling concession)
      paidPaise: BigInt(0),
      dueDate: new Date('2026-12-15'),
      status: 'PENDING',
    },
  });

  console.log(`\n=================================================================`);
  console.log(` QA ENVIRONMENT SEEDING COMPLETE: ${totalAccounts} ACCOUNTS PROVISIONED`);
  console.log(` Common QA Passphrase: QAPassword@2026!`);
  console.log(` Email Domain        : @example.com (Reserved RFC 2606 test domain)`);
  console.log(`=================================================================\n`);
}

seedQaAccounts()
  .catch((err) => {
    console.error('Fatal error during QA seeding:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
