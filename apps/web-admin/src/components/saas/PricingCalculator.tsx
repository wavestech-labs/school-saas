'use client';

import { useEffect, useMemo, useState } from 'react';
import { Calculator, Copy, Mail, MessageCircle } from 'lucide-react';
import {
  buildEmailQuoteUrl,
  buildPricingQuoteMessage,
  buildWhatsAppQuoteUrl,
  calculatePricingQuote,
  formatRupees,
  type BillingPeriod,
  type PricingQuoteInput,
} from '@/lib/pricing';

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white';
const labelClass = 'mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300';

export function PricingCalculator({
  defaultPricePerStudent = 0,
  defaultSetupFee = 0,
  defaultTrialDays = 15,
}: { defaultPricePerStudent?: number; defaultSetupFee?: number; defaultTrialDays?: number }) {
  const [quote, setQuote] = useState<PricingQuoteInput>({
    schoolName: '',
    contactName: '',
    planName: 'School ERP',
    studentCount: 1000,
    pricePerStudentPerMonth: defaultPricePerStudent,
    billingPeriod: 'YEARLY',
    setupFee: 0,
    discountPercent: 0,
    taxPercent: 0,
    trialDays: defaultTrialDays,
    notes: '',
  });
  const [whatsApp, setWhatsApp] = useState('');
  const [email, setEmail] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    setQuote((current) => ({
      ...current,
      pricePerStudentPerMonth: defaultPricePerStudent,
      setupFee: defaultSetupFee,
      trialDays: defaultTrialDays,
    }));
  }, [defaultPricePerStudent, defaultSetupFee, defaultTrialDays]);

  const totals = useMemo(() => calculatePricingQuote(quote), [quote]);
  const message = useMemo(() => buildPricingQuoteMessage(quote, totals), [quote, totals]);

  const update = <K extends keyof PricingQuoteInput>(key: K, value: PricingQuoteInput[K]) => {
    setQuote((current) => ({ ...current, [key]: value }));
    setFeedback('');
  };

  const updateNumber = (key: 'studentCount' | 'pricePerStudentPerMonth' | 'setupFee' | 'discountPercent' | 'taxPercent' | 'trialDays', raw: string) => {
    let value = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(value)) value = 0;
    value = Math.max(0, value);
    if (key === 'studentCount' || key === 'trialDays') value = Math.floor(value);
    if (key === 'discountPercent' || key === 'taxPercent') value = Math.min(100, value);
    if (key === 'trialDays') value = Math.min(365, value);
    update(key, value);
  };

  const openWhatsApp = () => {
    if (quote.studentCount < 1) {
      setFeedback('Enter at least one student before preparing the offer.');
      return;
    }
    const url = buildWhatsAppQuoteUrl(whatsApp, message);
    if (!url) {
      setFeedback('Enter the client’s WhatsApp number with country code, such as +91 98765 43210.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    setFeedback('WhatsApp opened with the offer ready. Review it and press Send.');
  };

  const openEmail = () => {
    if (quote.studentCount < 1) {
      setFeedback('Enter at least one student before preparing the offer.');
      return;
    }
    const url = buildEmailQuoteUrl(email, quote.schoolName, message);
    if (!url) {
      setFeedback('Enter a valid client email address.');
      return;
    }
    window.location.href = url;
    setFeedback('Your email app will open with the offer ready to review and send.');
  };

  const copyOffer = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setFeedback('Offer copied. You can paste it into a message.');
    } catch {
      setFeedback('Copy was blocked by the browser. Select the offer text and copy it.');
    }
  };

  return (
    <section aria-labelledby="pricing-calculator-title" className="rounded-xl border border-blue-200 bg-white shadow-sm dark:border-blue-900 dark:bg-slate-900">
      <div className="flex items-start gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="rounded-lg bg-blue-50 p-2 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
          <Calculator size={18} aria-hidden="true" />
        </div>
        <div>
          <h2 id="pricing-calculator-title" className="text-lg font-bold text-slate-900 dark:text-white">School Price Calculator</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Set a price, check the total, then prepare an offer for the school.</p>
        </div>
      </div>

      <div className="grid gap-6 p-5 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-5">
          <div>
            <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">School details</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className={labelClass}>School name</span>
                <input className={fieldClass} value={quote.schoolName} onChange={(event) => update('schoolName', event.target.value)} placeholder="Example School" />
              </label>
              <label>
                <span className={labelClass}>Contact person</span>
                <input className={fieldClass} value={quote.contactName} onChange={(event) => update('contactName', event.target.value)} placeholder="Principal or manager" />
              </label>
              <label>
                <span className={labelClass}>Client WhatsApp number</span>
                <input className={fieldClass} inputMode="tel" value={whatsApp} onChange={(event) => setWhatsApp(event.target.value)} placeholder="+91 98765 43210" />
              </label>
              <label>
                <span className={labelClass}>Client email</span>
                <input className={fieldClass} type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="principal@school.edu" />
              </label>
            </div>
          </div>

          <div>
            <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">Price settings</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label>
                <span className={labelClass}>Plan name</span>
                <input className={fieldClass} value={quote.planName} onChange={(event) => update('planName', event.target.value)} placeholder="School ERP" />
              </label>
              <label>
                <span className={labelClass}>Number of students</span>
                <input className={fieldClass} type="number" min="0" step="1" value={quote.studentCount} onChange={(event) => updateNumber('studentCount', event.target.value)} />
              </label>
              <label>
                <span className={labelClass}>Price per student / month (₹)</span>
                <input className={fieldClass} type="number" min="0" step="0.01" value={quote.pricePerStudentPerMonth} onChange={(event) => updateNumber('pricePerStudentPerMonth', event.target.value)} />
              </label>
              <label>
                <span className={labelClass}>Billing period</span>
                <select className={fieldClass} value={quote.billingPeriod} onChange={(event) => update('billingPeriod', event.target.value as BillingPeriod)}>
                  <option value="MONTHLY">Monthly</option>
                  <option value="YEARLY">Yearly</option>
                </select>
              </label>
              <label>
                <span className={labelClass}>One-time setup or custom work (₹)</span>
                <input className={fieldClass} type="number" min="0" step="1" value={quote.setupFee} onChange={(event) => updateNumber('setupFee', event.target.value)} />
              </label>
              <label>
                <span className={labelClass}>Discount (%)</span>
                <input className={fieldClass} type="number" min="0" max="100" step="0.1" value={quote.discountPercent} onChange={(event) => updateNumber('discountPercent', event.target.value)} />
              </label>
              <label>
                <span className={labelClass}>Tax (%)</span>
                <input className={fieldClass} type="number" min="0" max="100" step="0.1" value={quote.taxPercent} onChange={(event) => updateNumber('taxPercent', event.target.value)} />
              </label>
              <label>
                <span className={labelClass}>Free trial (days)</span>
                <input className={fieldClass} type="number" min="0" max="365" step="1" value={quote.trialDays} onChange={(event) => updateNumber('trialDays', event.target.value)} />
              </label>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">The trial starts at 15 days. You can change it for each offer.</p>
          </div>

          <label className="block">
            <span className={labelClass}>Extra message for this school</span>
            <textarea className={`${fieldClass} min-h-20 resize-y`} value={quote.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Optional notes, included features, or offer expiry date" />
          </label>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Price summary</h3>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-400">Monthly price before discount</dt><dd className="font-semibold text-slate-900 dark:text-white">{formatRupees(totals.monthlyBase)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-400">Price per student / month</dt><dd className="font-semibold text-slate-900 dark:text-white">{formatRupees(quote.pricePerStudentPerMonth)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-400">Plan ({quote.billingPeriod === 'YEARLY' ? 'yearly' : 'monthly'})</dt><dd className="font-semibold text-slate-900 dark:text-white">{formatRupees(totals.planPrice)}</dd></div>
              {totals.discountAmount > 0 && <div className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-400">Discount</dt><dd className="font-semibold text-emerald-700 dark:text-emerald-400">−{formatRupees(totals.discountAmount)}</dd></div>}
              <div className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-400">One-time setup/custom work</dt><dd className="font-semibold text-slate-900 dark:text-white">{formatRupees(totals.setupFee)}</dd></div>
              {totals.taxAmount > 0 && <div className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-400">Tax</dt><dd className="font-semibold text-slate-900 dark:text-white">{formatRupees(totals.taxAmount)}</dd></div>}
              <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="flex justify-between gap-3"><dt className="font-bold text-slate-900 dark:text-white">Total after {quote.trialDays} day trial</dt><dd className="text-lg font-extrabold text-blue-700 dark:text-blue-300">{formatRupees(totals.firstInvoiceTotal)}</dd></div>
                {quote.billingPeriod === 'YEARLY' && <p className="mt-1 text-right text-xs text-slate-500 dark:text-slate-400">Renewal price: {formatRupees(totals.recurringPrice)} / year ({formatRupees(totals.monthlyEquivalent)} / month equivalent)</p>}
                {quote.billingPeriod === 'MONTHLY' && <p className="mt-1 text-right text-xs text-slate-500 dark:text-slate-400">Renewal price: {formatRupees(totals.recurringPrice)} / month</p>}
              </div>
            </dl>
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">The app prepares the message. You review it and press Send in WhatsApp or your email app. A zero tax rate means tax is not included.</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Offer preview</h3>
            <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-xs leading-5 text-slate-700 dark:text-slate-300">{message}</pre>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <button type="button" onClick={() => void copyOffer()} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
              <Copy size={14} aria-hidden="true" /> Copy offer
            </button>
            <button type="button" onClick={openWhatsApp} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500">
              <MessageCircle size={14} aria-hidden="true" /> WhatsApp
            </button>
            <button type="button" onClick={openEmail} className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500">
              <Mail size={14} aria-hidden="true" /> Email
            </button>
          </div>
          {feedback && <p role="status" className="text-xs text-slate-600 dark:text-slate-300">{feedback}</p>}
        </div>
      </div>
    </section>
  );
}
