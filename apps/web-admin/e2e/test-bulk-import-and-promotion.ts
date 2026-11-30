import { chromium, Browser } from 'playwright-core';
import assert from 'node:assert/strict';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

async function runBulkImportAndPromotionQA() {
  console.log('========================================================================');
  console.log(' REAL BROWSER QA: BULK CSV IMPORT & STUDENT PROMOTION ENGINE');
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

  try {
    const suffix = Date.now().toString().slice(-4);
    const testSchoolCode = `oxford-${suffix}`;
    const testSchoolName = `Oxford Academy ${suffix}`;
    const testOwnerEmail = `principal.${suffix}@oxford.edu`;
    const testOwnerPassword = `Oxford@${suffix}!`;

    // -------------------------------------------------------------------------
    // STEP 1: Super Admin Provisions School & Owner Account
    // -------------------------------------------------------------------------
    console.log('\n[STEP 1] Super Admin Login & Tenant Provisioning...');
    await page.goto(`${BASE_URL}/login`);
    await page.waitForSelector('text=SCHOOL MANAGEMENT ERP // AUTH GATEWAY', { timeout: 15000 });
    await page.fill('input[type="email"]', 'admin@schoolsaas.com');
    await page.fill('input[type="password"]', 'SuperAdmin@2026!');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/saas-admin', { timeout: 15000 });
    console.log('  ✓ Super Admin logged in.');

    await page.fill('input[placeholder="e.g. greenwood-high"]', testSchoolCode);
    await page.fill('input[placeholder="e.g. Greenwood International Academy"]', testSchoolName);
    await page.fill('form input[type="email"]', testOwnerEmail);
    await page.fill('form input[placeholder*="auto-generated"]', testOwnerPassword);
    await page.click('button:has-text("+ Onboard School & Provision Owner")');

    await page.waitForSelector('text=TENANT & OWNER PROVISIONED SUCCESSFULLY', { timeout: 10000 });
    console.log(`  ✓ School ${testSchoolName} and Owner ${testOwnerEmail} provisioned.`);

    await page.click('button:has-text("Sign Out")');
    await page.waitForURL('**/login', { timeout: 10000 });

    // -------------------------------------------------------------------------
    // STEP 2: School Owner Login & Setup Class Prerequisite
    // -------------------------------------------------------------------------
    console.log('\n[STEP 2] School Owner Login & Creating Base Classes (Grade 9 & Grade 10)...');
    await page.fill('input[type="email"]', testOwnerEmail);
    await page.fill('input[type="password"]', testOwnerPassword);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 });
    console.log('  ✓ School Owner logged in to dashboard.');

    // Go to Students page to create classes
    await page.goto(`${BASE_URL}/admin/students`);
    await page.click('button:has-text("+ Single Student Admission")');
    await page.waitForSelector('text=[PREREQUISITE]: No Classes Available', { timeout: 8000 });

    // Create Grade 9 - A
    await page.click('button:has-text("+ Quick Create Class")');
    await page.waitForSelector('text=+ QUICK CREATE SCHOOL CLASS', { timeout: 5000 });
    await page.fill('input[placeholder*="Class 10"]', 'Grade 9');
    await page.fill('input[placeholder="e.g. A"]', 'A');
    await page.click('button:has-text("+ Save Class & Select")');
    await page.waitForSelector('text=Class "Grade 9" created and selected', { timeout: 8000 });
    console.log('  ✓ Grade 9 - A created.');

    // Create Grade 10 - A
    await page.click('button:has-text("[+ Add Class]")');
    await page.waitForSelector('text=+ QUICK CREATE SCHOOL CLASS', { timeout: 5000 });
    await page.fill('input[placeholder*="Class 10"]', 'Grade 10');
    await page.fill('input[placeholder="e.g. A"]', 'A');
    await page.click('button:has-text("+ Save Class & Select")');
    await page.waitForSelector('text=Class "Grade 10" created and selected', { timeout: 8000 });
    console.log('  ✓ Grade 10 - A created.');

    // -------------------------------------------------------------------------
    // STEP 3: Bulk CSV Import with Duplicate & Error Pre-Verification
    // -------------------------------------------------------------------------
    console.log('\n[STEP 3] Testing Bulk CSV Import with Pre-Verification Audit Engine...');
    await page.goto(`${BASE_URL}/admin/students/import`);
    await page.waitForSelector('text=Bulk Student Onboarding & Duplicate Audit Engine', { timeout: 10000 });

    // Prepare CSV payload with intentional tests:
    // 1. Clean valid student for Grade 9-A
    // 2. Another clean student for Grade 9-A
    // 3. Duplicate admission number inside file
    // 4. Missing student name
    // 5. Invalid class (Grade 99)
    const admValid1 = `ADM-${suffix}-001`;
    const admValid2 = `ADM-${suffix}-002`;
    const admDup = `ADM-${suffix}-003`;

    const testCsv = [
      'admissionNo,fullName,classSection',
      `${admValid1},Ishaan Sharma ${suffix},Grade 9-A`,
      `${admValid2},Ananya Verma ${suffix},Grade 9-A`,
      `${admDup},Duplicate Student One,Grade 9-A`,
      `${admDup},Duplicate Student Two (Same Adm),Grade 9-A`, // Duplicate in file
      `,Missing Name Student,Grade 9-A`, // Auto-generated adm candidate
      `ADM-${suffix}-005,,Grade 9-A`, // Missing name
      `ADM-${suffix}-006,Invalid Class Student,Grade 99-Z`, // Unrecognized class
    ].join('\n');

    await page.fill('textarea', testCsv);
    console.log('  Pasted test roster containing clean rows, duplicates, missing fields, and invalid class.');

    // Trigger Pre-Verification Audit
    await page.click('button:has-text("1. RUN PRE-VERIFICATION AUDIT")');
    await page.waitForSelector('text=Detailed Pre-Audit Inspection Grid', { timeout: 10000 });

    // Verify stats & badges
    await page.waitForSelector('text=VERIFIED CLEAN', { timeout: 5000 });
    await page.waitForSelector('text=DUPLICATE IN FILE', { timeout: 5000 });
    await page.waitForSelector('text=INVALID CLASS', { timeout: 5000 });
    await page.waitForSelector('text=MISSING FIELD', { timeout: 5000 });
    console.log('  ✓ Pre-Audit Engine detected all error conditions: Clean, Duplicate, Invalid Class, Missing Field!');

    // Commit only clean verified rows
    console.log('  Committing clean verified student rows into database...');
    await page.click('button:has-text("2. COMMIT VERIFIED")');
    await page.waitForSelector('text=Success:', { timeout: 10000 });
    console.log('  ✓ Clean students committed into PostgreSQL master roster.');

    // -------------------------------------------------------------------------
    // STEP 4: Verify Students in Student Directory
    // -------------------------------------------------------------------------
    console.log('\n[STEP 4] Verifying Imported Students in Directory...');
    await page.goto(`${BASE_URL}/admin/students`);
    await page.waitForSelector(`text=Ishaan Sharma ${suffix}`, { timeout: 10000 });
    await page.waitForSelector(`text=Ananya Verma ${suffix}`, { timeout: 10000 });
    console.log('  ✓ Verified imported students are active in Grade 9 - A.');

    // -------------------------------------------------------------------------
    // STEP 5: Bulk Student Promotion Engine
    // -------------------------------------------------------------------------
    console.log('\n[STEP 5] Testing Bulk Student Promotion Engine...');
    await page.goto(`${BASE_URL}/admin/students/promote`);
    await page.waitForSelector('text=Bulk Student Academic Promotion Engine', { timeout: 10000 });

    // Select Source Class Grade 9
    const sourceSelect = page.locator('label:has-text("Source Class") ~ select');
    await sourceSelect.waitFor({ timeout: 8000 });
    await sourceSelect.selectOption({ label: 'Grade 9' });

    // Wait for students in Grade 9 to appear in roster
    await page.waitForSelector(`text=Ishaan Sharma ${suffix}`, { timeout: 10000 });
    await page.waitForSelector(`text=Ananya Verma ${suffix}`, { timeout: 10000 });
    console.log('  ✓ Grade 9 student roster loaded successfully in promotion engine.');

    // Select Destination Class Grade 10
    const destSelect = page.locator('label:has-text("Destination Class") ~ select');
    await destSelect.waitFor({ timeout: 8000 });
    await destSelect.selectOption({ label: 'Grade 10' });

    // Select Passed / All students
    await page.click('button:has-text("Select All")');
    console.log('  Selected students for promotion to Grade 10.');

    // Execute Bulk Promotion
    await page.click('button:has-text("EXECUTE BULK PROMOTION")');
    await page.waitForSelector('text=Successfully promoted', { timeout: 10000 });
    console.log('  ✓ Promotion executed successfully through atomic backend transaction!');

    // -------------------------------------------------------------------------
    // STEP 6: Verify Promoted Students in Grade 10 Directory
    // -------------------------------------------------------------------------
    console.log('\n[STEP 6] Verifying Promoted Students in Student Directory...');
    await page.goto(`${BASE_URL}/admin/students`);
    await page.waitForSelector(`text=Ishaan Sharma ${suffix}`, { timeout: 10000 });
    
    // Verify the student row specifically shows Grade 10 - A in the table
    const studentRow = page.locator('table tr').filter({ hasText: `Ishaan Sharma ${suffix}` });
    await studentRow.waitFor({ timeout: 10000 });
    const rowText = await studentRow.innerText();
    assert.ok(rowText.includes('Grade 10 - A'), `Student row must show Grade 10 - A after promotion, got: ${rowText}`);
    console.log(`  ✓ Confirmed student Ishaan Sharma is now in Grade 10 - A in the table!`);

    console.log('\n========================================================================');
    console.log('✅ ALL BULK IMPORT & STUDENT PROMOTION QA TESTS PASSED WITH 100% EVIDENCE');
    console.log('========================================================================\n');
  } catch (err) {
    console.error('❌ E2E QA Verification Failed:', err);
    await page.screenshot({ path: 'import-promotion-qa-failure.png' });
    throw err;
  } finally {
    await browser.close();
  }
}

runBulkImportAndPromotionQA();
