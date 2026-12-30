/**
 * Production Super Admin Bootstrap CLI
 * Initializes exactly one initial platform-level Super Admin.
 * 
 * Rules:
 * 1. Fails closed if any Super Admin account already exists.
 * 2. Requires credentials through environment variables and never prints a password.
 * 3. Enforces 12+ character complexity (uppercase, lowercase, number, symbol).
 * 4. Zero school memberships (strictly separated platform control plane).
 * 5. Logs audit fingerprint to console and aborts subsequent bootstrap runs.
 */

// Resolve from this repository directly so the root-level CLI works even when
// the workspace package is linked only inside individual app workspaces.
import { createRuntimeDatabaseClient } from '../packages/db/src/client.js';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('Set DATABASE_URL to the approved production database before bootstrapping.');
const prisma = createRuntimeDatabaseClient(databaseUrl);

function validatePasswordComplexity(pwd: string): boolean {
  if (pwd.length < 12) return false;
  const hasUpper = /[A-Z]/.test(pwd);
  const hasLower = /[a-z]/.test(pwd);
  const hasDigit = /[0-9]/.test(pwd);
  const hasSpecial = /[^A-Za-z0-9]/.test(pwd);
  return hasUpper && hasLower && hasDigit && hasSpecial;
}

async function checkDatabaseConnection() {
  const rows = await prisma.$queryRawUnsafe<Array<{ ok: number }>>('SELECT 1 AS ok');
  if (Number(rows[0]?.ok) !== 1) throw new Error('Database connection check returned an unexpected result.');
  console.log('Production database connection verified.');
}

export async function bootstrapSuperAdmin() {
  console.log('=================================================================');
  console.log(' PLATFORM INITIALIZATION: SUPER ADMIN BOOTSTRAP WIZARD');
  console.log('=================================================================');

  // 2. Read or generate credentials
  const email = (process.env.SUPERADMIN_EMAIL || 'superadmin@platform.internal').trim().toLowerCase();
  const rawPassword = process.env.SUPERADMIN_PASSWORD;
  if (!rawPassword || rawPassword.trim().length === 0) {
    console.error('\n[VALIDATION ERROR]: Set SUPERADMIN_PASSWORD through a secure environment variable or secret store.');
    process.exit(1);
  }

  // 3. Enforce complexity
  if (!validatePasswordComplexity(rawPassword)) {
    console.error(`\n[VALIDATION ERROR]: Provided SUPERADMIN_PASSWORD does not meet enterprise complexity requirements.`);
    console.error(`Must be at least 12 characters and contain uppercase, lowercase, numbers, and symbols.\n`);
    process.exit(1);
  }

  console.log(`\n[STEP 1/3] Hashing credentials with bcrypt (cost factor: 12)...`);
  const passwordHash = await bcrypt.hash(rawPassword, 12);

  console.log(`[STEP 2/3] Provisioning platform-level Super Admin identity...`);
  // `users` has FORCE ROW LEVEL SECURITY. Its owner can manage the table but
  // cannot bypass RLS, while the authenticated `postgres` session can bypass
  // RLS but lacks INSERT privilege. Temporarily grant that session INSERT from
  // the owner role inside this transaction, then revoke it before commit.
  // SELECT is already available to this session. If anything fails, PostgreSQL
  // rolls back the temporary grant too.
  const user = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL ROLE saas_migrator');
    await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(hashtext('school-saas-superadmin-bootstrap'))");
    await tx.$executeRawUnsafe('GRANT INSERT ON TABLE public.users TO postgres');
    await tx.$executeRawUnsafe('RESET ROLE');

    const existingAdmin = await tx.user.findFirst({ where: { isSaasAdmin: true } });
    if (existingAdmin) {
      throw new Error(`BOOTSTRAP_LOCKED: Super Admin already exists (${existingAdmin.email}).`);
    }

    const createdUser = await tx.user.create({
      data: {
        email,
        passwordHash,
        isSaasAdmin: true,
        isActive: true,
        mustChangePassword: true,
      },
    });

    await tx.$executeRawUnsafe('SET LOCAL ROLE saas_migrator');
    await tx.$executeRawUnsafe('REVOKE INSERT ON TABLE public.users FROM postgres');
    return createdUser;
  });

  const bootstrapHash = crypto
    .createHash('sha256')
    .update(`${user.id}:${user.email}:${Date.now()}:BOOTSTRAP_SUCCESS`)
    .digest('hex');

  console.log(`[STEP 3/3] Super Admin initialized successfully!`);
  console.log('-----------------------------------------------------------------');
  console.log(`Super Admin ID : ${user.id}`);
  console.log(`Email Address  : ${user.email}`);
  console.log(`Platform Role  : SAAS_SUPER_ADMIN (Platform-Level Only)`);
  console.log(`Audit Hash     : ${bootstrapHash}`);
  console.log('=================================================================\n');
}

const operation = process.argv.includes('--check-connection') ? checkDatabaseConnection : bootstrapSuperAdmin;

operation()
  .catch((err) => {
    console.error('Fatal bootstrap failure:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
