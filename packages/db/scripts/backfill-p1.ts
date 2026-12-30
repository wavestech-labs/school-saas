import path from 'node:path';
import { createRuntimeDatabaseClient } from '../src/client.js';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const databaseUrl = process.env.MIGRATOR_DATABASE_URL || process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('Set MIGRATOR_DATABASE_URL or DATABASE_URL before running the backfill.');
const prisma = createRuntimeDatabaseClient(databaseUrl);

async function main() {
  console.log('Running P1 backward-compatible backfill...');

  // 1. Ensure every school has a main campus
  const schools = await prisma.school.findMany({ select: { id: true, code: true, name: true } });
  for (const s of schools) {
    await prisma.schoolCampus.upsert({
      where: { schoolId_campusCode: { schoolId: s.id, campusCode: 'MAIN' } },
      update: {},
      create: {
        schoolId: s.id,
        campusCode: 'MAIN',
        campusName: `${s.name} — Main Campus`,
        campusType: 'MAIN',
        isMainCampus: true,
        status: 'ACTIVE',
      },
    });
  }
  console.log(`✓ Verified Main Campus for ${schools.length} schools.`);

  // 2. Backfill firstName / lastName & initial StudentEnrollment for existing students
  const students = await prisma.student.findMany({
    select: {
      id: true,
      schoolId: true,
      academicYearId: true,
      classId: true,
      sectionId: true,
      admissionNo: true,
      fullName: true,
      firstName: true,
      lastName: true,
      status: true,
      createdAt: true,
    },
  });

  let nameUpdated = 0;
  let enrollmentsCreated = 0;

  for (const st of students) {
    if (!st.firstName && st.fullName) {
      const parts = st.fullName.trim().split(/\s+/);
      const firstName = parts[0] || st.fullName;
      const lastName = parts.length > 1 ? parts.slice(1).join(' ') : null;
      await prisma.student.update({
        where: { id: st.id },
        data: { firstName, lastName },
      });
      nameUpdated++;
    }

    if (st.academicYearId) {
      const existing = await prisma.studentEnrollment.findUnique({
        where: {
          schoolId_studentId_academicYearId: {
            schoolId: st.schoolId,
            studentId: st.id,
            academicYearId: st.academicYearId,
          },
        },
      });
      if (!existing) {
        await prisma.studentEnrollment.create({
          data: {
            schoolId: st.schoolId,
            studentId: st.id,
            academicYearId: st.academicYearId,
            classId: st.classId,
            sectionId: st.sectionId,
            admissionNo: st.admissionNo,
            enrollmentDate: st.createdAt,
            enrollmentStatus: st.status === 'ACTIVE' ? 'ACTIVE' : st.status,
          },
        });
        enrollmentsCreated++;
      }
    }
  }

  console.log(`✓ Backfilled firstName/lastName on ${nameUpdated} students.`);
  console.log(`✓ Backfilled ${enrollmentsCreated} student_enrollments rows.`);
}

main()
  .catch((err) => {
    console.error('❌ Backfill failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
