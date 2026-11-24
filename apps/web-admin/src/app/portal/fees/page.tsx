'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareHeader, UserSession } from '@/components/ui/SquareHeader';
import { SquareSidebar } from '@/components/ui/SquareSidebar';
import { SquareCard, SquareButton, SquareBadge } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';

interface InvoiceItem {
  id: string;
  studentId: string;
  totalRupees: string;
  paidRupees: string;
  dueDate: string;
  status: string;
}

function ParentFeesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const studentId = searchParams.get('studentId');

  const [session, setSession] = useState<UserSession | null>(null);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [loading, setLoading] = useState(true);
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

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'PARENT';
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        });

        if (!studentId) {
          setError('No student ID specified.');
          return;
        }

        const res = await fetchWithAuth<{ invoices: InvoiceItem[] }>(
          `/v1/parent/children/${studentId}/fees`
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
      className: 'w-36 font-bold text-white',
    },
    {
      header: 'Total Billed (₹)',
      cell: (row) => `₹${row.totalRupees}`,
      className: 'w-36 font-bold',
    },
    {
      header: 'Total Paid (₹)',
      cell: (row) => <span className="text-emerald-400 font-bold">₹{row.paidRupees}</span>,
      className: 'w-36',
    },
    {
      header: 'Balance Dues (₹)',
      cell: (row) => {
        const bal = parseFloat(row.totalRupees) - parseFloat(row.paidRupees);
        return <span className={bal > 0 ? 'text-rose-400 font-bold' : 'text-slate-400'}>₹{bal.toFixed(2)}</span>;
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
            onClick={() => alert('Online payment gateway checkout (UPI / Card / NetBanking) integration is ready for Razorpay/Cashfree webhook.')}
          >
            Pay Dues
          </SquareButton>
        ) : (
          <span className="text-emerald-400 text-[11px] font-bold">PAID IN FULL</span>
        ),
      className: 'w-32 text-right',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col font-mono text-slate-100">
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

      <div className="flex-1 flex overflow-hidden">
        <SquareSidebar currentRole={session?.role} isSaasAdmin={session?.isSaasAdmin} />

        <main className="flex-1 p-6 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-white">
                Student Fee Invoices & Payment Ledger
              </h1>
              <p className="text-xs text-slate-400">
                Authorized Child Account // Automated Sibling Concessions Applied
              </p>
            </div>
            <SquareButton variant="outline" size="sm" onClick={() => router.back()}>
              Back
            </SquareButton>
          </div>

          {error && (
            <div className="bg-red-950/80 border border-red-600 p-3 text-xs text-red-200">
              [ACCESS RESTRICTION]: {error}
            </div>
          )}

          <SquareTable
            columns={columns}
            data={invoices}
            keyExtractor={(item) => item.id}
            isLoading={loading}
            emptyMessage="No fee invoices recorded for this student."
          />
        </main>
      </div>
    </div>
  );
}

export default function ParentFeesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500 font-mono">[ LOADING FEE LEDGER... ]</div>}>
      <ParentFeesContent />
    </Suspense>
  );
}
