'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareBadge } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';

interface InvoiceFeeItem {
  id: string;
  feeHeadName: string;
  feeHeadCode: string;
  amountRupees: string;
  discountRupees: string;
}

interface InvoicePaymentItem {
  id: string;
  receiptNo: string;
  amountRupees: string;
  paymentMode: string;
  paymentDate: string;
  remarks?: string | null;
}

interface InvoiceItem {
  id: string;
  studentId: string;
  totalRupees: string;
  paidRupees: string;
  dueDate: string;
  status: string;
  items?: InvoiceFeeItem[];
  payments?: InvoicePaymentItem[];
}

function ParentFeesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const studentId = searchParams.get('studentId');

  const [session, setSession] = useState<UserSession | null>(null);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payNotice, setPayNotice] = useState<string | null>(null);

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

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'PARENT';
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        });

        let targetStudentId = studentId;
        if (!targetStudentId) {
          const childrenRes = await fetchWithAuth<{ children: Array<{ id: string }> }>('/v1/parent/children');
          if (childrenRes.children && childrenRes.children.length > 0) {
            targetStudentId = childrenRes.children[0].id;
            router.replace(`/portal/fees?studentId=${encodeURIComponent(targetStudentId)}`);
          } else {
            setError('No linked student found for this portal account.');
            return;
          }
        }

        const res = await fetchWithAuth<{ invoices: InvoiceItem[] }>(
          `/v1/parent/children/${targetStudentId}/fees`
        );
        setInvoices(res.invoices || []);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to load fee ledger';
        setError(msg);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router, studentId]);

  const columns: Column<InvoiceItem>[] = [
    {
      header: 'Due Date',
      accessorKey: 'dueDate',
      className: 'w-36 font-bold text-slate-900 dark:text-white',
    },
    {
      header: 'Total Billed (₹)',
      cell: (row) => `₹${row.totalRupees}`,
      className: 'w-36 font-bold',
    },
    {
      header: 'Total Paid (₹)',
      cell: (row) => <span className="text-emerald-700 dark:text-emerald-400 font-bold">₹{row.paidRupees}</span>,
      className: 'w-36',
    },
    {
      header: 'Balance Dues (₹)',
      cell: (row) => {
        const bal = parseFloat(row.totalRupees) - parseFloat(row.paidRupees);
        return <span className={bal > 0 ? 'text-rose-700 dark:text-rose-400 font-bold' : 'text-slate-500 dark:text-slate-400'}>₹{bal.toFixed(2)}</span>;
      },
      className: 'w-36',
    },
    {
      header: 'Payment Status',
      cell: (row) => (
        <SquareBadge
          status={row.status}
          variant={row.status === 'PAID' ? 'active' : 'pending'}
        />
      ),
      className: 'w-36',
    },
    {
      header: 'Action',
      cell: (row) =>
        row.status !== 'PAID' ? (
          <SquareButton
            variant="primary"
            size="sm"
            onClick={() =>
              setPayNotice(
                `Online UPI/Card gateway is not yet enabled for this school. Please quote Invoice Due Date ${row.dueDate} (Balance ₹${(
                  parseFloat(row.totalRupees) - parseFloat(row.paidRupees)
                ).toFixed(2)}) at the School Cashier Counter.`
              )
            }
          >
            Pay Dues
          </SquareButton>
        ) : (
          <span className="text-emerald-700 dark:text-emerald-400 text-[11px] font-bold">PAID IN FULL</span>
        ),
      className: 'w-32 text-right',
    },
  ];

  return (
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
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Student Fee Invoices & Payment Ledger
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Authorized Child Account // Automated Sibling Concessions Applied
              </p>
            </div>
            <SquareButton variant="outline" size="sm" onClick={() => router.back()}>
              Back
            </SquareButton>
          </div>

          {error && (
            <div className="bg-red-50 dark:bg-red-950/80 border border-red-600 p-3 text-xs text-red-800 dark:text-red-200">
              [ACCESS RESTRICTION]: {error}
            </div>
          )}

          {payNotice && (
            <div className="bg-blue-50 dark:bg-blue-950/60 border border-blue-300 dark:border-blue-700 p-3 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2 rounded-xl">
              <span>{payNotice}</span>
              <button type="button" onClick={() => setPayNotice(null)} className="font-bold">
                ✕
              </button>
            </div>
          )}

          <SquareTable
            columns={columns}
            data={invoices}
            keyExtractor={(item) => item.id}
            isLoading={loading}
            emptyMessage="No fee invoices recorded for this student."
          />

          {/* Head-wise Breakdown & Payment Receipts */}
          {invoices.some((i) => (i.items && i.items.length > 0) || (i.payments && i.payments.length > 0)) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <SquareCard title="Head-Wise Fee Breakdown & Concessions">
                <div className="space-y-3 pt-1">
                  {invoices.map((inv) => (
                    <div key={inv.id} className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 text-xs">
                      <div className="font-bold text-slate-800 dark:text-slate-200 mb-2 flex justify-between">
                        <span>Invoice Due: {inv.dueDate}</span>
                        <span>Net: ₹{inv.totalRupees}</span>
                      </div>
                      {(inv.items || []).length === 0 ? (
                        <div className="text-slate-500">No line-item breakdown available.</div>
                      ) : (
                        <div className="space-y-1">
                          {(inv.items || []).map((it) => (
                            <div key={it.id} className="flex justify-between text-slate-600 dark:text-slate-300">
                              <span>
                                {it.feeHeadName} ({it.feeHeadCode})
                              </span>
                              <span className="font-mono">
                                ₹{it.amountRupees}
                                {parseFloat(it.discountRupees) > 0 && (
                                  <span className="text-emerald-600 dark:text-emerald-400 ml-1">
                                    (-₹{it.discountRupees})
                                  </span>
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </SquareCard>

              <SquareCard title="Official Payment Receipts">
                <div className="space-y-2 pt-1 text-xs">
                  {invoices.flatMap((inv) => inv.payments || []).length === 0 ? (
                    <p className="text-slate-500 py-2">No payments recorded yet.</p>
                  ) : (
                    invoices
                      .flatMap((inv) => inv.payments || [])
                      .map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between border border-slate-200 dark:border-slate-800 rounded-lg p-2.5"
                        >
                          <div>
                            <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              {p.receiptNo}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {p.paymentDate} • {p.paymentMode}
                            </div>
                          </div>
                          <div className="text-right font-bold text-slate-900 dark:text-white">
                            ₹{p.amountRupees}
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </SquareCard>
            </div>
          )}
        </div>
      </SquareLayout>
    );
  }

export default function ParentFeesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500 font-mono">[ LOADING FEE LEDGER... ]</div>}>
      <ParentFeesContent />
    </Suspense>
  );
}
