import { chromium } from 'playwright-core';
import assert from 'node:assert';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';
const SAAS_ADMIN_EMAIL = 'admin@schoolsaas.com';
const SAAS_ADMIN_PASS = 'SuperAdmin@2026!';

async function runSmartTeacherBindingQA() {
  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const ts = Date.now();
  const schoolName = `St. Xavier Smart Binding ${ts}`;
  const ownerEmail = `principal.${ts}@stxavier.edu`;
  const ownerPass = 'PrincipalPass@123!';
  const teacherEmail = `anita.${ts}@stxavier.edu`;

  console.log('\n========================================================================');
  console.log(' REAL BROWSER QA: SMART TEACHER BINDING, CLASS TEACHER & CREDENTIALS');
  console.log('========================================================================\n');

  try {
    // 1. Provision School & Principal
    console.log('[STEP 1] Provisioning school & Principal...');
    await page.goto(`${BASE_URL}/login`);
    await page.fill('input[type="email"]', SAAS_ADMIN_EMAIL);
    await page.fill('input[type="password"]', SAAS_ADMIN_PASS);
    await Promise.all([
      page.waitForURL('**/saas-admin', { timeout: 15000 }),
      page.click('button[type="submit"]'),
    ]);

    await page.fill('input[placeholder="e.g. Greenwood International Academy"]', schoolName);
    await page.fill('form input[type="email"]', ownerEmail);
    await page.fill('form input[placeholder*="auto-generated"]', ownerPass);
    await page.click('button:has-text("+ Onboard School & Provision Owner")');
    await page.waitForSelector('text=TENANT & OWNER PROVISIONED SUCCESSFULLY', { timeout: 10000 });
    console.log('  ✓ Provisioned.');

    // 2. Principal logs in & onboards teacher with Auto-Generated Temp Password
    console.log('\n[STEP 2] Onboarding Teacher & verifying Share Credentials Modal...');
    await page.goto(`${BASE_URL}/login`);
    await page.fill('input[type="email"]', ownerEmail);
    await page.fill('input[type="password"]', ownerPass);
    await Promise.all([
      page.waitForURL('**/admin/dashboard', { timeout: 15000 }),
      page.click('button[type="submit"]'),
    ]);

    await page.goto(`${BASE_URL}/admin/staff`);
    await page.waitForTimeout(600);
    const notifBtn = page.locator('#login-notification-modal button').first();
    if (await notifBtn.isVisible().catch(() => false)) await notifBtn.click();

    await page.fill('input[placeholder="e.g. Rajesh Kumar"]', 'Anita Sharma');
    await page.fill('input[placeholder="teacher@school.org"]', teacherEmail);
    await page.fill('input[placeholder="+91 9876543210"]', '+91 9811223344');
    await page.click('button:has-text("Auto-Generate")');
    await page.click('button:has-text("+ ONBOARD STAFF")');

    await page.waitForSelector('text=Share Staff Login Credentials', { timeout: 10000 });
    const modalText = await page.textContent('body');
    assert.ok(modalText?.includes(teacherEmail), 'Credentials modal must display teacher email');
    const tempPassword = await page.locator('strong.text-blue-700, strong.dark\\:text-blue-400').last().textContent();
    assert.ok(tempPassword && tempPassword.trim().length >= 8, 'Temporary password must be generated');
    await page.click('button:has-text("Copy Credentials")');
    await page.waitForSelector('text=Copied ✓', { timeout: 5000 });
    await page.locator('div.fixed button:has-text("✕")').click();
    console.log(`  ✓ Teacher onboarded & Credentials Share Modal verified (tempPass=${tempPassword?.trim()}).`);

    // 3. Create Grade 9 - A and Grade 9 - B
    console.log('\n[STEP 3] Creating Grade 9 - A and Grade 9 - B...');
    await page.goto(`${BASE_URL}/admin/students`);
    await page.click('button:has-text("+ Single Student Admission")');
    await page.click('button:has-text("+ Quick Create Class")');
    await page.waitForSelector('text=+ QUICK CREATE SCHOOL CLASS', { timeout: 5000 });
    await page.fill('input[placeholder*="Class 10"]', 'Grade 9');
    await page.fill('input[placeholder="e.g. A"]', 'A');
    await page.click('button:has-text("+ Save Class & Select")');
    await page.waitForSelector('text=Class "Grade 9" created and selected', { timeout: 8000 });

    await page.click('button:has-text("+ Add Sec")');
    await page.waitForSelector('text=+ ADD SECTION TO', { timeout: 5000 });
    await page.fill('input[placeholder="e.g. B"]', 'B');
    await page.click('button:has-text("+ Add Section & Select")');
    await page.waitForSelector('text=Section "B" added', { timeout: 8000 });
    console.log('  ✓ Grade 9 - A and Grade 9 - B created.');

    // 4. Smart Class Teacher Dropdown & Conflict Reassignment on /admin/staff/mapping
    console.log('\n[STEP 4] Testing Smart Class-Teacher Dropdown & Reassignment...');
    await page.goto(`${BASE_URL}/admin/staff/mapping`);
    await page.waitForSelector('#ct-teacher-select', { timeout: 10000 });

    const freeOptText = await page.locator('#ct-teacher-select option', { hasText: 'Anita Sharma' }).textContent();
    assert.ok(freeOptText?.includes('[FREE]'), `Expected [FREE] label for Anita Sharma, got: ${freeOptText}`);

    // Assign Anita Sharma to Grade 9 - A
    const secAVal = await page.locator('#ct-section-select option', { hasText: 'Grade 9 - A' }).getAttribute('value');
    const anitaVal = await page.locator('#ct-teacher-select option', { hasText: 'Anita Sharma' }).getAttribute('value');
    assert.ok(secAVal && anitaVal, 'Section A and Anita option values must exist');

    await page.selectOption('#ct-section-select', secAVal);
    await page.selectOption('#ct-teacher-select', anitaVal);
    await page.click('button:has-text("SAVE CLASS TEACHER")');
    await page.waitForSelector('text=Class Teacher assigned to section', { timeout: 10000 });

    // Switch to Grade 9 - B -> dropdown must show [CLASS TEACHER: Grade 9 - A] for Anita Sharma!
    const secBVal = await page.locator('#ct-section-select option', { hasText: 'Grade 9 - B' }).getAttribute('value');
    assert.ok(secBVal, 'Section B value must exist');
    await page.selectOption('#ct-section-select', secBVal);
    const assignedOptText = await page.locator('#ct-teacher-select option', { hasText: 'Anita Sharma' }).textContent();
    assert.ok(
      assignedOptText?.includes('[CLASS TEACHER: Grade 9 - A]'),
      `Expected [CLASS TEACHER: Grade 9 - A], got: ${assignedOptText}`
    );

    // Try assigning Anita Sharma to Grade 9 - B -> triggers conflict warning -> Confirm & Reassign Here
    await page.selectOption('#ct-teacher-select', anitaVal);
    await page.click('button:has-text("SAVE CLASS TEACHER")');
    await page.waitForSelector('text=Confirm & Reassign Here', { timeout: 10000 });
    await page.click('button:has-text("Confirm & Reassign Here")');
    await page.waitForSelector('text=Class Teacher assigned to section', { timeout: 10000 });
    console.log('  ✓ Smart [FREE] / [CLASS TEACHER: Grade 9 - A] dropdown & conflict reassignment verified.');

    // 5. Verify Staff Directory shows live Class Teacher: Grade 9 - B
    console.log('\n[STEP 5] Verifying live binding in Staff Directory...');
    await page.goto(`${BASE_URL}/admin/staff`);
    await page.waitForSelector('text=Class Teacher: Grade 9 - B', { timeout: 10000 });
    console.log('  ✓ Staff Directory displays live Class Teacher: Grade 9 - B.');

    // 6. Teacher logs in with temp password -> redirected to /profile?forcePasswordChange=1
    console.log('\n[STEP 6] Verifying Teacher first-login mustChangePassword prompt...');
    await page.goto(`${BASE_URL}/login`);
    await page.fill('input[type="email"]', teacherEmail);
    await page.fill('input[type="password"]', tempPassword!.trim());
    await Promise.all([
      page.waitForURL('**/profile?forcePasswordChange=1', { timeout: 15000 }),
      page.click('button[type="submit"]'),
    ]);
    await page.waitForSelector('text=administrator-issued temporary password', { timeout: 10000 });
    console.log('  ✓ Teacher redirected to /profile with temporary password security notice.');

    console.log('\n========================================================================');
    console.log(' ALL SMART TEACHER BINDING & CREDENTIAL TESTS PASSED (100%)');
    console.log('========================================================================\n');
  } finally {
    await browser.close();
  }
}

runSmartTeacherBindingQA().catch((err) => {
  console.error('\n❌ SMART TEACHER BINDING QA FAILED:', err);
  process.exit(1);
});
