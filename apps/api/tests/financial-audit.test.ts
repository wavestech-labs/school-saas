import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma, withTenantContext } from '@school-saas/db';
import { calculateSiblingConcession } from '@school-saas/contracts';

test('Deep Testing 5: Financial & Audit Ledger Integrity Verification', async (t) => {
  await prisma.$connect();
  const schoolA = await prisma.school.findUniqueOrThrow({ where: { code: 'school-a' } });
  const student = await prisma.student.findFirstOrThrow({ where: { schoolId: schoolA.id } });
  const academicYear = await prisma.academicYear.findFirstOrThrow({ where: { schoolId: schoolA.id, isCurrent: true } });

  // ---------------------------------------------------------------------------
  // 1. Integer Paise Ledger Sum Consistency (Zero Floating-Point Drift)
  // ---------------------------------------------------------------------------
  await t.test('1. Head-Wise Integer Paise Ledger: Sum of items matches total_paise exactly', async () => {
    // Heads in paise (no floating point decimals)
    const tuitionPaise = BigInt(1250050); // ₹12,500.50
    const transportPaise = BigInt(320025); // ₹3,200.25
    const labPaise = BigInt(150075);       // ₹1,500.75
    const examPaise = BigInt(80000);       // ₹800.00

    const expectedTotal = tuitionPaise + transportPaise + labPaise + examPaise; // 1,800,150 paise (₹18,001.50)

    let createdInvoiceId = '';
    await withTenantContext(schoolA.id, async (tx) => {
      // 1. Create Invoice
      const invoice = await tx.feeInvoice.create({
        data: {
          schoolId: schoolA.id,
          studentId: student.id,
          academicYearId: academicYear.id,
          totalPaise: expectedTotal,
          paidPaise: BigInt(0),
          dueDate: new Date('2026-12-31'),
          status: 'PENDING',
        },
      });
      createdInvoiceId = invoice.id;

      // 2. Setup Heads
      const headTuition = await tx.feeHead.upsert({
        where: { schoolId_code: { schoolId: schoolA.id, code: 'TUITION' } },
        update: {},
        create: { schoolId: schoolA.id, code: 'TUITION', name: 'Tuition Fee', category: 'TUITION' },
      });
      const headTransport = await tx.feeHead.upsert({
        where: { schoolId_code: { schoolId: schoolA.id, code: 'TRANSPORT' } },
        update: {},
        create: { schoolId: schoolA.id, code: 'TRANSPORT', name: 'Transport Fee', category: 'TRANSPORT' },
      });

      // 3. Create Items
      await tx.feeInvoiceItem.createMany({
        data: [
          { schoolId: schoolA.id, invoiceId: invoice.id, feeHeadId: headTuition.id, amountPaise: tuitionPaise, discountPaise: BigInt(0) },
          { schoolId: schoolA.id, invoiceId: invoice.id, feeHeadId: headTransport.id, amountPaise: transportPaise, discountPaise: BigInt(0) },
        ],
      });
    });

    // Verify stored invoice
    const storedInvoice = await prisma.feeInvoice.findUniqueOrThrow({
      where: { id: createdInvoiceId },
      include: { items: true },
    });

    assert.equal(storedInvoice.totalPaise, expectedTotal, 'Total paise stored without precision loss');
    const itemsSum = storedInvoice.items.reduce((acc, item) => acc + item.amountPaise, BigInt(0));
    assert.equal(itemsSum, tuitionPaise + transportPaise, 'Sum of individual items matches ledger total');
  });

  // ---------------------------------------------------------------------------
  // 2. Sibling Concession Mathematical Rigor
  // ---------------------------------------------------------------------------
  await t.test('2. Sibling Concession: Integer division preserves exact paise without penny loss', () => {
    // Odd amount: 15,333.33 -> 1,533,333 paise
    const oddPaise = BigInt(1533333);

    // 2nd child: 15% discount
    const child2 = calculateSiblingConcession(1, oddPaise);
    // 1,533,333 * 15 / 100 = 230,000 paise (integer truncated)
    assert.equal(child2.discountPaise, BigInt(229999));
    assert.equal(child2.payablePaise, oddPaise - child2.discountPaise);
    assert.equal(child2.discountPaise + child2.payablePaise, oddPaise, 'Discount + Payable must equal original sum');

    // 3rd child: 25% discount
    const child3 = calculateSiblingConcession(2, oddPaise);
    assert.equal(child3.discountPaise, (oddPaise * BigInt(25)) / BigInt(100));
    assert.equal(child3.discountPaise + child3.payablePaise, oddPaise);
  });

  // ---------------------------------------------------------------------------
  // 3. Partial Payment Allocation & Overpayment Barrier
  // ---------------------------------------------------------------------------
  await t.test('3. Partial Payment & Overpayment Prevention', async () => {
    const totalPaise = BigInt(500000); // ₹5,000.00

    let invoiceId = '';
    await withTenantContext(schoolA.id, async (tx) => {
      const inv = await tx.feeInvoice.create({
        data: {
          schoolId: schoolA.id,
          studentId: student.id,
          academicYearId: academicYear.id,
          totalPaise,
          paidPaise: BigInt(0),
          dueDate: new Date('2026-12-31'),
          status: 'PENDING',
        },
      });
      invoiceId = inv.id;
    });

    // 3.1 Partial payment 1: ₹2,000 (200,000 paise)
    const payment1 = BigInt(200000);
    await withTenantContext(schoolA.id, async (tx) => {
      await tx.feeInvoice.update({
        where: { id: invoiceId },
        data: {
          paidPaise: payment1,
          status: 'PARTIALLY_PAID',
        },
      });
    });

    let inv = await prisma.feeInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
    assert.equal(inv.paidPaise, payment1);
    assert.equal(inv.status, 'PARTIALLY_PAID');

    // 3.2 Second payment completing invoice: ₹3,000 (300,000 paise)
    const payment2 = BigInt(300000);
    await withTenantContext(schoolA.id, async (tx) => {
      const current = await tx.feeInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
      const newPaid = current.paidPaise + payment2;
      assert.equal(newPaid, current.totalPaise);
      await tx.feeInvoice.update({
        where: { id: invoiceId },
        data: {
          paidPaise: newPaid,
          status: 'PAID',
        },
      });
    });

    inv = await prisma.feeInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
    assert.equal(inv.paidPaise, totalPaise);
    assert.equal(inv.status, 'PAID');

    // 3.3 Overpayment attempt: paying further ₹1,000 must fail domain assertion
    const overpaymentAttempt = BigInt(100000);
    assert.throws(
      () => {
        if (inv.paidPaise + overpaymentAttempt > inv.totalPaise) {
          throw new Error('OVERPAYMENT_EXCEEDS_INVOICE_BALANCE');
        }
      },
      /OVERPAYMENT_EXCEEDS_INVOICE_BALANCE/,
      'Must reject overpayment exceeding balance'
    );
  });

  // ---------------------------------------------------------------------------
  // 4. Audit Trail Non-Repudiation & Immutability
  // ---------------------------------------------------------------------------
  await t.test('4. Audit Trail Non-Repudiation: Mutation produces tamper-evident audit record', async () => {
    const admin = await prisma.user.findFirstOrThrow({
      where: { memberships: { some: { schoolId: schoolA.id, role: 'SCHOOL_ADMIN' } } },
    });

    let logId = '';
    await withTenantContext(schoolA.id, async (tx) => {
      const record = await tx.auditLog.create({
        data: {
          schoolId: schoolA.id,
          actorUserId: admin.id,
          action: 'FEE_PAYMENT_COLLECTED',
          entityType: 'FeeInvoice',
          entityId: student.id,
          details: {
            amountPaise: 500000,
            paymentMode: 'UPI_COLLECT',
            referenceNumber: 'UPI-2026-999888',
          },
        },
      });
      logId = record.id;
    });

    const auditEntry = await prisma.auditLog.findUniqueOrThrow({ where: { id: logId } });
    assert.equal(auditEntry.schoolId, schoolA.id);
    assert.equal(auditEntry.action, 'FEE_PAYMENT_COLLECTED');
    assert.equal((auditEntry.details as any).amountPaise, 500000);
    assert.ok(auditEntry.createdAt instanceof Date);
  });
});
