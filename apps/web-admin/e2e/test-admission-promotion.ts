import { chromium, Browser, Page } from 'playwright-core';
import assert from 'node:assert/strict';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

async function testAdmissionAndPromotion() {
  console.log('=================================================================');
  console.log(' VERIFYING ADMISSION, PRE-AUDIT IMPORT & PROMOTION IN CHROME');
  console.log('=================================================================');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page: Page = await context.newPage();

  page.on('dialog', async (dialog) => {
    console.log(`  [BROWSER DIALOG]: ${dialog.message()}`);
    await dialog.accept();
  });

  try {
    // 1. Authenticate as Super Admin
    console.log('\n[STEP 1] Logging in as Super Admin...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=SCHOOL MANAGEMENT ERP // AUTH GATEWAY');
    await page.fill('input[type="email"]', 'admin@schoolsaas.com');
    await page.fill('input[type="password"]', 'SuperAdmin@2026!');
    await page.click('button[type="submit"]');

    await page.waitForURL('**/saas-admin', { timeout: 15000 });
    console.log('  ✓ Authenticated and routed to /saas-admin.');

    // 2. Ensure school exists or create one
    const schoolRowCount = await page.locator('tbody tr').count();
    const noSchoolText = await page.locator('text=No schools registered yet').count();

    if (schoolRowCount === 0 || noSchoolText > 0) {
      console.log('  Onboarding initial school for testing...');
      await page.fill('input[required]', 'dps-central');
      await page.locator('form input').nth(1).fill('DPS Central Academy');
      await page.click('button:has-text("+ Onboard School")');
      await page.waitForSelector('text=DPS Central Academy', { timeout: 10000 });
      console.log('  ✓ Created test school: DPS Central Academy.');
    }

    // 3. Click Manage School ERP
    console.log('\n[STEP 2] Entering School ERP context...');
    await page.click('button:has-text("Manage School ERP →")');
    await page.waitForURL('**/admin/dashboard', { timeout: 10000 });
    console.log('  ✓ Successfully switched into School ERP Executive Dashboard.');

    // 4. Staff Onboarding
    console.log('\n[STEP 3] Testing Faculty / Staff Member Onboarding...');
    await page.locator('aside a:has-text("Staff Management")').click();
    await page.waitForURL('**/admin/staff', { timeout: 10000 });

    const staffEmail = `teacher_${Date.now().toString().slice(-4)}@dps.org`;
    await page.locator('input[placeholder*="teacher@school.org"]').fill(staffEmail);
    await page.locator('input[placeholder*="••••••••••••"]').fill('TeacherPass@2026!');
    await page.click('button:has-text("+ ONBOARD STAFF MEMBER")');
    await page.waitForSelector(`text=${staffEmail}`, { timeout: 8000 });
    console.log(`  ✓ Successfully onboarded staff member: ${staffEmail}`);

    // 5. Single Student Admission
    console.log('\n[STEP 4] Testing Single Student Admission Registration...');
    await page.locator('aside a:has-text("Student Directory")').click();
    await page.waitForURL('**/admin/students', { timeout: 10000 });

    await page.click('button:has-text("+ Single Student Admission")');
    await page.waitForSelector('text=Direct Student Admission & Enrollment Form', { timeout: 8000 });

    const admNo1 = `ADM-${Date.now().toString().slice(-4)}`;
    await page.locator('input[placeholder*="ADM-2026-001"]').fill(admNo1);
    await page.locator('input[placeholder*="Aarav Sharma"]').fill('Rohan Sharma');
    await page.locator('input[placeholder*="10-A"]').fill('10-A');
    await page.locator('input[placeholder*="guardian@example.com"]').fill('parent.rohan@example.com');
    await page.click('button:has-text("COMPLETE STUDENT ADMISSION")');

    await page.waitForSelector(`text=${admNo1}`, { timeout: 8000 });
    console.log(`  ✓ Single Student Admitted and confirmed in roster: ${admNo1} (Rohan Sharma, 10-A)`);

    // 6. Bulk Import with Pre-Verification & Duplicate Check
    console.log('\n[STEP 5] Testing Bulk Import Template & Pre-Audit Duplicate Detection...');
    await page.locator('aside a:has-text("CSV Bulk Import")').click();
    await page.waitForURL('**/admin/students/import', { timeout: 10000 });

    // Download template test
    const downloadPromise = page.waitForEvent('download');
    await page.click('button:has-text("Download Template (.CSV)")');
    const download = await downloadPromise;
    assert.ok(download.suggestedFilename().includes('.csv'), 'Should download .csv template');
    console.log(`  ✓ Native template download triggered: ${download.suggestedFilename()}`);

    // Paste CSV with 1 duplicate (admNo1) and 1 clean new student (admNo2)
    const admNo2 = `ADM-${(Date.now() + 1).toString().slice(-4)}`;
    const testCsv = `admissionNo,fullName,classSection\n${admNo1},Duplicate Rohan,10-A\n${admNo2},Pooja Verma,10-A\n`;
    await page.locator('textarea').fill(testCsv);

    // Run Pre-Verification Audit
    await page.click('button:has-text("1. RUN PRE-VERIFICATION AUDIT")');
    await page.waitForSelector('text=DUPLICATE IN DB', { timeout: 8000 });
    await page.waitForSelector('text=VERIFIED CLEAN', { timeout: 8000 });
    console.log('  ✓ Pre-Audit Engine detected DB duplicate and verified clean row!');

    // Commit only the clean verified record
    await page.click('button:has-text("2. COMMIT VERIFIED")');
    await page.waitForSelector('text=verified student records committed', { timeout: 8000 });
    console.log('  ✓ Clean verified record committed into database.');

    // 7. Bulk Promotion Process
    console.log('\n[STEP 6] Testing Bulk Class Promotion Process...');
    await page.locator('aside a:has-text("Class Promotion")').click();
    await page.waitForURL('**/admin/students/promote', { timeout: 10000 });
    await page.waitForSelector('text=Bulk Student Academic Promotion Engine', { timeout: 8000 });

    // Fill target class
    await page.locator('input[placeholder*="11-A"]').fill('11-A');

    // Click select passed students
    await page.click('button:has-text("Select Passed Students")');

    // Execute promotion
    await page.click('button:has-text("EXECUTE BULK PROMOTION")');
    await page.waitForSelector('text=Successfully promoted', { timeout: 10000 });
    console.log('  ✓ Bulk class promotion executed: students moved from 10-A to 11-A.');

    console.log('\n=================================================================');
    console.log(' ALL 3 PROCESSES VERIFIED IN GOOGLE CHROME WITH 100% SUCCESS!');
    console.log('=================================================================\n');
  } finally {
    await browser.close();
  }
}

testAdmissionAndPromotion().catch((err) => {
  console.error('[BROWSER VERIFICATION FAILED]:', err);
  process.exit(1);
});
