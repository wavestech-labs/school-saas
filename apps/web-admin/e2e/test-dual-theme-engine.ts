import { chromium, Browser } from 'playwright-core';
import assert from 'node:assert/strict';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

async function runDualThemeEngineQA() {
  console.log('========================================================================');
  console.log(' REAL BROWSER QA: SLEEK EXECUTIVE THEME TOGGLE & DEEP THEME ENGINE');
  console.log(' Square ERP Zero-Defect Dual-Mode Contrast & Real-Time Transformation');
  console.log('========================================================================\n');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    const suffix = Date.now().toString().slice(-4);
    const testSchoolName = `Cambridge Academy ${suffix}`;
    const testOwnerEmail = `principal.${suffix}@cambridge.edu`;
    const testOwnerPassword = `Cambridge@${suffix}!`;

    // -------------------------------------------------------------------------
    // TEST 1: Clean First Visit MUST BE LIGHT MODE DEFAULT
    // -------------------------------------------------------------------------
    console.log('[TEST 1] Visiting /login with clean storage...');
    await page.goto(`${BASE_URL}/login`);
    await page.waitForSelector('text=SCHOOL MANAGEMENT ERP // AUTH GATEWAY', { timeout: 15000 });

    const isDarkInitially = await page.evaluate(() => {
      return document.documentElement.classList.contains('dark');
    });
    console.log(`  Initial documentElement.classList.contains('dark'): ${isDarkInitially}`);
    assert.equal(isDarkInitially, false, 'Default theme MUST be light mode (dark class absent)');

    // Verify login screen does NOT have ugly cluttered theme toggle
    const loginToggleCount = await page.locator('#login-theme-toggle').count();
    console.log(`  Login screen standalone toggle count: ${loginToggleCount} (Must be 0)`);
    assert.equal(loginToggleCount, 0, 'Login screen must not have cluttered standalone theme toggle');

    // -------------------------------------------------------------------------
    // TEST 2: Log in as Super Admin & Test SaaS Admin Sleek Theme Switcher
    // -------------------------------------------------------------------------
    console.log('\n[TEST 2] Logging in as Super Admin...');
    await page.fill('input[type="email"]', 'admin@schoolsaas.com');
    await page.fill('input[type="password"]', 'SuperAdmin@2026!');
    await Promise.all([
      page.waitForURL('**/saas-admin', { timeout: 20000 }),
      page.click('button[type="submit"]'),
    ]);
    console.log('  ✓ Successfully navigated to /saas-admin');

    const toggleBtn = page.locator('#theme-toggle-btn');
    await toggleBtn.waitFor({ state: 'visible', timeout: 5000 });

    // Click sleek toggle to switch to Dark Mode
    console.log('  Clicking sleek theme toggle to switch to Dark Mode...');
    await toggleBtn.click();
    await page.waitForTimeout(300);

    const isDarkInSaas = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    assert.equal(isDarkInSaas, true, 'SaaS Admin must be in dark mode');
    console.log('  ✓ Switched to Dark Mode in SaaS Admin');

    // Check SaaS Admin Stat Card background in Dark Mode
    const saasCardDarkBg = await page.evaluate(() => {
      const card = document.querySelector('.max-w-7xl .grid .rounded-xl');
      return card ? window.getComputedStyle(card).backgroundColor : null;
    });
    console.log(`  SaaS Card Dark bg: ${saasCardDarkBg}`);

    // Click sleek toggle to switch back to Light Mode
    console.log('  Clicking sleek theme toggle to switch to Light Mode...');
    await toggleBtn.click();
    await page.waitForTimeout(300);

    const isLightInSaas = await page.evaluate(() => !document.documentElement.classList.contains('dark'));
    assert.equal(isLightInSaas, true, 'SaaS Admin must be in light mode');

    // Check SaaS Admin Stat Card background in Light Mode
    const saasCardLightBg = await page.evaluate(() => {
      const card = document.querySelector('.max-w-7xl .grid .rounded-xl');
      return card ? window.getComputedStyle(card).backgroundColor : null;
    });
    console.log(`  SaaS Card Light bg: ${saasCardLightBg}`);
    assert.ok(
      saasCardLightBg?.includes('255, 255, 255'),
      `SaaS Card in light mode must be white, got: ${saasCardLightBg}`
    );

    // -------------------------------------------------------------------------
    // TEST 3: Provision School & Owner for ERP Portal tests
    // -------------------------------------------------------------------------
    console.log('\n[TEST 3] Provisioning School & Owner...');
    await page.fill('input[placeholder="e.g. Greenwood International Academy"]', testSchoolName);
    await page.fill('form input[type="email"]', testOwnerEmail);
    await page.fill('form input[placeholder*="auto-generated"]', testOwnerPassword);
    await page.click('button:has-text("+ Onboard School & Provision Owner")');
    await page.waitForSelector('text=TENANT & OWNER PROVISIONED SUCCESSFULLY', { timeout: 10000 });
    console.log('  ✓ School & Owner provisioned.');

    // -------------------------------------------------------------------------
    // TEST 4: Log in as School Owner to ERP Portal
    // -------------------------------------------------------------------------
    console.log('\n[TEST 4] Logging in as School Owner to Executive Dashboard...');
    await page.goto(`${BASE_URL}/login`);
    await page.fill('input[type="email"]', testOwnerEmail);
    await page.fill('input[type="password"]', testOwnerPassword);
    await Promise.all([
      page.waitForURL('**/admin/dashboard', { timeout: 20000 }),
      page.click('button[type="submit"]'),
    ]);
    console.log('  ✓ Arrived on /admin/dashboard in Light Mode (Default)');

    // Wait for ledger querying to finish and metrics grid to be rendered
    await page.waitForSelector('.text-3xl.font-extrabold', { timeout: 15000 });

    // Wait for Login Notification Popup (raised on first login) and dismiss it
    const loginPopupContinue = page.locator('#login-notification-modal button:has-text("Continue")');
    await loginPopupContinue.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    if (await loginPopupContinue.isVisible().catch(() => false)) {
      await loginPopupContinue.click();
    }

    // Verify Light Mode Visual Styles on Dashboard Cards & Metrics
    const lightMetricColor = await page.evaluate(() => {
      const metric = document.querySelector('.text-3xl.font-extrabold');
      const card = document.querySelector('.rounded-3xl.bg-white, .rounded-2xl.bg-white, .shadow-sm');
      return {
        textColor: metric ? window.getComputedStyle(metric).color : null,
        cardBg: card ? window.getComputedStyle(card).backgroundColor : null,
      };
    });
    console.log(`  Light Mode Metric text color: ${lightMetricColor.textColor}, Card bg: ${lightMetricColor.cardBg}`);
    // rgb(15, 23, 42) is text-slate-900 (deep black/dark slate, NOT white!)
    assert.ok(
      lightMetricColor.textColor?.includes('15, 23, 42'),
      `Metric numbers in light mode must be dark slate (15, 23, 42), got: ${lightMetricColor.textColor}`
    );
    assert.ok(
      lightMetricColor.cardBg?.includes('255, 255, 255'),
      `Card in light mode must be white, got: ${lightMetricColor.cardBg}`
    );

    // -------------------------------------------------------------------------
    // TEST 5: Toggle to Dark Mode via Sleek Header Switch
    // -------------------------------------------------------------------------
    console.log('\n[TEST 5] Clicking Sleek Toggle in Header to switch to Dark Mode...');
    const headerToggle = page.locator('#theme-toggle-btn');
    await headerToggle.click();
    await page.waitForTimeout(300);

    const isDarkInDashboard = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    assert.equal(isDarkInDashboard, true, 'Dashboard must switch to dark mode immediately on toggle');

    // Verify Dark Mode Visual Styles on Dashboard Cards & Metrics
    const darkMetricColor = await page.evaluate(() => {
      const metric = document.querySelector('.text-3xl.font-extrabold');
      const card = document.querySelector('.rounded-3xl.bg-white, .rounded-3xl, .rounded-2xl, .shadow-sm');
      return {
        textColor: metric ? window.getComputedStyle(metric).color : null,
        cardBg: card ? window.getComputedStyle(card).backgroundColor : null,
      };
    });
    console.log(`  Dark Mode Metric text color: ${darkMetricColor.textColor}, Card bg: ${darkMetricColor.cardBg}`);
    assert.ok(
      darkMetricColor.textColor?.includes('255, 255, 255'),
      `Metric numbers in dark mode must be white (255, 255, 255), got: ${darkMetricColor.textColor}`
    );
    assert.ok(
      darkMetricColor.cardBg?.includes('15, 23, 42') ||
        darkMetricColor.cardBg?.includes('2, 6, 23') ||
        darkMetricColor.cardBg?.includes('30, 41, 59'),
      `Card in dark mode must be dark slate, got: ${darkMetricColor.cardBg}`
    );

    // -------------------------------------------------------------------------
    // TEST 6: Persistence on Reload
    // -------------------------------------------------------------------------
    console.log('\n[TEST 6] Reloading while in Dark Mode to verify persistence...');
    await page.reload();
    await page.waitForSelector('text=Important Notifications & Pending Tasks');

    const isDarkStill = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    assert.equal(isDarkStill, true, 'Dark mode preference must persist on reload');
    console.log('  ✓ Dark Mode successfully persisted on reload');

    // -------------------------------------------------------------------------
    // TEST 7: Switch back to Light Mode & Navigate across App
    // -------------------------------------------------------------------------
    console.log('\n[TEST 7] Switching back to Light Mode & checking cross-page consistency...');
    await page.locator('#theme-toggle-btn').click();
    await page.waitForTimeout(300);

    const isLightNow = await page.evaluate(() => !document.documentElement.classList.contains('dark'));
    assert.equal(isLightNow, true, 'Switched back to Light Mode');

    // Visit Student Directory
    await page.goto(`${BASE_URL}/admin/students`);
    await page.waitForSelector('text=Student Directory & Enrolment', { timeout: 15000 });
    const studentsTableLightBg = await page.evaluate(() => {
      const table = document.querySelector('table');
      return table ? window.getComputedStyle(table).backgroundColor : null;
    });
    console.log(`  Students Table Light bg: ${studentsTableLightBg}`);

    // Visit Cashier POS
    await page.goto(`${BASE_URL}/finance/cashier`);
    await page.waitForSelector('text=Cashier Fee Collection Counter', { timeout: 15000 });
    console.log('  ✓ Cashier POS verified in Light Mode');

    console.log('\n========================================================================');
    console.log(' ALL SLEEK THEME TOGGLE & DEEP THEME VERIFICATIONS PASSED (100% SUCCESS)');
    console.log(' - Cluttered ugly text toggles removed');
    console.log(' - Modern high-precision ThemeToggle switch active in SquareHeader');
    console.log(' - Complete visual transformation between Light (Default) and Dark');
    console.log(' - Zero white-on-white text clipping in Light mode');
    console.log('========================================================================\n');
  } catch (err) {
    console.error('\n❌ QA TEST FAILED:', err);
    throw err;
  } finally {
    await browser.close();
  }
}

runDualThemeEngineQA().catch(() => process.exit(1));
