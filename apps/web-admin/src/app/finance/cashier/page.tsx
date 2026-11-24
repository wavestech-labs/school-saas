'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareHeader, UserSession } from '@/components/ui/SquareHeader';
import { SquareSidebar } from '@/components/ui/SquareSidebar';
import { SquareCard, SquareButton, SquareInput, SquareSelect, SquareBadge } from '@/components/ui/SquarePrimitives';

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
  const [admissionNo, setAdmissionNo] = useState('A001');
  const [studentData, setStudentData] = useState<StudentLookup | null>(null);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [paymentRupees, setPaymentRupees] = useState<string>('5000');
  const [paymentMode, setPaymentMode] = useState<string>('CASH');
  const [remarks, setRemarks] = useState<string>('Term fee payment');
  const [loading, setLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);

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

        lookupStudent('A001');
      } catch (err: unknown) {
        console.error(err);
      }
    }
    init();
  }, [router]);

  const lookupStudent = async (admNo: string) => {
    if (!admNo.trim()) return;
    setLoading(true);
    setError(null);
    setReceipt(null);
    try {
      const res = await fetchWithAuth<{ student: StudentLookup; invoices: InvoiceItem[] }>(
        `/v1/school/cashier/student/${encodeURIComponent(admNo.trim())}`
      );
      setStudentData(res.student);
      setInvoices(res.invoices);
      if (res.invoices.length > 0) {
        setSelectedInvoiceId(res.invoices[0].id);
        const duePaise = BigInt(res.invoices[0].totalPaise) - BigInt(res.invoices[0].paidPaise);
        setPaymentRupees((Number(duePaise) / 100).toFixed(2));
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
    lookupStudent(admissionNo);
  };

  const handleCollectPayment = async () => {
    if (!selectedInvoiceId || !paymentRupees || parseFloat(paymentRupees) <= 0) {
      alert('Please enter a valid payment amount.');
      return;
    }

    setPaying(true);
    setError(null);
    try {
      const amountPaise = BigInt(Math.round(parseFloat(paymentRupees) * 100)).toString();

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
        }),
      });

      setReceipt(res.receipt);
      lookupStudent(admissionNo); // Refresh balances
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
    <div className="min-h-screen bg-slate-950 flex flex-col font-mono text-slate-100">
      <div className="no-print">
        <SquareHeader
          session={session}
          onLogout={() => {
            clearClientSession();
            router.push('/login');
          }}
          onSwitchSchool={(schoolId) => {
            setActiveSchoolId(schoolId);
            window.location.reload();
          }}
        />
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div className="no-print">
          <SquareSidebar currentRole={session?.role} isSaasAdmin={session?.isSaasAdmin} />
        </div>

        <main className="flex-1 p-6 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 no-print">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-white">
                Cashier Fee Collection Counter
              </h1>
              <p className="text-xs text-slate-400">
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
            <div className="bg-red-950/80 border border-red-600 p-3 text-xs text-red-200 no-print">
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

          {/* Student Dossier & Sibling Concession Banner */}
          {studentData && (
            <div className="no-print grid grid-cols-1 md:grid-cols-3 gap-4">
              <SquareCard title="Student Information">
                <div className="space-y-1.5 text-xs pt-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400">NAME:</span>
                    <strong className="text-white">{studentData.fullName}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">CLASS:</span>
                    <strong className="text-blue-400">{studentData.classSection}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">STATUS:</span>
                    <SquareBadge status={studentData.status} variant="active" />
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">GUARDIAN:</span>
                    <span className="text-slate-300 truncate max-w-[140px]">{studentData.guardian}</span>
                  </div>
                </div>
              </SquareCard>

              <SquareCard title="Automated Sibling Concession">
                <div className="space-y-1.5 text-xs pt-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400">ENROLLED SIBLINGS:</span>
                    <strong className="text-white">{studentData.siblingCount}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">DISCOUNT RATE:</span>
                    <strong className="text-emerald-400 font-bold">
                      {studentData.siblingConcessionPercent}%
                    </strong>
                  </div>
                  <div className="text-[10px] text-slate-500 pt-1">
                    CBSE rule: 0% 1st child, 15% 2nd child, 25% 3rd+ child.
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
                            ? 'bg-blue-950/60 border-blue-500 text-white'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex justify-between font-bold">
                          <span>DUE: {inv.dueDate}</span>
                          <SquareBadge status={inv.status} variant={inv.status === 'PAID' ? 'active' : 'pending'} />
                        </div>
                        <div className="flex justify-between text-[11px] mt-1 text-slate-400">
                          <span>Billed: ₹{inv.totalRupees}</span>
                          <span className="text-emerald-400">Paid: ₹{inv.paidRupees}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </SquareCard>
            </div>
          )}

          {/* Payment Entry Form */}
          {studentData && invoices.length > 0 && (
            <div className="no-print">
              <SquareCard title="2. Collect Fee Payment (Integer Paise Precision)">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end pt-2">
                  <SquareInput
                    label="Payment Amount (₹ INR)"
                    type="number"
                    step="0.01"
                    min="1"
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
            <div className="border-2 border-slate-700 bg-white text-slate-900 p-8 font-mono max-w-2xl mx-auto shadow-2xl print-receipt-container">
              {/* Receipt Header */}
              <div className="border-b-2 border-slate-900 pb-4 text-center">
                <div className="text-xl font-bold tracking-widest uppercase">
                  {session?.schoolName || 'DELHI PUBLIC ACADEMY'}
                </div>
                <div className="text-xs text-slate-600 mt-1">
                  OFFICIAL STUDENT FEE PAYMENT RECEIPT // BOARD AFFILIATION: CBSE/ICSE
                </div>
                <div className="text-xs text-slate-500 font-bold mt-1">
                  RECEIPT NO: {receipt.receiptNo} • DATE: {receipt.collectedAt.split('T')[0]}
                </div>
              </div>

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
        </main>
      </div>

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
    </div>
  );
}
