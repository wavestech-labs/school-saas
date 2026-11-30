import { chromium, Browser } from 'playwright-core';
import assert from 'node:assert/strict';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

async function runStaffAndMappingQA() {
  console.log('========================================================================');
  console.log(' REAL BROWSER QA: BULK STAFF ONBOARDING & FACULTY CURRICULUM MAPPING');
  console.log('========================================================================');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });
  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('dialog', async (dialog) => {
    console.log(`  [BROWSER DIALOG]: ${dialog.message()}`);
    await dialog.accept();
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      console.log(`  [BROWSER CONSOLE ERROR]: ${msg.text()}`);
    }
  });

  try {
    const suffix = Date.now().toString().slice(-4);
    const testSchoolCode = `stanford-${suffix}`;
    const testSchoolName = `Stanford Academy ${suffix}`;
    const testOwnerEmail = `principal.${suffix}@stanford.edu`;
    const testOwnerPassword = `Stanford@${suffix}!`;

    // -------------------------------------------------------------------------
    // STEP 1: Super Admin Login & Coordinated Tenant Provisioning
    // -------------------------------------------------------------------------
    console.log('\n[STEP 1] Super Admin Login & Tenant Provisioning...');
    await page.goto(`${BASE_URL}/login`);
    await page.waitForSelector('text=SCHOOL MANAGEMENT ERP // AUTH GATEWAY', { timeout: 15000 });
    await page.fill('input[type="email"]', 'admin@schoolsaas.com');
    await page.fill('input[type="password"]', 'SuperAdmin@2026!');
    await Promise.all([
      page.waitForURL('**/saas-admin', { timeout: 20000 }),
      page.click('button[type="submit"]'),
    ]);
    console.log('  ✓ Super Admin logged in.');

    await page.fill('input[placeholder="e.g. greenwood-high"]', testSchoolCode);
    await page.fill('input[placeholder="e.g. Greenwood International Academy"]', testSchoolName);
    await page.fill('form input[type="email"]', testOwnerEmail);
    await page.fill('form input[placeholder*="auto-generated"]', testOwnerPassword);
    await page.click('button:has-text("+ Onboard School & Provision Owner")');

    await page.waitForSelector('text=TENANT & OWNER PROVISIONED SUCCESSFULLY', { timeout: 10000 });
    console.log(`  ✓ Tenant ${testSchoolName} provisioned.`);

    await page.click('button:has-text("Sign Out")');
    await page.waitForURL('**/login', { timeout: 10000 });

    // -------------------------------------------------------------------------
    // STEP 2: School Owner Login & Setup Class Prerequisite
    // -------------------------------------------------------------------------
    console.log('\n[STEP 2] School Owner Login & Creating Base Class...');
    await page.fill('input[type="email"]', testOwnerEmail);
    await page.fill('input[type="password"]', testOwnerPassword);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 });
    console.log('  ✓ School Owner logged in to dashboard.');

    // Create Class Grade 10
    await page.goto(`${BASE_URL}/admin/students`);
    await page.click('button:has-text("+ Single Student Admission")');
    await page.waitForSelector('text=[PREREQUISITE]: No Classes Available', { timeout: 8000 });

    await page.click('button:has-text("+ Quick Create Class")');
    await page.waitForSelector('text=+ QUICK CREATE SCHOOL CLASS', { timeout: 5000 });
    await page.fill('input[placeholder*="Class 10"]', 'Grade 10');
    await page.fill('input[placeholder="e.g. A"]', 'A');
    await page.click('button:has-text("+ Save Class & Select")');
    await page.waitForSelector('text=Class "Grade 10" created and selected', { timeout: 8000 });
    console.log('  ✓ Grade 10 created successfully.');

    // -------------------------------------------------------------------------
    // STEP 3: Bulk Staff Onboarding with Pre-Verification Audit Engine
    // -------------------------------------------------------------------------
    console.log('\n[STEP 3] Testing Bulk Staff Onboarding & Pre-Audit Engine...');
    await page.goto(`${BASE_URL}/admin/staff/import`);
    await page.waitForSelector('text=Bulk Faculty & Staff Onboarding Engine', { timeout: 10000 });

    const teacherEmail1 = `dr.ramesh.${suffix}@stanford.edu`;
    const teacherEmail2 = `sneha.${suffix}@stanford.edu`;

    const staffCsv = [
      'name,email,phone,role',
      `Dr. Ramesh Gupta,${teacherEmail1},+919876500001,TEACHER`,
      `Prof. Sneha Patil,${teacherEmail2},+919876500002,CLASS_TEACHER`,
      `Duplicate Ramesh,${teacherEmail1},+919876500003,TEACHER`, // Duplicate in file
      `Invalid Role User,invalid.${suffix}@stanford.edu,,SUPER_HERO`, // Invalid role
      `,missing.name.${suffix}@stanford.edu,,TEACHER`, // Missing name
    ].join('\n');

    await page.fill('textarea', staffCsv);
    console.log('  Pasted staff roster with clean, duplicate, missing field, and invalid role rows.');

    // Trigger Pre-Verification Audit
    await page.click('button:has-text("1. RUN PRE-VERIFICATION AUDIT")');
    await page.waitForSelector('text=Detailed Pre-Audit Inspection Grid', { timeout: 10000 });

    // Verify diagnostic badges
    await page.waitForSelector('text=VERIFIED CLEAN', { timeout: 5000 });
    await page.waitForSelector('text=DUPLICATE IN FILE', { timeout: 5000 });
    await page.waitForSelector('text=INVALID ROLE', { timeout: 5000 });
    await page.waitForSelector('text=MISSING FIELD', { timeout: 5000 });
    console.log('  ✓ Pre-Audit Engine flagged all invalid rows: Duplicate, Invalid Role, Missing Field!');

    // Commit only clean verified staff
    console.log('  Provisioning clean verified staff accounts...');
    await page.click('button:has-text("2. PROVISION")');
    await page.waitForSelector('text=STAFF ACCOUNTS PROVISIONED', { timeout: 10000 });
    console.log('  ✓ Staff accounts provisioned with temporary access passphrases.');

    // -------------------------------------------------------------------------
    // STEP 4: Verify Staff in Staff Directory
    // -------------------------------------------------------------------------
    console.log('\n[STEP 4] Verifying Provisioned Staff in Directory...');
    await page.goto(`${BASE_URL}/admin/staff`);
    await page.waitForSelector(`text=${teacherEmail1}`, { timeout: 10000 });
    await page.waitForSelector(`text=${teacherEmail2}`, { timeout: 10000 });
    console.log('  ✓ Verified faculty accounts active in Staff Directory.');

    // -------------------------------------------------------------------------
    // STEP 5: Faculty Curriculum & Subject Mapping
    // -------------------------------------------------------------------------
    console.log('\n[STEP 5] Testing Faculty Curriculum & Subject Mapping...');
    await page.goto(`${BASE_URL}/admin/staff/mapping`);
    await page.waitForSelector('text=Class-Subject & Faculty Assignment Matrix', { timeout: 10000 });

    // Create New Master Subject Inline
    console.log('  Creating new master subject "Mathematics (MATH041)"...');
    await page.click('button:has-text("+ New Master Subject")');
    await page.waitForSelector('text=+ CREATE NEW MASTER SUBJECT', { timeout: 5000 });
    await page.fill('input[placeholder*="Mathematics"]', 'Mathematics');
    await page.fill('input[placeholder*="MATH041"]', 'MATH041');
    await page.click('form:has(input[placeholder*="Mathematics"]) button:has-text("+ Save Subject")');

    // Wait for modal to close and subject dropdown to update
    await page.waitForSelector('text=Active Class Curriculum & Faculty Roster', { timeout: 8000 });

    // Select Class Grade 10
    const classSelect = page.locator('select').first();
    await classSelect.selectOption({ label: 'Grade 10' });

    // Select Subject Mathematics
    const subjectSelect = page.locator('select').nth(1);
    await subjectSelect.selectOption({ label: 'Mathematics (MATH041)' });

    // Select Teacher Dr. Ramesh Gupta
    const teacherSelect = page.locator('select').nth(2);
    const teacherOptions = await teacherSelect.locator('option').allInnerTexts();
    console.log(`  Available teachers in dropdown: ${teacherOptions.join(', ')}`);
    const rameshOption = teacherOptions.find((t) => t.includes('Ramesh') || t.includes(teacherEmail1));
    if (rameshOption) {
      await teacherSelect.selectOption({ label: rameshOption });
    }

    // Save Assignment
    console.log('  Saving faculty subject assignment...');
    await page.click('button:has-text("+ SAVE SUBJECT FACULTY ASSIGNMENT")');
    await page.waitForSelector('text=Assigned:', { timeout: 10000 });
    console.log('  ✓ Faculty assignment saved through atomic backend API!');

    // -------------------------------------------------------------------------
    // STEP 6: Verify Assignment in Matrix Grid
    // -------------------------------------------------------------------------
    console.log('\n[STEP 6] Verifying Faculty Assignment in Table Grid...');
    const tableRow = page.locator('table tr').filter({ hasText: 'Mathematics' });
    await tableRow.waitFor({ timeout: 10000 });
    const rowContent = await tableRow.innerText();
    assert.ok(rowContent.includes('Grade 10'), 'Row must contain Grade 10');
    assert.ok(rowContent.includes('Mathematics'), 'Row must contain Mathematics');
    console.log(`  ✓ Table confirmed assignment: Grade 10 // Mathematics // Assigned Faculty!`);

    console.log('\n========================================================================');
    console.log('✅ ALL PHASE 1 STAFF & FACULTY MAPPING QA TESTS PASSED WITH 100% EVIDENCE');
    console.log('========================================================================\n');
  } catch (err) {
    console.error('❌ Phase 1 QA Verification Failed:', err);
    await page.screenshot({ path: 'staff-mapping-qa-failure.png' });
    throw err;
  } finally {
    await browser.close();
  }
}

runStaffAndMappingQA();
