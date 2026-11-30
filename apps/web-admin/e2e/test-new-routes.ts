import { chromium, Browser, Page } from 'playwright-core';
import assert from 'node:assert/strict';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

async function testNewRoutes() {
  console.log('=================================================================');
  console.log(' TESTING NEW ROUTES IN CHROME: /admin/audit & /finance/structures');
  console.log('=================================================================');

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page: Page = await context.newPage();

  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    console.log(`[BROWSER ${msg.type()}]: ${msg.text()}`);
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  try {
    // 1. Authenticate as School Admin
    console.log('[STEP 1] Logging in as School Admin...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=SCHOOL MANAGEMENT ERP // AUTH GATEWAY');
    await page.waitForTimeout(1000);
    await page.fill('input[type="email"]', 'qa.admin.01@example.com');
    await page.fill('input[type="password"]', 'QAPassword@2026!');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 });
    console.log('  ✓ Authenticated and routed to /admin/dashboard.');

    // 2. Navigate to Audit Ledger
    console.log('[STEP 2] Navigating to /admin/audit...');
    await page.locator('aside a:has-text("Audit Ledger")').click();
    await page.waitForURL('**/admin/audit', { timeout: 10000 });
    await page.waitForSelector('text=Tamper-Evident System Audit Ledger', { timeout: 8000 });
    console.log('  ✓ Audit Ledger page loaded.');

    // Click "View JSON" on first audit row if available
    const viewJsonBtns = await page.locator('button:has-text("View JSON")').count();
    if (viewJsonBtns > 0) {
      await page.locator('button:has-text("View JSON")').first().click();
      await page.waitForSelector('text=AUDIT RECORD:', { timeout: 8000 });
      console.log('  ✓ Audit record JSON details modal opened.');
      await page.locator('button:has-text("Close")').click();
      console.log('  ✓ Audit details modal closed.');
    } else {
      console.log('  ✓ Empty state handled cleanly.');
    }

    // 3. Navigate to Fee Structures
    console.log('[STEP 3] Navigating to /finance/structures...');
    await page.locator('aside a:has-text("Fee Structures")').click();
    await page.waitForURL('**/finance/structures', { timeout: 10000 });
    await page.waitForSelector('text=Fee Structure & Component Configuration', { timeout: 8000 });
    console.log('  ✓ Fee Structures page loaded.');

    // Create a new fee head
    const testCode = `SPORTS_${Date.now().toString().slice(-4)}`;
    await page.locator('input[placeholder*="LAB_FEE"]').fill(testCode);
    await page.locator('input[placeholder*="Science Laboratory"]').fill('Annual Sports & Field Day Fee');
    await page.click('button:has-text("CREATE FEE HEAD")');

    await page.waitForSelector(`text=${testCode}`, { timeout: 8000 });
    console.log(`  ✓ Successfully created and verified new Fee Head: ${testCode}`);

    console.log('\n=================================================================');
    console.log(' ALL NEW ROUTES VERIFIED IN REAL GOOGLE CHROME 100%!');
    console.log('=================================================================\n');

    const unhandledErrors = consoleErrors.filter(
      (e) => !e.includes('401') && !e.includes('403') && !e.includes('404') && !e.includes('status of')
    );
    assert.equal(unhandledErrors.length, 0, `Unexpected errors: ${unhandledErrors.join(', ')}`);
  } finally {
    await browser.close();
  }
}

testNewRoutes().catch((err) => {
  console.error('[TEST FAILED]:', err);
  process.exit(1);
});
