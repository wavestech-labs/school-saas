import { createRuntimeDatabaseClient } from '../src/client.js';

const seedUrl = process.env.SEED_DATABASE_URL || process.env.DATABASE_URL;
if (!seedUrl) throw new Error('Set SEED_DATABASE_URL or DATABASE_URL for the isolated seed database.');
const prisma = createRuntimeDatabaseClient(seedUrl);

export async function seedDatabase() {
  console.log('--- Starting Database Seeding ---');

  // Clean existing data
  await prisma.auditLog.deleteMany();
  await prisma.feePayment.deleteMany();
  await prisma.feeInvoice.deleteMany();
  await prisma.attendanceRecord.deleteMany();
  await prisma.studentGuardian.deleteMany();
  await prisma.student.deleteMany();
  await prisma.academicYear.deleteMany();
  await prisma.schoolMembership.deleteMany();
  await prisma.user.deleteMany();
  await prisma.school.deleteMany();

  // 1. Create Schools
  const schoolA = await prisma.school.create({
    data: {
      code: 'school-a',
      name: 'Delhi Public Academy',
      status: 'ACTIVE',
      plan: 'PREMIUM',
      minAppVersion: '1.0.0',
    },
  });

  const schoolB = await prisma.school.create({
    data: {
      code: 'school-b',
      name: 'St. Xavier High School',
      status: 'ACTIVE',
      plan: 'STANDARD',
      minAppVersion: '1.0.0',
    },
  });

  console.log(`Created School A: ${schoolA.id} (${schoolA.name})`);
  console.log(`Created School B: ${schoolB.id} (${schoolB.name})`);

  // Genuine bcrypt hash for "Password@123"
  const dummyHash = '$2a$10$rzWXCmkPQqVZ9bKJia3NLu6BX3jsI9UdmTZFj95aRr6yiud2riPd2'; // "Password@123"

  // 2. Create Users
  // 1 SaaS Admin
  const saasAdmin = await prisma.user.create({
    data: {
      email: 'admin@saas.local',
      passwordHash: dummyHash,
      isSaasAdmin: true,
      isActive: true,
    },
  });

  // 2 School Admins
  const adminSchoolA = await prisma.user.create({
    data: {
      email: 'admin@school-a.com',
      passwordHash: dummyHash,
      isActive: true,
    },
  });
  const adminSchoolB = await prisma.user.create({
    data: {
      email: 'admin@school-b.com',
      passwordHash: dummyHash,
      isActive: true,
    },
  });

  // 2 Teachers
  const teacherSchoolA = await prisma.user.create({
    data: {
      email: 'teacher@school-a.com',
      passwordHash: dummyHash,
      isActive: true,
    },
  });
  const teacherSchoolB = await prisma.user.create({
    data: {
      email: 'teacher@school-b.com',
      passwordHash: dummyHash,
      isActive: true,
    },
  });

  // 2 Parents
  const parentSchoolA = await prisma.user.create({
    data: {
      email: 'parent@school-a.com',
      passwordHash: dummyHash,
      isActive: true,
    },
  });
  const parentSchoolB = await prisma.user.create({
    data: {
      email: 'parent@school-b.com',
      passwordHash: dummyHash,
      isActive: true,
    },
  });

  // 3. Create School Memberships
  await prisma.schoolMembership.createMany({
    data: [
      { schoolId: schoolA.id, userId: adminSchoolA.id, role: 'SCHOOL_ADMIN' },
      { schoolId: schoolB.id, userId: adminSchoolB.id, role: 'SCHOOL_ADMIN' },
      { schoolId: schoolA.id, userId: teacherSchoolA.id, role: 'TEACHER' },
      { schoolId: schoolB.id, userId: teacherSchoolB.id, role: 'TEACHER' },
      { schoolId: schoolA.id, userId: parentSchoolA.id, role: 'PARENT' },
      { schoolId: schoolB.id, userId: parentSchoolB.id, role: 'PARENT' },
    ],
  });

  // 4. Create Academic Years
  const academicYearA = await prisma.academicYear.create({
    data: {
      schoolId: schoolA.id,
      name: '2026-2027',
      isCurrent: true,
    },
  });
  const academicYearB = await prisma.academicYear.create({
    data: {
      schoolId: schoolB.id,
      name: '2026-2027',
      isCurrent: true,
    },
  });

  // 5. Create 10 Students (5 in School A, 5 in School B)
  const studentsA = [];
  for (let i = 1; i <= 5; i++) {
    const student = await prisma.student.create({
      data: {
        schoolId: schoolA.id,
        admissionNo: `A00${i}`,
        fullName: `Student A${i}`,
        classSection: '10-A',
        status: 'ACTIVE',
      },
    });
    studentsA.push(student);
  }

  const studentsB = [];
  for (let i = 1; i <= 5; i++) {
    const student = await prisma.student.create({
      data: {
        schoolId: schoolB.id,
        admissionNo: `B00${i}`,
        fullName: `Student B${i}`,
        classSection: '10-B',
        status: 'ACTIVE',
      },
    });
    studentsB.push(student);
  }

  // Link Parents to Students
  await prisma.studentGuardian.create({
    data: {
      schoolId: schoolA.id,
      guardianUserId: parentSchoolA.id,
      studentId: studentsA[0].id,
      relation: 'FATHER',
    },
  });
  await prisma.studentGuardian.create({
    data: {
      schoolId: schoolB.id,
      guardianUserId: parentSchoolB.id,
      studentId: studentsB[0].id,
      relation: 'MOTHER',
    },
  });

  // Attendance Records
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  await prisma.attendanceRecord.create({
    data: {
      schoolId: schoolA.id,
      studentId: studentsA[0].id,
      attendanceDate: today,
      status: 'PRESENT',
      markedBy: teacherSchoolA.id,
      idempotencyKey: `seed-att-a-${studentsA[0].id}-${today.toISOString().split('T')[0]}`,
    },
  });
  await prisma.attendanceRecord.create({
    data: {
      schoolId: schoolB.id,
      studentId: studentsB[0].id,
      attendanceDate: today,
      status: 'PRESENT',
      markedBy: teacherSchoolB.id,
      idempotencyKey: `seed-att-b-${studentsB[0].id}-${today.toISOString().split('T')[0]}`,
    },
  });

  // Fee Invoices (using BigInt paise: 4500000 = ₹45,000.00)
  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + 30);

  await prisma.feeInvoice.create({
    data: {
      schoolId: schoolA.id,
      studentId: studentsA[0].id,
      academicYearId: academicYearA.id,
      totalPaise: 4500000n,
      paidPaise: 2000000n,
      dueDate: dueDate,
      status: 'PARTIALLY_PAID',
    },
  });
  await prisma.feeInvoice.create({
    data: {
      schoolId: schoolB.id,
      studentId: studentsB[0].id,
      academicYearId: academicYearB.id,
      totalPaise: 5000000n,
      paidPaise: 0n,
      dueDate: dueDate,
      status: 'PENDING',
    },
  });

  console.log('Seeding completed successfully!');
  return {
    schoolA,
    schoolB,
    saasAdmin,
    adminSchoolA,
    adminSchoolB,
    teacherSchoolA,
    teacherSchoolB,
    parentSchoolA,
    parentSchoolB,
    studentsA,
    studentsB,
  };
}

if (process.argv[1] && process.argv[1].includes('seed.ts')) {
  seedDatabase()
    .then(async () => {
      await prisma.$disconnect();
    })
    .catch(async (e) => {
      console.error(e);
      await prisma.$disconnect();
      process.exit(1);
    });
}
