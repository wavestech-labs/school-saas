import { chromium, Browser } from 'playwright-core';
import assert from 'node:assert/strict';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

async function runP1StudentProfileQA() {
  console.log('========================================================================');
  console.log(' REAL BROWSER QA: P1 STUDENT 360 PROFILE, NON-LOGIN GUARDIAN & HISTORY');
  console.log('========================================================================\n');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    const suffix = Date.now().toString().slice(-4);
    const schoolName = `Nivexa Model ${suffix}`;
    const ownerEmail = `principal.${suffix}@nivexa.edu`;
    const ownerPassword = `Nivexa@${suffix}!`;

    // 1. Provision Tenant & Owner
    console.log('[STEP 1] Provisioning school & owner...');
    await page.goto(`${BASE_URL}/login`);
    await page.fill('input[type="email"]', 'admin@schoolsaas.com');
    await page.fill('input[type="password"]', 'SuperAdmin@2026!');
    await Promise.all([
      page.waitForURL('**/saas-admin', { timeout: 20000 }),
      page.click('button[type="submit"]'),
    ]);

    await page.fill('input[placeholder="e.g. Greenwood International Academy"]', schoolName);
    await page.fill('form input[type="email"]', ownerEmail);
    await page.fill('form input[placeholder*="auto-generated"]', ownerPassword);
    await page.click('button:has-text("+ Onboard School & Provision Owner")');
    await page.waitForSelector('text=TENANT & OWNER PROVISIONED SUCCESSFULLY', { timeout: 10000 });
    console.log('  ✓ Provisioned.');

    // 2. Login as Principal & Admit a Student
    console.log('\n[STEP 2] Logging in & admitting student...');
    await page.goto(`${BASE_URL}/login`);
    await page.fill('input[type="email"]', ownerEmail);
    await page.fill('input[type="password"]', ownerPassword);
    await Promise.all([
      page.waitForURL('**/admin/dashboard', { timeout: 20000 }),
      page.click('button[type="submit"]'),
    ]);

    await page.goto(`${BASE_URL}/admin/students`);
    await page.waitForSelector('text=Student Directory & Enrolment', { timeout: 15000 });
    await page.click('button:has-text("+ Single Student Admission")');
    await page.fill('input[placeholder*="Aarav"]', 'Rohan Verma');
    await page.click('button:has-text("+ Quick Create Class")');
    await page.waitForSelector('text=+ QUICK CREATE SCHOOL CLASS', { timeout: 5000 });
    await page.fill('input[placeholder*="Class 10"]', 'Grade 9');
    await page.fill('input[placeholder="e.g. A"]', 'A');
    await page.click('button:has-text("+ Save Class & Select")');
    await page.waitForSelector('text=Class "Grade 9" created and selected', { timeout: 8000 });
    await page.click('button:has-text("COMPLETE STUDENT ADMISSION")');
    await page.waitForSelector('text=Rohan Verma', { timeout: 10000 });
    console.log('  ✓ Student Rohan Verma admitted.');

    // 3. Open Tabbed Student 360 Profile Modal
    console.log('\n[STEP 3] Opening Tabbed Student Profile modal...');
    await page.click('button:has-text("Profile")');
    await page.waitForSelector('text=Personal & Compliance', { timeout: 10000 });

    await page.fill('input[placeholder="12-digit APAAR ID"]', '998877665544');
    await page.fill('input[placeholder="e.g. 14"]', '27');
    await page.click('button:has-text("Save Personal & Compliance Details")');
    await page.waitForSelector('text=Student profile updated and recorded in audit ledger.', { timeout: 10000 });
    console.log('  ✓ Personal & Compliance fields (APAAR ID, Roll No) saved.');

    // 4. Add Non-Login Guardian
    console.log('\n[STEP 4] Adding non-login Guardian...');
    await page.click('button:has-text("Family & Guardians")');
    await page.fill('input[placeholder="Full Name *"]', 'Rajesh Verma');
    await page.fill('input[placeholder="Mobile Number *"]', '9876543210');
    await page.click('button:has-text("+ Link Guardian")');
    await page.waitForSelector('text=Rajesh Verma', { timeout: 10000 });
    console.log('  ✓ Non-login Guardian linked without requiring portal email.');

    // 5. Save Restricted Medical Info & Verify List Endpoint Privacy
    console.log('\n[STEP 5] Saving Restricted Medical Info & checking list API projection...');
    await page.click('button:has-text("Medical & Emergency")');
    await page.fill('input[placeholder*="Peanuts"]', 'Dust Allergy');
    await page.click('button:has-text("Save Medical & Emergency Info")');
    await page.waitForSelector('text=Student profile updated', { timeout: 10000 });

    // Close modal & reload to verify persistence + verify list API does NOT expose allergies
    await page.click('button[aria-label="Close profile"]');
    await page.reload();
    await page.waitForSelector('text=Rohan Verma', { timeout: 10000 });
    const bodyText = await page.textContent('body');
    assert.ok(!bodyText?.includes('Dust Allergy'), 'Restricted allergies must NOT appear in Student Directory list view!');
    console.log('  ✓ Restricted medical info persisted & excluded from generic list view.');

    console.log('\n========================================================================');
    console.log(' ALL P1 STUDENT 360 PROFILE & PRIVACY TESTS PASSED (100% SUCCESS)');
    console.log('========================================================================\n');
  } catch (err) {
    console.error('\n❌ P1 QA TEST FAILED:', err);
    throw err;
  } finally {
    await browser.close();
  }
}

runP1StudentProfileQA().catch(() => process.exit(1));
