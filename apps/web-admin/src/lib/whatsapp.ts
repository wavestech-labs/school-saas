/**
 * Free (₹0/month), ban-safe WhatsApp share helpers using official `wa.me` deep links.
 * No third-party API, no Meta per-message charges, no unofficial bots.
 */

export function normalizeWhatsAppPhone(phone?: string | null, defaultCountryCode = '91'): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D+/g, '');
  if (digits.length === 10) return `${defaultCountryCode}${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export function buildWhatsAppShareUrl(message: string, phone?: string | null): string {
  const encodedText = encodeURIComponent(message);
  const normalized = normalizeWhatsAppPhone(phone);
  return normalized
    ? `https://wa.me/${normalized}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
}

export function buildAbsenceMessage(params: {
  schoolName?: string;
  studentName: string;
  date: string;
  className?: string;
}): string {
  const school = params.schoolName ? `[${params.schoolName}] ` : '';
  const classPart = params.className ? ` (${params.className})` : '';
  return `${school}Dear Parent, ${params.studentName}${classPart} was marked ABSENT on ${params.date}. Please contact the school if this was unexpected.`;
}

export function buildFeeReminderMessage(params: {
  schoolName?: string;
  studentName: string;
  invoiceNumber?: string;
  dueAmountRupees: string;
  dueDate?: string;
}): string {
  const school = params.schoolName ? `[${params.schoolName}] ` : '';
  const invoicePart = params.invoiceNumber ? ` (Invoice: ${params.invoiceNumber})` : '';
  const duePart = params.dueDate ? ` by ${params.dueDate}` : '';
  return `${school}Dear Parent, a fee balance of ₹${params.dueAmountRupees} is pending for ${params.studentName}${invoicePart}. Kindly clear the dues${duePart}. Thank you.`;
}

export function buildHomeworkGroupMessage(params: {
  schoolName?: string;
  className: string;
  date: string;
  subject: string;
  title: string;
  details?: string;
  dueDate?: string;
}): string {
  const lines = [
    params.schoolName ? `*${params.schoolName}* — Homework` : '*Homework Update*',
    `Class: ${params.className}`,
    `Date: ${params.date}`,
    `Subject: ${params.subject}`,
    `Task: ${params.title}`,
  ];
  if (params.details?.trim()) lines.push(`Details: ${params.details.trim()}`);
  if (params.dueDate?.trim()) lines.push(`Due Date: ${params.dueDate.trim()}`);
  return lines.join('\n');
}
