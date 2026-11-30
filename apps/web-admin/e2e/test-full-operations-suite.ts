import { chromium, Browser } from 'playwright-core';
import assert from 'node:assert/strict';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

async function runFullOperationsSuite() {
  console.log('========================================================================');
  console.log(' REAL BROWSER QA: FULL SCHOOL OPERATIONS WORKFLOW SUITE');
  console.log(' (Fee Schedules, Invoicing, Cashier POS, Attendance, CBSE Marks)');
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
    const testSchoolCode = `stanford-${suffix}`;
    const testSchoolName = `Stanford Academy ${suffix}`;
    const testOwnerEmail = `principal.${suffix}@stanford.edu`;
    const testOwnerPassword = `Stanford@${suffix}!`;

    // -------------------------------------------------------------------------
    // STEP 1: Provision School Tenant & Owner
    // -------------------------------------------------------------------------
    console.log('\n[STEP 1] Provisioning Stanford Academy Tenant & Owner...');
    await page.goto(`${BASE_URL}/login`);
    await page.waitForSelector('text=SCHOOL MANAGEMENT ERP // AUTH GATEWAY', { timeout: 15000 });
    await page.fill('input[type="email"]', 'admin@schoolsaas.com');
    await page.fill('input[type="password"]', 'SuperAdmin@2026!');
    await Promise.all([
      page.waitForURL('**/saas-admin', { timeout: 20000 }),
      page.click('button[type="submit"]'),
    ]);

    await page.fill('input[placeholder="e.g. Greenwood International Academy"]', testSchoolName);
    await page.fill('form input[type="email"]', testOwnerEmail);
    await page.fill('form input[placeholder*="auto-generated"]', testOwnerPassword);
    await page.click('button:has-text("+ Onboard School & Provision Owner")');
    await page.waitForSelector('text=TENANT & OWNER PROVISIONED SUCCESSFULLY', { timeout: 10000 });
    console.log('  ✓ School & Owner successfully provisioned.');

    // -------------------------------------------------------------------------
    // STEP 2: School Owner Login & Setup Class + Subject Foundation
    // -------------------------------------------------------------------------
    console.log('\n[STEP 2] School Owner Login & Foundation Setup...');
    await page.goto(`${BASE_URL}/login`);
    await page.fill('input[type="email"]', testOwnerEmail);
    await page.fill('input[type="password"]', testOwnerPassword);
    await Promise.all([
      page.waitForURL('**/admin/dashboard', { timeout: 20000 }),
      page.click('button[type="submit"]'),
    ]);
    console.log('  ✓ School Owner logged in to Executive Dashboard.');

    // Create Class Grade 10
    await page.goto(`${BASE_URL}/admin/students`);
    await page.waitForTimeout(800);
    const notifModalBtn = page.locator('#login-notification-modal button').first();
    if (await notifModalBtn.isVisible().catch(() => false)) {
      await notifModalBtn.click();
    }
    await page.click('button:has-text("+ Single Student Admission")');
    await page.waitForSelector('text=[PREREQUISITE]: No Classes Available', { timeout: 8000 });

    await page.click('button:has-text("+ Quick Create Class")');
    await page.waitForSelector('text=+ QUICK CREATE SCHOOL CLASS', { timeout: 5000 });
    await page.fill('input[placeholder*="Class 10"]', 'Grade 10');
    await page.fill('input[placeholder="e.g. A"]', 'A');
    await page.click('button:has-text("+ Save Class & Select")');
    await page.waitForSelector('text=Class "Grade 10" created and selected', { timeout: 8000 });
    console.log('  ✓ Class Grade 10 created.');

    // Create Subject Mathematics
    await page.goto(`${BASE_URL}/admin/staff/mapping`);
    await page.waitForSelector('text=Class-Subject & Faculty Assignment Matrix', { timeout: 10000 });
    await page.click('button:has-text("+ New Master Subject")');
    await page.waitForSelector('text=+ CREATE NEW MASTER SUBJECT', { timeout: 5000 });
    await page.fill('input[placeholder*="Mathematics"]', 'Mathematics Standard');
    await page.click('form:has(input[placeholder*="Mathematics"]) button:has-text("+ Save Subject")');
    await page.waitForSelector('text=Subject created successfully', { timeout: 10000 });
    console.log('  ✓ Master Subject Mathematics Standard created.');

    // Import 2 Students into Grade 10
    const csvContent = `admissionNo,fullName,classSection\nSTU-${suffix}-1,Aditya Sharma,Grade 10 - A\nSTU-${suffix}-2,Ananya Patel,Grade 10 - A`;
    await page.goto(`${BASE_URL}/admin/students/import`);
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'students.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csvContent),
    });
    await page.waitForSelector('text=Parsed Rows: 2', { timeout: 8000 });
    await page.click('button:has-text("1. RUN PRE-VERIFICATION AUDIT")');
    await page.waitForSelector('text=Detailed Pre-Audit Inspection Grid', { timeout: 10000 });
    await page.waitForSelector('text=VERIFIED CLEAN', { timeout: 8000 });
    await page.click('button:has-text("2. COMMIT VERIFIED")');
    await page.waitForSelector('text=Success: 2 verified student records committed', { timeout: 10000 });
    console.log('  ✓ 2 Students admitted into Grade 10 - A.');

    // -------------------------------------------------------------------------
    // STEP 3: Configure Class Fee Schedule & Generate Invoices
    // -------------------------------------------------------------------------
    console.log('\n[STEP 3] Configuring Fee Schedules & Invoicing Engine...');
    await page.goto(`${BASE_URL}/finance/structures`);
    await page.waitForSelector('text=Fee Schedules & Invoicing Engine', { timeout: 10000 });

    // Map Grade 10 + TUITION fee schedule
    const classSelect = page.locator('select').first();
    await classSelect.selectOption({ label: 'Grade 10' });
    await page.fill('input[placeholder="e.g. 3500.00"]', '4500.00');
    await page.click('button:has-text("+ COMMIT SCHEDULE")');
    await page.waitForSelector('text=Class Fee Schedule mapped and committed successfully', { timeout: 10000 });
    console.log('  ✓ Fee Schedule committed: Grade 10 Tuition Fee = ₹4500.00/month.');

    // Generate Invoices
    await page.click('button:has-text("Batch Generate Invoices")');
    await page.waitForSelector('text=Batch Fee Invoice Generator', { timeout: 10000 });
    await page.click('button:has-text("⚡ GENERATE BATCH INVOICES")');
    await page.waitForSelector('text=Successfully generated 2 fee invoice(s)', { timeout: 10000 });
    console.log('  ✓ Invoices generated for all 2 enrolled students in Grade 10.');

    // -------------------------------------------------------------------------
    // STEP 4: Cashier Counter POS & Printable Receipt Verification
    // -------------------------------------------------------------------------
    console.log('\n[STEP 4] Testing Cashier Counter POS & Receipt Collection...');
    await page.goto(`${BASE_URL}/finance/cashier`);
    await page.waitForSelector('text=Cashier Fee Collection Counter', { timeout: 10000 });

    // Lookup Aditya Sharma
    await page.fill('input[placeholder*="A001"]', `STU-${suffix}-1`);
    await page.click('button:has-text("Find Student")');
    await page.waitForSelector('text=Aditya Sharma', { timeout: 10000 });
    await page.waitForSelector('text=Billed: ₹4500.00', { timeout: 10000 });
    console.log('  ✓ Student Aditya Sharma ledger found: Billed ₹4500.00.');

    // Collect ₹2500.00 via UPI
    await page.fill('input[type="number"]', '2500.00');
    const paymentModeSelect = page.locator('select').last();
    await paymentModeSelect.selectOption({ label: 'UPI / QR CODE' });
    await page.click('button:has-text("COLLECT PAYMENT")');
    await page.waitForSelector('text=OFFICIAL STUDENT FEE PAYMENT RECEIPT', { timeout: 10000 });

    // Verify printed receipt fields
    const receiptText = await page.textContent('.print-receipt-container');
    assert(receiptText?.includes('Aditya Sharma'), 'Receipt must display student name');
    assert(receiptText?.includes('₹2500.00'), 'Receipt must display collected amount ₹2500.00');
    assert(receiptText?.includes('₹2000.00'), 'Receipt must display remaining balance dues ₹2000.00');
    assert(receiptText?.includes('CRYPTOGRAPHIC RECEIPT AUDIT HASH'), 'Receipt must contain SHA-256 hash');
    console.log('  ✓ Payment collected. Tamper-evident receipt generated with accurate balance dues!');

    // -------------------------------------------------------------------------
    // STEP 5: Class Roll-Call Attendance
    // -------------------------------------------------------------------------
    console.log('\n[STEP 5] Testing Class Roll-Call Attendance...');
    await page.goto(`${BASE_URL}/teacher/attendance`);
    await page.waitForSelector('text=Class Daily Roll-Call Grid', { timeout: 10000 });
    await page.waitForSelector('text=Aditya Sharma', { timeout: 10000 });
    await page.waitForSelector('text=Ananya Patel', { timeout: 10000 });

    // Toggle Ananya Patel to ABSENT
    await page.locator('button:has-text("Abs")').nth(1).click();
    await page.click('button:has-text("SUBMIT ROLL-CALL")');
    await page.waitForSelector('text=Attendance saved: 2 records processed with zero deadlocks', { timeout: 10000 });
    await page.reload();
    await page.waitForSelector('text=LOADED SAVED ROLL-CALL', { timeout: 10000 });
    console.log('  ✓ Roll-call attendance submitted, reloaded, and verified in database.');

    // -------------------------------------------------------------------------
    // STEP 6: Exam Assessment Creation & Dynamic CBSE Marks Entry
    // -------------------------------------------------------------------------
    console.log('\n[STEP 6] Testing CBSE Exam Assessment & Grading Matrix...');
    await page.goto(`${BASE_URL}/teacher/marks`);
    await page.waitForSelector('text=Exam Marks & Grading Entry', { timeout: 10000 });

    // Quick create assessment
    await page.click('button:has-text("+ Create Assessment")');
    await page.waitForSelector('text=Quick Create Exam Assessment', { timeout: 10000 });

    // If Term 1 not yet created, initialize it
    const initTermBtn = page.locator('button:has-text("+ Initialize Term 1")');
    if (await initTermBtn.isVisible()) {
      await initTermBtn.click();
      await page.waitForTimeout(500);
    }

    await page.fill('input[placeholder*="Periodic Test 1"]', 'Mid-Term Theory Exam');
    await page.click('button:has-text("+ Commit Assessment")');
    await page.waitForSelector('text=created and selected', { timeout: 10000 });
    console.log('  ✓ Exam assessment created via inline dependency engine.');

    // Enter marks for students: Aditya = 92 (A1), Ananya = 74 (B1)
    const marksInputs = page.locator('table input[type="number"]');
    await marksInputs.nth(0).fill('92');
    await marksInputs.nth(1).fill('74');

    // Verify dynamic CBSE grade pills
    await page.waitForSelector('text=A1', { timeout: 5000 });
    await page.waitForSelector('text=B1', { timeout: 5000 });
    console.log('  ✓ Automatic CBSE Grades dynamically computed: 92% -> A1, 74% -> B1.');

    // Save marks sheet & verify saved marks reload without resetting to 0
    await page.click('button:has-text("SAVE MARKS SHEET")');
    await page.waitForSelector('text=student grades computed & upserted under tenant isolation', { timeout: 10000 });
    await page.reload();
    await page.waitForSelector('text=LOADED SAVED MARKS', { timeout: 10000 });
    const reloadedVal0 = await page.locator('table input[type="number"]').nth(0).inputValue();
    if (reloadedVal0 !== '92') {
      throw new Error(`Expected reloaded mark 92, got ${reloadedVal0}`);
    }
    console.log('  ✓ Marks sheet committed, reloaded, and verified without resetting to 0.');

    console.log('\n========================================================================');
    console.log('✅ ALL WORKFLOW SUITE OPERATIONS PASSED WITH 100% REAL BROWSER EVIDENCE');
    console.log('========================================================================');
  } finally {
    await browser.close();
  }
}

runFullOperationsSuite().catch((err) => {
  console.error('\n❌ QA TEST FAILED:', err);
  process.exit(1);
});
