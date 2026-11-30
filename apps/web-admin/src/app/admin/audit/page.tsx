'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareBadge, SquareSelect } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';

interface AuditRecord {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorEmail: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export default function AuditLedgerPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [logs, setLogs] = useState<AuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('ALL');
  const [selectedRecord, setSelectedRecord] = useState<AuditRecord | null>(null);

  const loadAuditLogs = async (action: string) => {
    setLoading(true);
    try {
      const url = action === 'ALL' ? '/v1/school/audit?limit=100' : `/v1/school/audit?limit=100&action=${action}`;
      const res = await fetchWithAuth<{ logs: AuditRecord[] }>(url);
      setLogs(res.logs || []);
    } catch (err: unknown) {
      console.error('Failed to load audit logs:', err);
      setLogs([]);
    } finally {
      setLoading(false);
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

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'SCHOOL_ADMIN';
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        });

        await loadAuditLogs('ALL');
      } catch (err: unknown) {
        console.error(err);
      }
    }
    init();
  }, [router]);

  const handleFilterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setActionFilter(val);
    loadAuditLogs(val);
  };

  const columns: Column<AuditRecord>[] = [
    {
      header: 'Timestamp (UTC / Local)',
      cell: (row) => (
        <span className="text-slate-500 dark:text-slate-400 font-mono text-xs">
          {new Date(row.createdAt).toLocaleString()}
        </span>
      ),
      className: 'w-48',
    },
    {
      header: 'Audit Action',
      cell: (row) => {
        let variant: 'info' | 'active' | 'pending' | 'danger' = 'info';
        if (row.action.includes('PAYMENT')) variant = 'active';
        if (row.action.includes('CREATE')) variant = 'pending';
        if (row.action.includes('DELETE') || row.action.includes('REVOKE')) variant = 'danger';
        return <SquareBadge status={row.action} variant={variant} />;
      },
      className: 'w-56',
    },
    {
      header: 'Target Entity',
      cell: (row) => (
        <div>
          <span className="font-bold text-slate-900 dark:text-white uppercase text-xs">{row.entityType}</span>
          <div className="text-[10px] text-slate-500 font-mono truncate max-w-[120px]">{row.entityId}</div>
        </div>
      ),
      className: 'w-44',
    },
    {
      header: 'Operator / Actor',
      cell: (row) => <span className="text-slate-700 dark:text-slate-300 font-mono text-xs">{row.actorEmail}</span>,
      className: 'w-56',
    },
    {
      header: 'Payload Details',
      cell: (row) => (
        <SquareButton
          variant="outline"
          size="sm"
          onClick={() => setSelectedRecord(row)}
        >
          View JSON
        </SquareButton>
      ),
      className: 'w-28 text-right',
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
                Tamper-Evident System Audit Ledger
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Non-Repudiation Security Log // Financial, Admission & Master Data Events ({logs.length} records)
              </p>
            </div>
            <div className="flex gap-2">
              <SquareButton
                variant="outline"
                size="sm"
                onClick={() =>
                  downloadCsv(
                    'audit-ledger.csv',
                    ['Timestamp', 'Action', 'Actor Email', 'Entity Type', 'Entity ID'],
                    logs.map((l) => [l.createdAt, l.action, l.actorEmail || 'SYSTEM', l.entityType, l.entityId])
                  )
                }
                disabled={logs.length === 0}
              >
                Export CSV
              </SquareButton>
              <SquareButton
                variant="outline"
                size="sm"
                onClick={() => loadAuditLogs(actionFilter)}
                disabled={loading}
              >
                {loading ? 'Refreshing...' : 'Refresh Ledger'}
              </SquareButton>
            </div>
          </div>

          {/* Filter Toolbar */}
          <SquareCard>
            <div className="flex flex-col sm:flex-row gap-4 items-end">
              <div className="w-72">
                <SquareSelect
                  label="Filter by Event Action"
                  value={actionFilter}
                  onChange={handleFilterChange}
                  options={[
                    { label: 'ALL AUDIT ACTIONS', value: 'ALL' },
                    { label: 'STUDENT_ADMISSION_REGISTERED', value: 'STUDENT_ADMISSION_REGISTERED' },
                    { label: 'STUDENT_PROFILE_UPDATED', value: 'STUDENT_PROFILE_UPDATED' },
                    { label: 'STUDENTS_BULK_IMPORTED', value: 'STUDENTS_BULK_IMPORTED' },
                    { label: 'STUDENTS_PROMOTED_IN_BULK', value: 'STUDENTS_PROMOTED_IN_BULK' },
                    { label: 'STAFF_MEMBER_ONBOARDED', value: 'STAFF_MEMBER_ONBOARDED' },
                    { label: 'SCHOOL_PROFILE_UPDATED', value: 'SCHOOL_PROFILE_UPDATED' },
                    { label: 'FEE_PAYMENT_COLLECTED', value: 'FEE_PAYMENT_COLLECTED' },
                    { label: 'FEE_HEAD_CREATED', value: 'FEE_HEAD_CREATED' },
                  ]}
                />
              </div>
              <div className="text-[11px] text-slate-500 pb-2">
                Showing newest events first. Audit logs are permanently immutable in PostgreSQL.
              </div>
            </div>
          </SquareCard>

          {/* Audit Logs Table */}
          <SquareTable
            columns={columns}
            data={logs}
            keyExtractor={(item) => item.id}
            isLoading={loading}
            emptyMessage="No audit ledger records recorded for the selected criteria."
          />

          {/* Detail Modal */}
          {selectedRecord && (
            <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 w-full max-w-xl p-6 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-2">
                  <div className="font-bold text-slate-900 dark:text-white text-sm">
                    AUDIT RECORD: {selectedRecord.action}
                  </div>
                  <button
                    onClick={() => setSelectedRecord(null)}
                    className="text-slate-500 dark:text-slate-400 hover:text-white font-mono text-sm"
                  >
                    ✕
                  </button>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-slate-500">EVENT ID:</span> {selectedRecord.id}
                  </div>
                  <div>
                    <span className="text-slate-500">OPERATOR:</span> {selectedRecord.actorEmail}
                  </div>
                  <div>
                    <span className="text-slate-500">TARGET:</span> {selectedRecord.entityType} ({selectedRecord.entityId})
                  </div>
                  <div>
                    <span className="text-slate-500">TIMESTAMP:</span> {selectedRecord.createdAt}
                  </div>
                  <div className="pt-2">
                    <span className="text-slate-500 block mb-1">EVENT DETAILS (JSON):</span>
                    <pre className="bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800 text-emerald-700 dark:text-emerald-400 font-mono text-[11px] overflow-x-auto max-h-60">
                      {JSON.stringify(selectedRecord.details || {}, null, 2)}
                    </pre>
                  </div>
                </div>

                <div className="text-right pt-2 border-t border-slate-200 dark:border-slate-800">
                  <SquareButton variant="outline" size="sm" onClick={() => setSelectedRecord(null)}>
                    Close
                  </SquareButton>
                </div>
              </div>
            </div>
          )}
        </div>
      </SquareLayout>
    );
  }
