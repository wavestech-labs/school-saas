/**
 * Destructive production reset and initial super-admin provisioner.
 * This script must be explicitly armed and requires a non-default password.
 */

import { createRuntimeDatabaseClient } from '@school-saas/db';
import bcrypt from 'bcryptjs';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('Set DATABASE_URL before running the explicitly armed reset.');
const prisma = createRuntimeDatabaseClient(databaseUrl);
const RESET_CONFIRMATION = 'I_UNDERSTAND_THIS_DELETES_ALL_SCHOOL_DATA';

function validatePassword(password: string): boolean {
  return (
    password.length >= 12 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

async function cleanReset() {
  if (process.env.CONFIRM_CLEAN_RESET !== RESET_CONFIRMATION) {
    throw new Error(`Refusing to reset database. Set CONFIRM_CLEAN_RESET=${RESET_CONFIRMATION} to proceed.`);
  }

  const email = (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD || '';
  if (!email || !email.includes('@')) {
    throw new Error('SUPERADMIN_EMAIL must contain the new super-admin email address.');
  }
  if (!validatePassword(password)) {
    throw new Error(
      'SUPERADMIN_PASSWORD must be at least 12 characters and include uppercase, lowercase, number, and symbol.'
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`
      TRUNCATE TABLE
        "audit_logs", "fee_invoice_items", "fee_invoices", "fee_heads",
        "student_marks", "exam_assessments", "exam_terms", "subjects",
        "attendance_records", "student_guardians", "students", "school_memberships",
        "academic_years", "transfer_certificates", "schools", "users"
      CASCADE;
    `);

    await tx.user.create({
      data: { email, passwordHash, isSaasAdmin: true, isActive: true },
    });

    const [userCount, schoolCount, studentCount] = await Promise.all([
      tx.user.count(),
      tx.school.count(),
      tx.student.count(),
    ]);
    if (userCount !== 1 || schoolCount !== 0 || studentCount !== 0) {
      throw new Error(
        `Post-reset verification failed (users=${userCount}, schools=${schoolCount}, students=${studentCount}).`
      );
    }
  });

  console.log(`Database reset completed. One super-admin account was created for ${email}.`);
  console.log('The supplied password was not printed.');
}

cleanReset()
  .catch((err) => {
    console.error('[PURGE ERROR]:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
