import { chromium, Browser } from 'playwright-core';
import assert from 'node:assert/strict';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

async function runAutoAdmissionVerification() {
  console.log('=== REAL BROWSER QA: AUTO-GENERATED ADMISSION NUMBER VERIFICATION ===');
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
    // 1. Login as Super Admin
    console.log('[STEP 1] Logging in as Super Admin...');
    await page.goto(`${BASE_URL}/login`);
    await page.waitForSelector('text=SCHOOL MANAGEMENT ERP // AUTH GATEWAY', { timeout: 15000 });
    await page.fill('input[type="email"]', 'admin@schoolsaas.com');
    await page.fill('input[type="password"]', 'SuperAdmin@2026!');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/saas-admin', { timeout: 15000 });
    console.log('  ✓ Authenticated and reached SaaS Control Plane.');

    // 2. Select first school to manage
    console.log('[STEP 2] Entering School ERP context...');
    await page.waitForSelector('button:has-text("Manage School ERP →")', { timeout: 10000 });
    await page.click('button:has-text("Manage School ERP →")');
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 });
    console.log('  ✓ Tenant ERP context loaded.');

    // 3. Navigate to Student Directory
    console.log('[STEP 3] Opening Student Directory...');
    await page.locator('aside a:has-text("Student Directory")').click();
    await page.waitForURL('**/admin/students', { timeout: 10000 });
    await page.waitForSelector('text=Student Directory & Enrolment', { timeout: 10000 });

    // 4. Click Single Student Admission
    console.log('[STEP 4] Opening Single Student Admission Form...');
    await page.click('button:has-text("+ Single Student Admission")');
    await page.waitForSelector('text=Direct Student Admission & Enrollment Form', { timeout: 8000 });

    // 5. Verify auto-generated Admission Number
    console.log('[STEP 5] Verifying auto-generated Admission Number in field...');
    const admInput = page.locator('input[placeholder*="ADM-2026-0001"]');
    await page.waitForFunction(() => {
      const el = document.querySelector('input[placeholder*="ADM-2026-0001"]') as HTMLInputElement;
      return el && el.value.startsWith('ADM-');
    }, { timeout: 10000 });

    const autoAdm1 = await admInput.inputValue();
    console.log(`  ✓ Auto-generated Admission Number pre-populated: "${autoAdm1}"`);
    assert.ok(autoAdm1.startsWith('ADM-'), `Expected autoAdm to start with ADM-, got: ${autoAdm1}`);

    // 6. Complete admission using auto-generated ID
    console.log('[STEP 6] Submitting admission with auto-generated ID...');
    await page.locator('input[placeholder*="Aarav Sharma"]').fill('Kabir Joshi');
    await page.locator('input[placeholder*="10-A"]').fill('10-C');
    await page.click('button:has-text("COMPLETE STUDENT ADMISSION")');

    // Wait for success banner and confirmation in roster
    await page.waitForSelector(`text=${autoAdm1}`, { timeout: 10000 });
    console.log(`  ✓ Student Kabir Joshi successfully admitted with auto-generated ID: ${autoAdm1}`);

    // 7. Open Admission Form again to check sequential increment
    console.log('[STEP 7] Checking sequential increment on next admission...');
    await page.click('button:has-text("+ Single Student Admission")');
    await page.waitForFunction((prevVal) => {
      const el = document.querySelector('input[placeholder*="ADM-2026-0001"]') as HTMLInputElement;
      return el && el.value.startsWith('ADM-') && el.value !== prevVal;
    }, autoAdm1, { timeout: 10000 });

    const autoAdm2 = await admInput.inputValue();
    console.log(`  ✓ Next sequential auto-generated Admission Number: "${autoAdm2}"`);
    assert.notStrictEqual(autoAdm1, autoAdm2, 'Sequential admission numbers must be distinct');

    console.log('\n===============================================================');
    console.log('✅ ALL AUTO-GENERATION BROWSER TESTS PASSED 100% FACTUAL EVIDENCE');
    console.log('===============================================================\n');
  } catch (err) {
    console.error('❌ Browser Test Failed:', err);
    await page.screenshot({ path: 'auto-admission-failure.png' });
    throw err;
  } finally {
    await browser.close();
  }
}

runAutoAdmissionVerification();
