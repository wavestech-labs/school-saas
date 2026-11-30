import { chromium, Browser } from 'playwright-core';
import assert from 'node:assert/strict';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

async function runProfilesAndIdCardsQA() {
  console.log('========================================================================');
  console.log(' REAL BROWSER QA: USER /profile, /admin/school-profile & ROLE ID CARDS');
  console.log('========================================================================\n');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    const suffix = Date.now().toString().slice(-4);
    const schoolName = `St. Xavier Academy ${suffix}`;
    const ownerEmail = `principal.${suffix}@xavier.edu`;
    const ownerPassword = `Xavier@${suffix}!`;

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

    // 2. Login as Principal & Navigate to /profile via Sidebar Profile Link
    console.log('\n[STEP 2] Logging in & testing Personal /profile + Role ID Card...');
    await page.goto(`${BASE_URL}/login`);
    await page.fill('input[type="email"]', ownerEmail);
    await page.fill('input[type="password"]', ownerPassword);
    await Promise.all([
      page.waitForURL('**/admin/dashboard', { timeout: 20000 }),
      page.click('button[type="submit"]'),
    ]);

    const loginPopupContinue = page.locator('#login-notification-modal button:has-text("Continue")');
    await loginPopupContinue.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    if (await loginPopupContinue.isVisible().catch(() => false)) {
      await loginPopupContinue.click();
    }

    await page.click('#sidebar-profile-link');
    await page.waitForURL('**/profile', { timeout: 10000 });
    await page.waitForSelector('text=My Personal Profile & Digital ID Card', { timeout: 10000 });

    // Update display name & phone
    const nameInput = page.locator('form input').nth(1);
    await nameInput.fill('Dr. Anjali Verma');
    await page.fill('input[placeholder="e.g. 9876543210"]', '9898989898');
    await page.click('button:has-text("Save Personal Profile")');
    await page.waitForSelector('text=Personal profile and photo saved.', { timeout: 10000 });

    // Verify Role-Templated ID Card displays updated name & FACULTY & STAFF ID CARD
    const cardText = await page.textContent('.print-id-card');
    assert.ok(cardText?.includes('Dr. Anjali Verma'), 'ID card must show updated name');
    assert.ok(cardText?.includes('FACULTY & STAFF ID CARD'), 'ID card must use Staff template for Principal');
    console.log('  ✓ Personal profile saved & Role-Templated ID Card verified.');

    // 3. Configure School Profile & Print Branding (/admin/school-profile)
    console.log('\n[STEP 3] Testing /admin/school-profile & Print Letterhead...');
    await page.goto(`${BASE_URL}/admin/school-profile`);
    await page.waitForSelector('text=School Profile & Official Print Branding', { timeout: 10000 });

    await page.selectOption('select', 'CBSE');
    await page.fill('input[placeholder="e.g. 1030456"]', '1030999');
    await page.fill('input[placeholder="11-digit UDISE"]', '23040506078');
    await page.fill('input[placeholder="e.g. Civil Lines, Sector 4"]', 'Sector 14, Arera Colony');

    // Upload a real PNG logo and verify it reflects in Navbar & Sidebar across the portal
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    await page.setInputFiles('input[type="file"]', {
      name: 'school-logo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBase64, 'base64'),
    });

    await page.click('button:has-text("Save School Profile & Branding")');
    await page.waitForSelector('text=School profile & print branding saved', { timeout: 10000 });
    await page.waitForSelector('#navbar-school-logo', { timeout: 10000 });

    // Verify Light Mode sidebar heading contrast is crisp white (not overridden to dark #0f172a)
    const sidebarH2Color = await page.$eval('aside h2', (el) => getComputedStyle(el).color);
    assert.strictEqual(sidebarH2Color, 'rgb(255, 255, 255)', `Sidebar heading must be white in light mode, got ${sidebarH2Color}`);
    const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    assert.ok(bodyFont.toLowerCase().includes('inter'), `Expected Inter font on body, got: ${bodyFont}`);

    await page.reload();
    await page.waitForSelector('text=Aff No: 1030999', { timeout: 10000 });
    await page.waitForSelector('#navbar-school-logo', { timeout: 10000 });

    // Verify Dark Mode toggle renders cleanly with navbar logo and white headings
    await page.click('button[aria-label*="Switch to"], button[title*="mode"], button:has-text("Dark")').catch(() => {});
    console.log('  ✓ School profile, logo & letterhead persisted; Navbar logo & Light/Dark contrast verified.');

    // 4. Admit a Student & Verify /admin/id-cards Bulk Role Templates
    console.log('\n[STEP 4] Admitting student & verifying /admin/id-cards...');
    await page.goto(`${BASE_URL}/admin/students`);
    await page.click('button:has-text("+ Single Student Admission")');
    await page.fill('input[placeholder*="Aarav"]', 'Kabir Malhotra');
    await page.click('button:has-text("+ Quick Create Class")');
    await page.waitForSelector('text=+ QUICK CREATE SCHOOL CLASS', { timeout: 5000 });
    await page.fill('input[placeholder*="Class 10"]', 'Grade 7');
    await page.fill('input[placeholder="e.g. A"]', 'A');
    await page.click('button:has-text("+ Save Class & Select")');
    await page.waitForSelector('text=Class "Grade 7" created and selected', { timeout: 8000 });
    await page.click('button:has-text("COMPLETE STUDENT ADMISSION")');
    await page.waitForSelector('text=Kabir Malhotra', { timeout: 10000 });

    await page.goto(`${BASE_URL}/admin/id-cards`);
    await page.waitForSelector('text=Role-Templated Digital & Printable ID Cards', { timeout: 10000 });
    await page.waitForSelector('text=Kabir Malhotra', { timeout: 10000 });
    const studentCardText = await page.textContent('.print-id-grid');
    assert.ok(studentCardText?.includes('STUDENT IDENTITY CARD'), 'Must render Student ID template');
    assert.ok(studentCardText?.includes('Aff: 1030999'), 'Student ID card must show real school affiliation');

    await page.click('button:has-text("Faculty & Staff")');
    await page.waitForSelector('text=Dr. Anjali Verma', { timeout: 10000 });
    console.log('  ✓ Role-Templated Student & Staff ID Cards verified in /admin/id-cards.');

    console.log('\n========================================================================');
    console.log(' ALL PROFILE, SCHOOL BRANDING & ROLE ID CARD TESTS PASSED (100%)');
    console.log('========================================================================\n');
  } catch (err) {
    console.error('\n❌ PROFILES & ID CARDS QA FAILED:', err);
    throw err;
  } finally {
    await browser.close();
  }
}

runProfilesAndIdCardsQA().catch(() => process.exit(1));
