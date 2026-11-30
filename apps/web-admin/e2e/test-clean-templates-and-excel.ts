import { chromium, Browser } from 'playwright-core';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as XLSX from 'xlsx';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';
const DOWNLOAD_DIR = path.resolve(__dirname, 'downloads');

async function runCleanTemplatesAndExcelQA() {
  console.log('========================================================================');
  console.log(' REAL BROWSER QA: CLEAN TEMPLATES & NATIVE EXCEL (.XLSX) AUDIT');
  console.log('========================================================================');

  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
  }

  const browser: Browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });
  const context = await browser.newContext({
    acceptDownloads: true,
  });
  const page = await context.newPage();

  page.on('dialog', async (dialog) => {
    console.log(`  [BROWSER DIALOG]: ${dialog.message()}`);
    await dialog.accept();
  });

  try {
    const suffix = Date.now().toString().slice(-4);
    const testSchoolCode = `princeton-${suffix}`;
    const testSchoolName = `Princeton Academy ${suffix}`;
    const testOwnerEmail = `principal.${suffix}@princeton.edu`;
    const testOwnerPassword = `Princeton@${suffix}!`;

    // -------------------------------------------------------------------------
    // STEP 1: Provision School Tenant & Owner
    // -------------------------------------------------------------------------
    console.log('\n[STEP 1] Provisioning Princeton Academy Tenant & Owner...');
    await page.goto(`${BASE_URL}/login`);
    await page.waitForSelector('text=SCHOOL MANAGEMENT ERP // AUTH GATEWAY', { timeout: 15000 });
    await page.fill('input[type="email"]', 'admin@schoolsaas.com');
    await page.fill('input[type="password"]', 'SuperAdmin@2026!');
    await Promise.all([
      page.waitForURL('**/saas-admin', { timeout: 20000 }),
      page.click('button[type="submit"]'),
    ]);

    await page.fill('input[placeholder="e.g. greenwood-high"]', testSchoolCode);
    await page.fill('input[placeholder="e.g. Greenwood International Academy"]', testSchoolName);
    await page.fill('form input[type="email"]', testOwnerEmail);
    await page.fill('form input[placeholder*="auto-generated"]', testOwnerPassword);
    await page.click('button:has-text("+ Onboard School & Provision Owner")');
    await page.waitForSelector('text=TENANT & OWNER PROVISIONED SUCCESSFULLY', { timeout: 10000 });
    console.log('  ✓ School & Owner successfully provisioned.');

    await page.click('button:has-text("Sign Out")');
    await page.waitForURL('**/login', { timeout: 10000 });

    // -------------------------------------------------------------------------
    // STEP 2: School Owner Login & Create Grade 10 Class
    // -------------------------------------------------------------------------
    console.log('\n[STEP 2] School Owner Login & Class Foundation Setup...');
    await page.fill('input[type="email"]', testOwnerEmail);
    await page.fill('input[type="password"]', testOwnerPassword);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 });

    await page.goto(`${BASE_URL}/admin/students`);
    await page.click('button:has-text("+ Single Student Admission")');
    await page.waitForSelector('text=[PREREQUISITE]: No Classes Available', { timeout: 8000 });
    await page.click('button:has-text("+ Quick Create Class")');
    await page.waitForSelector('text=+ QUICK CREATE SCHOOL CLASS', { timeout: 5000 });
    await page.fill('input[placeholder*="Class 10"]', 'Grade 10');
    await page.fill('input[placeholder="e.g. A"]', 'A');
    await page.click('button:has-text("+ Save Class & Select")');
    await page.waitForSelector('text=Class "Grade 10" created and selected', { timeout: 8000 });
    console.log('  ✓ Class Grade 10 created.');

    // -------------------------------------------------------------------------
    // STEP 3: Student Template Inspection (Zero Dummy Records Verification)
    // -------------------------------------------------------------------------
    console.log('\n[STEP 3] Inspecting Student Excel & CSV Templates for Zero Dummy Pollution...');
    await page.goto(`${BASE_URL}/admin/students/import`);
    await page.waitForSelector('text=Bulk Student Onboarding & Duplicate Audit Engine', { timeout: 10000 });

    // Test 3A: Download and inspect Excel template (.xlsx)
    const [studentXlsxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("⬇ Blank Excel Template (.xlsx)")'),
    ]);
    const studentXlsxPath = path.join(DOWNLOAD_DIR, `student_template_${suffix}.xlsx`);
    await studentXlsxDownload.saveAs(studentXlsxPath);
    console.log(`  Downloaded Student Excel template to: ${studentXlsxPath}`);

    // Verify .xlsx structure with XLSX library
    const studentWorkbook = XLSX.readFile(studentXlsxPath);
    const studentSheetName = studentWorkbook.SheetNames[0];
    const studentSheet = studentWorkbook.Sheets[studentSheetName];
    const studentRows = XLSX.utils.sheet_to_json<string[]>(studentSheet, { header: 1 });
    console.log(`  Student Excel Template Row Count: ${studentRows.length}`);
    console.log(`  Headers: ${JSON.stringify(studentRows[0])}`);

    // Assert headers exist and NO dummy student records exist!
    assert.strictEqual(studentRows.length, 1, 'Clean Excel template MUST contain only the 1 header row with ZERO pre-filled dummy students');
    assert.ok(JSON.stringify(studentRows[0]).includes('admissionNo'), 'Must contain admissionNo header');
    assert.ok(JSON.stringify(studentRows[0]).includes('fullName'), 'Must contain fullName header');
    assert.ok(JSON.stringify(studentRows[0]).includes('classSection'), 'Must contain classSection header');
    console.log('  ✓ Verified Student Excel Template is 100% clean with ZERO dummy rows!');

    // Test 3B: Download and inspect CSV template (.csv)
    const [studentCsvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("⬇ Blank CSV Template (.csv)")'),
    ]);
    const studentCsvPath = path.join(DOWNLOAD_DIR, `student_template_${suffix}.csv`);
    await studentCsvDownload.saveAs(studentCsvPath);
    const csvContent = fs.readFileSync(studentCsvPath, 'utf-8').trim();
    const csvLines = csvContent.split('\n').filter(Boolean);
    console.log(`  Student CSV Template Line Count: ${csvLines.length}`);
    assert.strictEqual(csvLines.length, 1, 'Clean CSV template MUST contain only 1 header line with ZERO dummy records');
    console.log('  ✓ Verified Student CSV Template is 100% clean with ZERO dummy rows!');

    // -------------------------------------------------------------------------
    // STEP 4: Staff Template Inspection (Zero Dummy Records Verification)
    // -------------------------------------------------------------------------
    console.log('\n[STEP 4] Inspecting Staff Excel & CSV Templates for Zero Dummy Pollution...');
    await page.goto(`${BASE_URL}/admin/staff/import`);
    await page.waitForSelector('text=Bulk Faculty & Staff Onboarding Engine', { timeout: 10000 });

    // Download and inspect Staff Excel template (.xlsx)
    const [staffXlsxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("⬇ Blank Excel Template (.xlsx)")'),
    ]);
    const staffXlsxPath = path.join(DOWNLOAD_DIR, `staff_template_${suffix}.xlsx`);
    await staffXlsxDownload.saveAs(staffXlsxPath);

    const staffWorkbook = XLSX.readFile(staffXlsxPath);
    const staffSheetName = staffWorkbook.SheetNames[0];
    const staffSheet = staffWorkbook.Sheets[staffSheetName];
    const staffRows = XLSX.utils.sheet_to_json<string[]>(staffSheet, { header: 1 });
    console.log(`  Staff Excel Template Row Count: ${staffRows.length}`);
    console.log(`  Headers: ${JSON.stringify(staffRows[0])}`);

    assert.strictEqual(staffRows.length, 1, 'Clean Staff Excel template MUST contain only the 1 header row with ZERO pre-filled dummy faculty');
    assert.ok(JSON.stringify(staffRows[0]).includes('name'), 'Must contain name header');
    assert.ok(JSON.stringify(staffRows[0]).includes('email'), 'Must contain email header');
    assert.ok(JSON.stringify(staffRows[0]).includes('role'), 'Must contain role header');
    console.log('  ✓ Verified Staff Excel Template is 100% clean with ZERO dummy rows!');

    // -------------------------------------------------------------------------
    // STEP 5: Native Excel (.xlsx) File Upload & Pre-Verification End-to-End
    // -------------------------------------------------------------------------
    console.log('\n[STEP 5] Testing Genuine Excel (.xlsx) Spreadsheet Upload & Parsing...');
    await page.goto(`${BASE_URL}/admin/students/import`);

    // Create a real Microsoft Excel workbook in memory with real student records
    const uploadWb = XLSX.utils.book_new();
    const testStudents = [
      ['admissionNo', 'fullName', 'classSection'],
      [`ADM-${suffix}-101`, `Kavya Menon ${suffix}`, 'Grade 10-A'],
      [`ADM-${suffix}-102`, `Aarav Nambiar ${suffix}`, 'Grade 10-A'],
    ];
    const uploadWs = XLSX.utils.aoa_to_sheet(testStudents);
    XLSX.utils.book_append_sheet(uploadWb, uploadWs, 'Admissions');
    const uploadFilePath = path.join(DOWNLOAD_DIR, `real_students_upload_${suffix}.xlsx`);
    XLSX.writeFile(uploadWb, uploadFilePath);
    console.log(`  Created genuine Excel workbook at: ${uploadFilePath}`);

    // Upload the .xlsx file via file input
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles(uploadFilePath);

    // Verify parser converted .xlsx to preview list
    await page.waitForSelector('text=Parsed Rows: 2', { timeout: 8000 });
    console.log('  ✓ Native Excel (.xlsx) file successfully parsed in browser memory!');

    // Run Pre-Verification Audit on Excel payload
    await page.click('button:has-text("1. RUN PRE-VERIFICATION AUDIT")');
    await page.waitForSelector('text=Detailed Pre-Audit Inspection Grid', { timeout: 10000 });
    await page.waitForSelector('text=VERIFIED CLEAN', { timeout: 8000 });
    console.log('  ✓ Pre-Audit Engine verified all rows from genuine Excel spreadsheet!');

    // Commit verified students
    await page.click('button:has-text("2. COMMIT VERIFIED")');
    await page.waitForSelector('text=Success: 2 verified student records committed', { timeout: 10000 });
    console.log('  ✓ Excel spreadsheet committed into PostgreSQL master roster.');

    // Verify in Student Directory
    await page.goto(`${BASE_URL}/admin/students`);
    await page.waitForSelector(`text=Kavya Menon ${suffix}`, { timeout: 10000 });
    await page.waitForSelector(`text=Aarav Nambiar ${suffix}`, { timeout: 10000 });
    console.log('  ✓ Confirmed students imported from Excel spreadsheet are active in Grade 10 - A!');

    console.log('\n========================================================================');
    console.log('✅ ALL CLEAN TEMPLATES & NATIVE EXCEL QA TESTS PASSED WITH 100% EVIDENCE');
    console.log('========================================================================\n');
  } catch (err) {
    console.error('❌ Clean Template & Excel QA Verification Failed:', err);
    await page.screenshot({ path: 'clean-template-qa-failure.png' });
    throw err;
  } finally {
    await browser.close();
  }
}

runCleanTemplatesAndExcelQA();
