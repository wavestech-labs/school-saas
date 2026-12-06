import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LoginRequestSchema,
  BulkAttendanceRequestSchema,
  FeeInvoiceItemSchema,
  AttendanceStatus,
  FeeInvoiceStatus,
} from '../src/index.js';

test('Contracts Validation Tests', async (t) => {
  await t.test('LoginRequestSchema validates valid email and password', () => {
    const valid = { email: 'teacher@school.com', password: 'Password@123' };
    const result = LoginRequestSchema.safeParse(valid);
    assert.equal(result.success, true);
  });

  await t.test('LoginRequestSchema rejects invalid email', () => {
    const invalid = { email: 'not-an-email', password: 'Password@123' };
    const result = LoginRequestSchema.safeParse(invalid);
    assert.equal(result.success, false);
  });

  await t.test('BulkAttendanceRequestSchema validates bulk payload', () => {
    const payload = {
      date: '2026-11-24',
      records: [
        { studentId: '11111111-1111-4111-8111-111111111111', status: AttendanceStatus.PRESENT },
        { studentId: '22222222-2222-4222-8222-222222222222', status: AttendanceStatus.ABSENT },
      ],
      idempotencyKey: 'idemp-bulk-test-01',
    };
    const result = BulkAttendanceRequestSchema.safeParse(payload);
    assert.equal(result.success, true);
  });

  await t.test('BulkAttendanceRequestSchema rejects invalid date format', () => {
    const invalid = {
      date: '24-11-2026', // wrong format
      records: [{ studentId: '11111111-1111-4111-8111-111111111111', status: AttendanceStatus.PRESENT }],
      idempotencyKey: 'idemp-bulk-test-01',
    };
    const result = BulkAttendanceRequestSchema.safeParse(invalid);
    assert.equal(result.success, false);
  });

  await t.test('FeeInvoiceItemSchema accepts stringified BigInt paise', () => {
    const invoice = {
      id: '33333333-3333-4333-8333-333333333333',
      studentId: '11111111-1111-4111-8111-111111111111',
      academicYearId: '44444444-4444-4444-8444-444444444444',
      totalPaise: '5000000',
      paidPaise: '2000000',
      dueDate: '2026-12-01',
      status: FeeInvoiceStatus.PARTIALLY_PAID,
    };
    const result = FeeInvoiceItemSchema.safeParse(invoice);
    assert.equal(result.success, true);
  });
});
