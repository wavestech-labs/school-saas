'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareBadge } from '@/components/ui/SquarePrimitives';

interface ChildItem {
  id: string;
  admissionNo: string;
  fullName: string;
  classSection: string;
  status: string;
  relation: string;
}

export default function ParentChildrenPortalPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [children, setChildren] = useState<ChildItem[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [attendanceSummary, setAttendanceSummary] = useState<{
    total: number;
    present: number;
    absent: number;
    late: number;
    halfDay: number;
  } | null>(null);
  const [attendanceRecords, setAttendanceRecords] = useState<Array<{ id: string; date: string; status: string }>>([]);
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

        // Fetch children linked to this parent (Layer 4 verified)
        const res = await fetchWithAuth<{ children: ChildItem[] }>('/v1/parent/children');
        const list = res.children || [];
        setChildren(list);
        if (list.length > 0) {
          setSelectedChildId(list[0].id);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to load children';
        setError(msg);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router]);

  useEffect(() => {
    if (!selectedChildId) return;
    fetchWithAuth<{
      summary: { total: number; present: number; absent: number; late: number; halfDay: number };
      records: Array<{ id: string; date: string; status: string }>;
    }>(`/v1/parent/children/${selectedChildId}/attendance`)
      .then((res) => {
        setAttendanceSummary(res.summary);
        setAttendanceRecords(res.records || []);
      })
      .catch(() => {
        setAttendanceSummary(null);
        setAttendanceRecords([]);
      });
  }, [selectedChildId]);

  const selectedChild = children.find((c) => c.id === selectedChildId);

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
      <div className="space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Parent & Guardian Portal
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                View attendance, fee invoices, and report cards for your linked children
              </p>
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/80 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-800 dark:text-rose-200">
              [ACCESS BARRIER]: {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-slate-500 font-mono">
              [ QUERYING AUTHORIZED GUARDIAN-STUDENT RELATIONSHIPS... ]
            </div>
          ) : children.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              No students linked to your guardian account. Please contact the school administrator.
            </div>
          ) : (
            <>
              {/* Multi-Child Selector Tabs */}
              <div className="flex gap-3 overflow-x-auto pb-1">
                {children.map((child) => {
                  const isSelected = child.id === selectedChildId;
                  return (
                    <div
                      key={child.id}
                      onClick={() => setSelectedChildId(child.id)}
                      className={`cursor-pointer border p-3 min-w-[200px] transition-colors ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex justify-between items-center text-[10px] mb-1">
                        <span className="font-bold text-blue-700 dark:text-blue-400">{child.admissionNo}</span>
                        <SquareBadge status={child.relation} variant="info" />
                      </div>
                      <div className="text-xs font-bold truncate text-slate-900 dark:text-white">{child.fullName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Class: {child.classSection}</div>
                    </div>
                  );
                })}
              </div>

              {/* Child Details 360 View */}
              {selectedChild && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <SquareCard title="Student Profile">
                    <div className="space-y-2 text-xs pt-2">
                      <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-1">
                        <span className="text-slate-500 dark:text-slate-400">FULL NAME:</span>
                        <strong className="text-slate-900 dark:text-white">{selectedChild.fullName}</strong>
                      </div>
                      <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-1">
                        <span className="text-slate-500 dark:text-slate-400">ADMISSION NO:</span>
                        <strong className="text-blue-700 dark:text-blue-400">{selectedChild.admissionNo}</strong>
                      </div>
                      <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-1">
                        <span className="text-slate-500 dark:text-slate-400">CLASS & SECTION:</span>
                        <span className="text-slate-900 dark:text-white font-bold">{selectedChild.classSection}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">STATUS:</span>
                        <SquareBadge status={selectedChild.status} variant="active" />
                      </div>
                    </div>
                  </SquareCard>

                  <SquareCard title="Academic Progress & Marksheet">
                    <div className="space-y-3 pt-2 text-xs">
                      <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                        CBSE Continuous Comprehensive Evaluation (CCE) formatted report cards with weighted term scores.
                      </p>
                      <SquareButton
                        variant="primary"
                        size="md"
                        className="w-full"
                        onClick={() => router.push(`/portal/report-card?studentId=${selectedChild.id}`)}
                      >
                        Open Official CBSE Report Card
                      </SquareButton>
                    </div>
                  </SquareCard>

                  <SquareCard title="Fee Ledger & Invoices">
                    <div className="space-y-3 pt-2 text-xs">
                      <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                        View head-wise fee deductions, automated sibling concessions, and payment receipts.
                      </p>
                      <SquareButton
                        variant="outline"
                        size="md"
                        className="w-full"
                        onClick={() => router.push(`/portal/fees?studentId=${selectedChild.id}`)}
                      >
                        View Invoices & Receipts
                      </SquareButton>
                    </div>
                  </SquareCard>

                  <div className="md:col-span-3">
                    <SquareCard title="Recent Attendance Log (Last 30 Recorded Days)">
                      {!attendanceSummary || attendanceSummary.total === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                          No attendance records marked yet for {selectedChild.fullName}.
                        </p>
                      ) : (
                        <div className="space-y-3 pt-1">
                          <div className="flex flex-wrap gap-3 text-xs font-mono">
                            <span className="px-2.5 py-1 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold">
                              Present: {attendanceSummary.present}
                            </span>
                            <span className="px-2.5 py-1 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold">
                              Absent: {attendanceSummary.absent}
                            </span>
                            <span className="px-2.5 py-1 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-bold">
                              Late: {attendanceSummary.late}
                            </span>
                            <span className="px-2.5 py-1 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold">
                              Half-Day: {attendanceSummary.halfDay}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {attendanceRecords.slice(0, 14).map((r) => (
                              <div
                                key={r.id}
                                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 text-[11px] font-mono flex items-center gap-2"
                              >
                                <span className="text-slate-600 dark:text-slate-300">{r.date}</span>
                                <SquareBadge
                                  status={r.status}
                                  variant={r.status === 'PRESENT' ? 'active' : r.status === 'ABSENT' ? 'danger' : 'warning'}
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </SquareCard>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </SquareLayout>
    );
  }
