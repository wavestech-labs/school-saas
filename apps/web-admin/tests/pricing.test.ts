import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmailQuoteUrl,
  buildPricingQuoteMessage,
  buildWhatsAppQuoteUrl,
  calculatePricingQuote,
  type PricingQuoteInput,
} from '../src/lib/pricing.js';

const sample: PricingQuoteInput = {
  schoolName: 'Greenwood School',
  contactName: 'Principal',
  planName: 'Office ERP',
  studentCount: 1000,
  pricePerStudentPerMonth: 3,
  billingPeriod: 'YEARLY',
  setupFee: 10000,
  discountPercent: 0,
  taxPercent: 0,
  trialDays: 15,
  notes: '',
};

test('calculates the 1,000-student annual example and monthly equivalent', () => {
  assert.deepEqual(calculatePricingQuote(sample), {
    monthlyBase: 3000,
    planPrice: 36000,
    discountAmount: 0,
    recurringPrice: 36000,
    setupFee: 10000,
    taxAmount: 0,
    firstInvoiceTotal: 46000,
    monthlyEquivalent: 3000,
  });
});

test('applies discount and tax to plan plus setup, with bounded percentages', () => {
  const totals = calculatePricingQuote({
    ...sample,
    billingPeriod: 'MONTHLY',
    discountPercent: 10,
    taxPercent: 18,
  });
  assert.equal(totals.recurringPrice, 2700);
  assert.equal(totals.taxAmount, 2286);
  assert.equal(totals.firstInvoiceTotal, 14986);
  assert.equal(calculatePricingQuote({ ...sample, discountPercent: 120 }).discountAmount, 36000);
});

test('quote message includes 15-day trial, selected billing period, and total', () => {
  const message = buildPricingQuoteMessage(sample, calculatePricingQuote(sample));
  assert.match(message, /Free trial: 15 days/);
  assert.match(message, /Per-student price: ₹3\.00 per month/);
  assert.match(message, /Price: ₹36,000\.00 per year/);
  assert.match(message, /First invoice total: ₹46,000\.00/);
});

test('WhatsApp and email drafts are prefilled safely and reject invalid contacts', () => {
  const whatsAppUrl = buildWhatsAppQuoteUrl('+91 98765 43210', 'Hello school');
  assert.ok(whatsAppUrl);
  assert.equal(new URL(whatsAppUrl).pathname, '/919876543210');
  assert.equal(new URL(whatsAppUrl).searchParams.get('text'), 'Hello school');
  assert.equal(buildWhatsAppQuoteUrl('123', 'Hello'), null);

  const emailUrl = buildEmailQuoteUrl('principal@example.edu', 'Greenwood School', 'Offer details');
  assert.ok(emailUrl);
  assert.match(emailUrl, /^mailto:principal@example\.edu\?/);
  assert.equal(buildEmailQuoteUrl('bad-email', 'School', 'Offer'), null);
});
