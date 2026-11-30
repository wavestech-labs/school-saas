import { chromium, Browser } from 'playwright-core';
import assert from 'node:assert/strict';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

async function runNotificationsAndTasksQA() {
  console.log('========================================================================');
  console.log(' REAL BROWSER QA: NOTIFICATIONS, LOGIN POPUP, SIDE TOAST & NO WELCOME');
  console.log('========================================================================\n');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    const suffix = Date.now().toString().slice(-4);
    const schoolName = `Notify Academy ${suffix}`;
    const ownerEmail = `owner.${suffix}@notify.edu`;
    const ownerPassword = `Notify@${suffix}!`;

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

    // 2. Login as Owner -> Verify Login Popup & Welcome Removal
    console.log('\n[STEP 2] Logging in as Owner -> Checking Login Popup & No Welcome...');
    await page.goto(`${BASE_URL}/login`);
    await page.fill('input[type="email"]', ownerEmail);
    await page.fill('input[type="password"]', ownerPassword);
    await Promise.all([
      page.waitForURL('**/admin/dashboard', { timeout: 20000 }),
      page.click('button[type="submit"]'),
    ]);

    // Welcome element must be completely removed
    const welcomeCount = await page.locator('#welcome-executive-strip').count();
    assert.equal(welcomeCount, 0, 'Welcome element must be removed');
    console.log('  ✓ Welcome element removed (count = 0).');

    // Login popup must automatically appear with real pending tasks
    await page.waitForSelector('#login-notification-modal', { timeout: 10000 });
    const modalText = await page.textContent('#login-notification-modal');
    assert.ok(modalText?.includes('Classes & Sections Required'), `Login popup must show real pending tasks, got: ${modalText}`);
    console.log('  ✓ Login popup raised automatically with real pending tasks.');

    await page.click('#login-notification-modal button:has-text("Continue")');
    await page.waitForSelector('#login-notification-modal', { state: 'detached', timeout: 5000 });

    // 3. Verify Notification Icon on Navbar, Sidebar, and Dashboard Page
    console.log('\n[STEP 3] Verifying notification bell on Navbar, Sidebar, and Page...');
    const navbarBell = await page.locator('#navbar-notification-btn').isVisible();
    const sidebarBell = await page.locator('#sidebar-notification-btn').isVisible();
    const pageNotifCard = await page.locator('#page-notification-card').isVisible();
    assert.ok(navbarBell, 'Navbar notification bell must be visible');
    assert.ok(sidebarBell, 'Sidebar notification bell must be visible');
    assert.ok(pageNotifCard, 'Dashboard page notification card must be visible');
    console.log('  ✓ Notification icons verified on Navbar, Sidebar, and Page.');

    // Open Notification Drawer from Navbar
    await page.click('#navbar-notification-btn');
    await page.waitForSelector('#notification-center-drawer', { timeout: 5000 });
    await page.click('button[aria-label="Close notification center"]');
    console.log('  ✓ Notification Drawer opens and closes cleanly.');

    // 4. Trigger Real Event (Admit Student) -> Verify Side Toast Appears & Auto-Dismisses
    console.log('\n[STEP 4] Admitting student & verifying 5s Side Toast Popup...');
    await page.goto(`${BASE_URL}/admin/students`);
    await page.waitForSelector('text=Student Directory & Enrolment', { timeout: 15000 });
    await page.click('button:has-text("+ Single Student Admission")');
    await page.fill('input[placeholder*="Aarav"]', 'Meera Nair');
    await page.click('button:has-text("+ Quick Create Class")');
    await page.waitForSelector('text=+ QUICK CREATE SCHOOL CLASS', { timeout: 5000 });
    await page.fill('input[placeholder*="Class 10"]', 'Grade 8');
    await page.fill('input[placeholder="e.g. A"]', 'A');
    await page.click('button:has-text("+ Save Class & Select")');
    await page.waitForSelector('text=Class "Grade 8" created and selected', { timeout: 8000 });
    await page.click('button:has-text("COMPLETE STUDENT ADMISSION")');
    await page.waitForSelector('text=Meera Nair', { timeout: 10000 });

    // Wait up to 18s for the 15s background poll to pick up the new real notification and show #side-notification-toast
    await page.waitForSelector('#side-notification-toast', { timeout: 20000 });
    const toastText = await page.textContent('#side-notification-toast');
    assert.ok(toastText?.includes('New Student Admitted'), `Expected student admission toast, got: ${toastText}`);
    console.log('  ✓ Side Toast appeared automatically for real event: New Student Admitted.');

    // Verify auto-dismiss after ~5 seconds
    await page.waitForSelector('#side-notification-toast', { state: 'detached', timeout: 8000 });
    console.log('  ✓ Side Toast auto-dismissed cleanly after 5 seconds.');

    console.log('\n========================================================================');
    console.log(' ALL NOTIFICATIONS, LOGIN POPUP & SIDE TOAST TESTS PASSED (100%)');
    console.log('========================================================================\n');
  } catch (err) {
    console.error('\n❌ NOTIFICATIONS QA TEST FAILED:', err);
    throw err;
  } finally {
    await browser.close();
  }
}

runNotificationsAndTasksQA().catch(() => process.exit(1));
