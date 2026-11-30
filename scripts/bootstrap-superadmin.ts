/**
 * Production Super Admin Bootstrap CLI
 * Initializes exactly one initial platform-level Super Admin.
 * 
 * Rules:
 * 1. Fails closed if any Super Admin account already exists.
 * 2. Uses environment variables or generates a high-entropy 24-char cryptographic password.
 * 3. Enforces 12+ character complexity (uppercase, lowercase, number, symbol).
 * 4. Zero school memberships (strictly separated platform control plane).
 * 5. Logs audit fingerprint to console and aborts subsequent bootstrap runs.
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

const prisma = new PrismaClient();

function validatePasswordComplexity(pwd: string): boolean {
  if (pwd.length < 12) return false;
  const hasUpper = /[A-Z]/.test(pwd);
  const hasLower = /[a-z]/.test(pwd);
  const hasDigit = /[0-9]/.test(pwd);
  const hasSpecial = /[^A-Za-z0-9]/.test(pwd);
  return hasUpper && hasLower && hasDigit && hasSpecial;
}

export async function bootstrapSuperAdmin() {
  console.log('=================================================================');
  console.log(' PLATFORM INITIALIZATION: SUPER ADMIN BOOTSTRAP WIZARD');
  console.log('=================================================================');

  // 1. Guard against repeated bootstrap
  const existingAdmin = await prisma.user.findFirst({
    where: { isSaasAdmin: true },
  });

  if (existingAdmin) {
    console.error(`\n[BOOTSTRAP LOCKED]: Platform initialization has already been executed.`);
    console.error(`A Super Admin account exists with email: ${existingAdmin.email} (ID: ${existingAdmin.id})`);
    console.error(`Repeated bootstrap attempts are permanently rejected for platform security.\n`);
    process.exit(1);
  }

  // 2. Read or generate credentials
  const email = (process.env.SUPERADMIN_EMAIL || 'superadmin@platform.internal').trim().toLowerCase();
  let rawPassword = process.env.SUPERADMIN_PASSWORD;
  let isGenerated = false;

  if (!rawPassword || rawPassword.trim().length === 0) {
    // Generate high-entropy 24-character cryptographic credential
    const randomEntropy = crypto.randomBytes(16).toString('base64url');
    rawPassword = `Admin#${randomEntropy}!9`;
    isGenerated = true;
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
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      isSaasAdmin: true,
      isActive: true,
    },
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
  if (isGenerated) {
    console.log(`Generated Pass : ${rawPassword}`);
    console.log('-----------------------------------------------------------------');
    console.log('IMPORTANT: Store this generated password in your enterprise password manager');
    console.log('or AWS Secrets Manager immediately. It will NOT be shown again.');
  }
  console.log('=================================================================\n');
}

bootstrapSuperAdmin()
  .catch((err) => {
    console.error('Fatal bootstrap failure:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
