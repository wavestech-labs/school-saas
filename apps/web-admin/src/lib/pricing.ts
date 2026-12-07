export type BillingPeriod = 'MONTHLY' | 'YEARLY';

export interface PricingQuoteInput {
  schoolName: string;
  contactName: string;
  planName: string;
  studentCount: number;
  pricePerStudentPerMonth: number;
  billingPeriod: BillingPeriod;
  setupFee: number;
  discountPercent: number;
  taxPercent: number;
  trialDays: number;
  notes: string;
}

export interface PricingQuoteTotals {
  monthlyBase: number;
  planPrice: number;
  discountAmount: number;
  recurringPrice: number;
  setupFee: number;
  taxAmount: number;
  firstInvoiceTotal: number;
  monthlyEquivalent: number;
}

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const nonNegative = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;

export function calculatePricingQuote(input: PricingQuoteInput): PricingQuoteTotals {
  const students = Math.floor(nonNegative(input.studentCount));
  const pricePerStudent = nonNegative(input.pricePerStudentPerMonth);
  const setupFee = money(nonNegative(input.setupFee));
  const discountPercent = Math.min(100, nonNegative(input.discountPercent));
  const taxPercent = Math.min(100, nonNegative(input.taxPercent));
  const months = input.billingPeriod === 'YEARLY' ? 12 : 1;

  const monthlyBase = money(students * pricePerStudent);
  const planPrice = money(monthlyBase * months);
  const discountAmount = money(planPrice * discountPercent / 100);
  const recurringPrice = money(planPrice - discountAmount);
  const taxAmount = money((recurringPrice + setupFee) * taxPercent / 100);

  return {
    monthlyBase,
    planPrice,
    discountAmount,
    recurringPrice,
    setupFee,
    taxAmount,
    firstInvoiceTotal: money(recurringPrice + setupFee + taxAmount),
    monthlyEquivalent: input.billingPeriod === 'YEARLY' ? money(recurringPrice / 12) : recurringPrice,
  };
}

export function buildPricingQuoteMessage(input: PricingQuoteInput, totals: PricingQuoteTotals): string {
  const periodLabel = input.billingPeriod === 'YEARLY' ? 'year' : 'month';
  const perStudentPrice = formatRupees(nonNegative(input.pricePerStudentPerMonth));
  const lines = [
    input.contactName.trim() ? `Hello ${input.contactName.trim()},` : '',
    `WavesEdu offer for ${input.schoolName.trim() || 'your school'}`,
    input.planName.trim() ? `Plan: ${input.planName.trim()}` : '',
    `Students covered: ${Math.floor(nonNegative(input.studentCount)).toLocaleString('en-IN')}`,
    `Per-student price: ${perStudentPrice} per month`,
    `Price: ${formatRupees(totals.recurringPrice)} per ${periodLabel}`,
    input.billingPeriod === 'YEARLY' ? `Monthly equivalent: ${formatRupees(totals.monthlyEquivalent)}` : '',
    `Free trial: ${Math.floor(nonNegative(input.trialDays))} days`,
    `One-time setup/custom work: ${formatRupees(totals.setupFee)}`,
    totals.discountAmount > 0 ? `Discount: ${formatRupees(totals.discountAmount)}` : '',
    totals.taxAmount > 0 ? `Tax: ${formatRupees(totals.taxAmount)}` : 'Tax is not included.',
    `First invoice total: ${formatRupees(totals.firstInvoiceTotal)}`,
    'Paid subscription starts after the free trial.',
    input.notes.trim() ? `Notes: ${input.notes.trim()}` : '',
    'Please reply if you would like to start the trial.',
  ];
  return lines.filter(Boolean).join('\n');
}

export function formatRupees(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(nonNegative(amount));
}

export function buildWhatsAppQuoteUrl(phone: string, message: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;
  const url = new URL(`https://wa.me/${digits}`);
  url.searchParams.set('text', message);
  return url.toString();
}

export function buildEmailQuoteUrl(email: string, schoolName: string, message: string): string | null {
  const recipient = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) return null;
  const subject = `WavesEdu school ERP offer${schoolName.trim() ? ` for ${schoolName.trim()}` : ''}`;
  return `mailto:${encodeURIComponent(recipient).replace(/%40/gi, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}
