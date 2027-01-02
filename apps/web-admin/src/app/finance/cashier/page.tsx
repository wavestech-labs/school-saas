'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareInput, SquareSelect, SquareBadge } from '@/components/ui/SquarePrimitives';
import { SchoolPrintHeader } from '@/components/ui/SchoolPrintHeader';
import { buildFeeReminderMessage, buildWhatsAppShareUrl } from '@/lib/whatsapp';

interface StudentLookup {
  id: string;
  admissionNo: string;
  fullName: string;
  classSection: string;
  status: string;
  siblingCount: number;
  siblingConcessionPercent: number;
  guardian: string;
}

interface InvoiceItem {
  id: string;
  totalPaise: string;
  paidPaise: string;
  totalRupees: string;
  paidRupees: string;
  status: string;
  dueDate: string;
}

interface PaymentReceipt {
  receiptNo: string;
  receiptHash: string;
  studentName: string;
  admissionNo: string;
  classSection: string;
  amountCollectedRupees: string;
  remainingDuesRupees: string;
  paymentMode: string;
  collectedAt: string;
}

export default function CashierFeeCounterPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [admissionNo, setAdmissionNo] = useState('');
  const [studentData, setStudentData] = useState<StudentLookup | null>(null);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [paymentRupees, setPaymentRupees] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<string>('CASH');
  const [remarks, setRemarks] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const paymentAttemptRef = useRef<{ signature: string; key: string } | null>(null);
  const [schoolInvoices, setSchoolInvoices] = useState<
    Array<{
      id: string;
      student: { admissionNo: string; fullName: string; classSection?: string | null };
      totalRupees: string;
      paidRupees: string;
      balanceRupees: string;
      status: string;
      dueDate: string;
      payments?: Array<{ receiptNo: string; amountPaise: string; paymentMode: string; paymentDate: string }>;
    }>
  >([]);
  const [ledgerTab, setLedgerTab] = useState<'DEFAULTERS' | 'RECEIPTS'>('DEFAULTERS');

  const loadSchoolInvoices = async () => {
    try {
      const res = await fetchWithAuth<{ invoices: typeof schoolInvoices }>('/v1/school/invoices?limit=100');
      setSchoolInvoices(res.invoices || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load school invoices.');
    }
  };

  useEffect(() => {
    async function init() {
      try {
        const verifyRes = await fetchWithAuth<{
          valid: boolean;
          user: { id: string; email: string; isSaasAdmin: boolean };
          school?: { id: string; name: string; code: string };
          memberships: Array<{ schoolId: string; schoolName: string; role: string }>;
        }>('/v1/session/verify');

        if (!verifyRes.valid) {
          router.push('/login');
          return;
        }

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'ACCOUNTANT';
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        });
        await loadSchoolInvoices();
      } catch (err: unknown) {
        console.error(err);
        router.push('/login');
      }
    }
    init();
  }, [router]);

  const lookupStudent = async (admNo: string, preserveReceipt = false) => {
    if (!admNo.trim()) return;
    setLoading(true);
    setError(null);
    if (!preserveReceipt) {
      setReceipt(null);
    }
    try {
      const res = await fetchWithAuth<{ student: StudentLookup; invoices: InvoiceItem[] }>(
        `/v1/school/cashier/student/${encodeURIComponent(admNo.trim())}`
      );
      setStudentData(res.student);
      setInvoices(res.invoices);
      if (res.invoices.length > 0) {
        const firstUnpaid = res.invoices.find((inv) => inv.status !== 'PAID') || res.invoices[0];
        setSelectedInvoiceId(firstUnpaid.id);
        const duePaise = BigInt(firstUnpaid.totalPaise) - BigInt(firstUnpaid.paidPaise);
        setPaymentRupees(duePaise > BigInt(0) ? (Number(duePaise) / 100).toFixed(2) : '0.00');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Student lookup failed';
      setError(msg);
      setStudentData(null);
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  };

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lookupStudent(admissionNo, false);
  };

  const handleCollectPayment = async () => {
    const amountRupeesValue = Number(paymentRupees);
    const amountPaiseValue = Math.round(amountRupeesValue * 100);
    if (!selectedInvoiceId || !paymentRupees || !Number.isFinite(amountRupeesValue) || amountRupeesValue <= 0 || !Number.isSafeInteger(amountPaiseValue)) {
      setError('Please enter a valid payment amount greater than ₹0.');
      return;
    }

    setPaying(true);
    setError(null);
    try {
      const amountPaise = BigInt(amountPaiseValue).toString();
      const signature = `${selectedInvoiceId}|${amountPaise}|${paymentMode}|${remarks.trim()}`;
      if (!paymentAttemptRef.current || paymentAttemptRef.current.signature !== signature) {
        const key = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        paymentAttemptRef.current = { signature, key };
      }

      const res = await fetchWithAuth<{
        invoice: unknown;
        receipt: PaymentReceipt;
      }>('/v1/school/cashier/collect', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: selectedInvoiceId,
          amountPaise,
          paymentMode,
          remarks,
          idempotencyKey: paymentAttemptRef.current.key,
        }),
      });

      paymentAttemptRef.current = null;
      setReceipt(res.receipt);
      await lookupStudent(admissionNo, true); // Preserve receipt display
      await loadSchoolInvoices();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Payment collection failed';
      setError(msg);
    } finally {
      setPaying(false);
    }
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  return (
    <>
      <SquareLayout
      session={session}
      onLogout={() => {
        clearClientSession();
        router.push('/login');
      }}
      onSwitchSchool={(schoolId) => {
        setActiveSchoolId(schoolId);
        window.location.reload();
      }}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 no-print">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Cashier Fee Collection Counter
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Exact Integer-Paise Math // Sibling Concessions // Instant Printed Receipts
              </p>
            </div>
            {receipt && (
              <SquareButton variant="success" size="sm" onClick={handlePrintReceipt}>
                Print Receipt (Ctrl+P)
              </SquareButton>
            )}
          </div>

          {error && (
            <div role="alert" className="bg-red-50 dark:bg-red-950/80 border border-red-300 dark:border-red-700 p-3 text-xs text-red-800 dark:text-red-200 rounded-xl no-print">
              [TRANSACTION ERROR]: {error}
            </div>
          )}

          {/* Search Lookup Bar */}
          <div className="no-print">
            <SquareCard title="1. Student Lookup">
              <form onSubmit={handleLookupSubmit} className="flex gap-3 items-end pt-1">
                <div className="w-72">
                  <SquareInput
                    label="Student Admission Number"
                    value={admissionNo}
                    onChange={(e) => setAdmissionNo(e.target.value)}
                    placeholder="e.g. A001, A002..."
                  />
                </div>
                <SquareButton type="submit" variant="primary" size="md" disabled={loading}>
                  {loading ? 'Searching...' : 'Find Student'}
                </SquareButton>
              </form>
            </SquareCard>
          </div>

          {/* Empty State before Lookup */}
          {!studentData && !loading && (
            <div className="no-print p-8 text-center text-slate-500 font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-sm font-bold text-slate-500 dark:text-slate-400 mb-1">[ READY FOR CASHIER TRANSACTION ]</div>
              <p className="text-xs">
                Enter a registered student admission number above to inspect fee ledger, view sibling concession, and collect payment.
              </p>
            </div>
          )}

          {/* Student Dossier & Sibling Concession Banner */}
          {studentData && (
            <div className="no-print grid grid-cols-1 md:grid-cols-3 gap-4">
              <SquareCard title="Student Information">
                <div className="space-y-1.5 text-xs pt-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">NAME:</span>
                    <strong className="text-slate-900 dark:text-white">{studentData.fullName}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">CLASS:</span>
                    <strong className="text-blue-700 dark:text-blue-400">{studentData.classSection}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">STATUS:</span>
                    <SquareBadge status={studentData.status} variant="active" />
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">GUARDIAN:</span>
                    <span className="text-slate-700 dark:text-slate-300 truncate max-w-[140px]">{studentData.guardian}</span>
                  </div>
                </div>
              </SquareCard>

              <SquareCard title="Automated Sibling Concession">
                <div className="space-y-1.5 text-xs pt-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">ENROLLED SIBLINGS:</span>
                    <strong className="text-slate-900 dark:text-white">{studentData.siblingCount}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">DISCOUNT RATE:</span>
                    <strong className="text-emerald-700 dark:text-emerald-400 font-bold">
                      {studentData.siblingConcessionPercent}%
                    </strong>
                  </div>
                  <div className="text-[10px] text-slate-500 pt-1">
                    Current school policy: 0% for the first child, 15% for the second, and 25% for third and later children.
                  </div>
                </div>
              </SquareCard>

              <SquareCard title="Pending Invoices">
                <div className="space-y-2 pt-1 text-xs">
                  {invoices.length === 0 ? (
                    <div className="text-slate-500">No active invoices found.</div>
                  ) : (
                    invoices.map((inv) => (
                      <div
                        key={inv.id}
                        onClick={() => {
                          setSelectedInvoiceId(inv.id);
                          const due = BigInt(inv.totalPaise) - BigInt(inv.paidPaise);
                          setPaymentRupees((Number(due) / 100).toFixed(2));
                        }}
                        className={`p-2 border cursor-pointer transition-colors ${
                          selectedInvoiceId === inv.id
                            ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500 text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        <div className="flex justify-between font-bold">
                          <span>DUE: {inv.dueDate}</span>
                          <SquareBadge status={inv.status} variant={inv.status === 'PAID' ? 'active' : 'pending'} />
                        </div>
                        <div className="flex justify-between text-[11px] mt-1 text-slate-500 dark:text-slate-400">
                          <span>Billed: ₹{inv.totalRupees}</span>
                          <span className="text-emerald-700 dark:text-emerald-400">Paid: ₹{inv.paidRupees}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </SquareCard>
            </div>
          )}

          {/* Payment Entry Form */}
          {studentData && invoices.length > 0 && invoices.find((i) => i.id === selectedInvoiceId)?.status !== 'PAID' && (
            <div className="no-print">
              <SquareCard title="2. Collect Fee Payment (Integer Paise Precision)">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end pt-2">
                  <SquareInput
                    label="Payment Amount (₹ INR)"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={paymentRupees}
                    onChange={(e) => setPaymentRupees(e.target.value)}
                  />

                  <SquareSelect
                    label="Payment Mode"
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value)}
                    options={[
                      { label: 'CASH', value: 'CASH' },
                      { label: 'UPI / QR CODE', value: 'UPI' },
                      { label: 'DEBIT / CREDIT CARD', value: 'CARD' },
                      { label: 'NET BANKING', value: 'NET_BANKING' },
                      { label: 'CHEQUE', value: 'CHEQUE' },
                    ]}
                  />

                  <SquareInput
                    label="Transaction Remarks"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="e.g. Q1 Tuition Fee..."
                  />

                  <SquareButton
                    variant="success"
                    size="md"
                    onClick={handleCollectPayment}
                    disabled={paying}
                  >
                    {paying ? '[ RECORDING... ]' : 'COLLECT PAYMENT'}
                  </SquareButton>
                </div>
              </SquareCard>
            </div>
          )}

          {/* Printable Fee Receipt (@media print clean layout) */}
          {receipt && (
            <div className="border-2 border-slate-300 dark:border-slate-700 bg-white text-slate-900 p-8 font-mono max-w-2xl mx-auto shadow-2xl print-receipt-container">
              {/* Receipt Header (Real School Logo & Print Details) */}
              <SchoolPrintHeader
                fallbackSchoolName={session?.schoolName}
                subtitle={`OFFICIAL STUDENT FEE PAYMENT RECEIPT • NO: ${receipt.receiptNo} • DATE: ${receipt.collectedAt.split('T')[0]}`}
              />

              {/* Student Details */}
              <div className="grid grid-cols-2 gap-4 py-4 border-b border-slate-300 text-xs">
                <div>
                  <span className="text-slate-500">STUDENT NAME:</span>{' '}
                  <strong>{receipt.studentName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">ADMISSION NO:</span>{' '}
                  <strong>{receipt.admissionNo}</strong>
                </div>
                <div>
                  <span className="text-slate-500">CLASS & SECTION:</span>{' '}
                  <strong>{receipt.classSection}</strong>
                </div>
                <div>
                  <span className="text-slate-500">PAYMENT MODE:</span>{' '}
                  <strong>{receipt.paymentMode}</strong>
                </div>
              </div>

              {/* Financial Breakdown */}
              <div className="py-4 border-b-2 border-slate-900">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 text-slate-600">
                      <th className="text-left py-1">Description</th>
                      <th className="text-right py-1">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="py-2">Tuition & Term Fee Contribution</td>
                      <td className="text-right py-2 font-bold">₹{receipt.amountCollectedRupees}</td>
                    </tr>
                    <tr className="border-t border-slate-200">
                      <td className="py-2 text-slate-600">Remaining Balance Dues:</td>
                      <td className="text-right py-2 text-slate-600 font-bold">₹{receipt.remainingDuesRupees}</td>
                    </tr>
                    <tr className="border-t-2 border-slate-900 text-sm">
                      <td className="py-2 font-bold uppercase">Total Amount Received:</td>
                      <td className="text-right py-2 font-bold text-emerald-800">
                        ₹{receipt.amountCollectedRupees}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Tamper-Evident SHA-256 Hash & Signatures */}
              <div className="pt-4 text-[10px] space-y-4">
                <div className="bg-slate-100 p-2 border border-slate-300 break-all">
                  <span className="font-bold">CRYPTOGRAPHIC RECEIPT AUDIT HASH:</span>
                  <div className="text-slate-600 font-mono mt-0.5">{receipt.receiptHash}</div>
                </div>

                <div className="flex justify-between pt-8 text-xs">
                  <div className="text-center">
                    <div className="border-t border-slate-400 w-40 pt-1">Cashier Signature</div>
                  </div>
                  <div className="text-center">
                    <div className="border-t border-slate-400 w-40 pt-1">Authorized School Seal</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Pending Dues / Defaulters & Recent Receipts History */}
          <div className="no-print pt-2">
            <SquareCard title="School Fee Ledger — Pending Dues & Recent Receipts">
              <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 mb-3">
                <button
                  type="button"
                  onClick={() => setLedgerTab('DEFAULTERS')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                    ledgerTab === 'DEFAULTERS'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Pending Dues ({schoolInvoices.filter((i) => i.status !== 'PAID').length})
                </button>
                <button
                  type="button"
                  onClick={() => setLedgerTab('RECEIPTS')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                    ledgerTab === 'RECEIPTS'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Recent Receipts ({schoolInvoices.reduce((acc, i) => acc + (i.payments?.length || 0), 0)})
                </button>
              </div>

              {ledgerTab === 'DEFAULTERS' ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase text-[11px]">
                      <tr>
                        <th className="py-2 pr-3">Adm No</th>
                        <th className="py-2 pr-3">Student</th>
                        <th className="py-2 pr-3">Class</th>
                        <th className="py-2 pr-3">Due Date</th>
                        <th className="py-2 pr-3">Balance</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {schoolInvoices
                        .filter((inv) => inv.status !== 'PAID')
                        .slice(0, 25)
                        .map((inv) => (
                          <tr key={inv.id}>
                            <td className="py-2 pr-3 font-mono font-bold text-blue-700 dark:text-blue-400">
                              {inv.student.admissionNo}
                            </td>
                            <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">
                              {inv.student.fullName}
                            </td>
                            <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">
                              {inv.student.classSection || '—'}
                            </td>
                            <td className="py-2 pr-3 font-mono">{inv.dueDate}</td>
                            <td className="py-2 pr-3 font-bold text-rose-700 dark:text-rose-400">
                              ₹{inv.balanceRupees}
                            </td>
                            <td className="py-2 pr-3">
                              <SquareBadge status={inv.status} variant="pending" />
                            </td>
                            <td className="py-2 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <a
                                  href={buildWhatsAppShareUrl(
                                    buildFeeReminderMessage({
                                      schoolName: session?.schoolName,
                                      studentName: inv.student.fullName,
                                      dueAmountRupees: inv.balanceRupees,
                                      dueDate: inv.dueDate,
                                    }),
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                                >
                                  WA Remind
                                </a>
                                <SquareButton
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setAdmissionNo(inv.student.admissionNo);
                                    lookupStudent(inv.student.admissionNo, false);
                                  }}
                                >
                                  Collect →
                                </SquareButton>
                              </div>
                            </td>
                          </tr>
                        ))}
                      {schoolInvoices.filter((inv) => inv.status !== 'PAID').length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-4 text-center text-slate-500">
                            No pending fee dues found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase text-[11px]">
                      <tr>
                        <th className="py-2 pr-3">Receipt No</th>
                        <th className="py-2 pr-3">Student</th>
                        <th className="py-2 pr-3">Mode</th>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Amount</th>
                        <th className="py-2 text-right">Reprint</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {schoolInvoices
                        .flatMap((inv) =>
                          (inv.payments || []).map((p) => ({
                            ...p,
                            student: inv.student,
                          }))
                        )
                        .slice(0, 25)
                        .map((p) => (
                          <tr key={p.receiptNo}>
                            <td className="py-2 pr-3 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              {p.receiptNo}
                            </td>
                            <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">
                              {p.student.fullName} ({p.student.admissionNo})
                            </td>
                            <td className="py-2 pr-3">{p.paymentMode}</td>
                            <td className="py-2 pr-3 font-mono">{String(p.paymentDate).split('T')[0]}</td>
                            <td className="py-2 pr-3 font-bold">₹{(Number(p.amountPaise) / 100).toFixed(2)}</td>
                            <td className="py-2 text-right">
                              <SquareButton
                                variant="outline"
                                size="sm"
                                onClick={async () => {
                                  try {
                                    const r = await fetchWithAuth<{ receipt: PaymentReceipt }>(
                                      `/v1/school/cashier/receipts/${encodeURIComponent(p.receiptNo)}`
                                    );
                                    setReceipt(r.receipt);
                                  } catch (err) {
                                    setError(err instanceof Error ? err.message : 'Failed to load receipt');
                                  }
                                }}
                              >
                                Reprint
                              </SquareButton>
                            </td>
                          </tr>
                        ))}
                      {schoolInvoices.every((i) => !i.payments || i.payments.length === 0) && (
                        <tr>
                          <td colSpan={6} className="py-4 text-center text-slate-500">
                            No fee payments collected yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </SquareCard>
          </div>
        </div>
      </SquareLayout>

      {/* Global CSS for Clean Native Printing */}
      <style jsx global>{`
        @media print {
          body {
            background-color: white !important;
            color: black !important;
          }
          .no-print {
            display: none !important;
          }
          .print-receipt-container {
            border: none !important;
            box-shadow: none !important;
            margin: 0 auto !important;
            padding: 0 !important;
            max-width: 100% !important;
          }
        }
      `}</style>
    </>
  );
}
