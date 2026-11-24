'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getCurrentUser, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareHeader, UserSession } from '@/components/ui/SquareHeader';
import { SquareSidebar } from '@/components/ui/SquareSidebar';
import { SquareCard, SquareButton, SquareBadge } from '@/components/ui/SquarePrimitives';

interface OverviewData {
  schoolName: string;
  schoolCode: string;
  stats: {
    studentCount: number;
    staffCount: number;
    todayAttendancePresent: number;
    totalCollectionRupees: string;
    pendingDuesRupees: string;
    invoiceCount: number;
  };
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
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

        const userSession: UserSession = {
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        };
        setSession(userSession);

        const overview = await fetchWithAuth<OverviewData>('/v1/school/overview');
        setData(overview);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to load dashboard';
        setError(msg);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [router]);

  const handleLogout = () => {
    clearClientSession();
    router.push('/login');
  };

  const handleSwitchSchool = (schoolId: string) => {
    setActiveSchoolId(schoolId);
    window.location.reload();
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col font-mono text-slate-100">
      <SquareHeader session={session} onLogout={handleLogout} onSwitchSchool={handleSwitchSchool} />

      <div className="flex-1 flex overflow-hidden">
        <SquareSidebar currentRole={session?.role} isSaasAdmin={session?.isSaasAdmin} />

        <main className="flex-1 p-6 overflow-y-auto space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-white">
                Executive Leadership Dashboard
              </h1>
              <p className="text-xs text-slate-400">
                School Operations & Financial Performance Overview // {data?.schoolName || '...'}
              </p>
            </div>
            <div className="flex gap-2">
              <SquareButton variant="primary" size="sm" onClick={() => router.push('/admin/students')}>
                Student Directory
              </SquareButton>
              <SquareButton variant="secondary" size="sm" onClick={() => router.push('/admin/students/import')}>
                Bulk CSV Import
              </SquareButton>
            </div>
          </div>

          {error && (
            <div className="bg-red-950/80 border border-red-600 p-3 text-xs text-red-200">
              [SYSTEM ERROR]: {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-slate-500 font-mono">
              [ QUERYING ENCRYPTED MULTI-TENANT LEDGER... ]
            </div>
          ) : (
            <>
              {/* Metrics Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <SquareCard>
                  <div className="text-[11px] text-slate-400 uppercase tracking-wider">Enrolled Students</div>
                  <div className="text-2xl font-bold text-white mt-1">{data?.stats.studentCount ?? 0}</div>
                  <div className="text-[10px] text-emerald-400 mt-1">● 100% Active in Roster</div>
                </SquareCard>

                <SquareCard>
                  <div className="text-[11px] text-slate-400 uppercase tracking-wider">Staff On Duty</div>
                  <div className="text-2xl font-bold text-white mt-1">{data?.stats.staffCount ?? 0}</div>
                  <div className="text-[10px] text-blue-400 mt-1">● Teaching & Administration</div>
                </SquareCard>

                <SquareCard>
                  <div className="text-[11px] text-slate-400 uppercase tracking-wider">Today Attendance</div>
                  <div className="text-2xl font-bold text-white mt-1">
                    {data?.stats.todayAttendancePresent ?? 0}
                  </div>
                  <div className="text-[10px] text-emerald-400 mt-1">● Marked Present Today</div>
                </SquareCard>

                <SquareCard>
                  <div className="text-[11px] text-slate-400 uppercase tracking-wider">Fee Collection</div>
                  <div className="text-2xl font-bold text-emerald-400 mt-1">
                    ₹{data?.stats.totalCollectionRupees ?? '0.00'}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">
                    Pending Dues: ₹{data?.stats.pendingDuesRupees ?? '0.00'}
                  </div>
                </SquareCard>
              </div>

              {/* Quick Operation Panels */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SquareCard
                  title="Administrative Actions"
                  subtitle="Fast navigation to day-to-day operational modules"
                >
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/students')}>
                      Manage Students
                    </SquareButton>
                    <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/students/import')}>
                      Import Student CSV
                    </SquareButton>
                    <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/staff')}>
                      Staff Roster
                    </SquareButton>
                    <SquareButton variant="outline" size="sm" onClick={() => router.push('/finance/cashier')}>
                      Cashier Fee Counter
                    </SquareButton>
                  </div>
                </SquareCard>

                <SquareCard
                  title="Tenancy & Security Status"
                  subtitle="Active policy boundaries & compliance metrics"
                >
                  <div className="space-y-2 pt-2 text-xs">
                    <div className="flex justify-between border-b border-slate-800 pb-1.5">
                      <span className="text-slate-400">DATABASE TENANT ISOLATION:</span>
                      <span className="text-emerald-400 font-bold">FORCE ROW-LEVEL SECURITY</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-800 pb-1.5">
                      <span className="text-slate-400">CLIENT CACHE POLICY:</span>
                      <span className="text-emerald-400 font-bold">NO-PERSISTENT-SENSITIVE-CACHE</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-800 pb-1.5">
                      <span className="text-slate-400">FINANCIAL INTEGRITY:</span>
                      <span className="text-blue-400 font-bold">INTEGER PAISE (BIGINT)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">SECURITY LOCKOUT ON DROP:</span>
                      <span className="text-emerald-400 font-bold">ENABLED (15s HEARTBEAT)</span>
                    </div>
                  </div>
                </SquareCard>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
