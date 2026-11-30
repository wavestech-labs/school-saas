'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import {
  BellSvg,
  NotificationFeedResponse,
  PendingTask,
  RealNotification,
} from '@/components/ui/NotificationCenter';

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

interface SetupStatus {
  isSetupComplete: boolean;
  schoolName: string;
  currentAcademicYear: { id: string; name: string } | null;
  counts: {
    academicYears: number;
    classes: number;
    sections: number;
    subjects: number;
    staff: number;
    feeHeads: number;
    students: number;
  };
  pendingStages: string[];
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [data, setData] = useState<OverviewData | null>(null);
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
  const [notifications, setNotifications] = useState<RealNotification[]>([]);
  const [pendingTasks, setPendingTasks] = useState<PendingTask[]>([]);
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

        const [overview, setup, notifFeed] = await Promise.all([
          fetchWithAuth<OverviewData>('/v1/school/overview'),
          fetchWithAuth<SetupStatus>('/v1/school/setup-status').catch(() => null),
          fetchWithAuth<NotificationFeedResponse>('/v1/school/notifications').catch(() => null),
        ]);

        setData(overview);
        setSetupStatus(setup);
        if (notifFeed) {
          setNotifications(notifFeed.notifications || []);
          setPendingTasks(notifFeed.pendingTasks || []);
        }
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

  const completedStages = 5 - (setupStatus?.pendingStages.length ?? 3);
  const progressPercent = Math.round((completedStages / 5) * 100);

  return (
    <SquareLayout session={session} onLogout={handleLogout} onSwitchSchool={handleSwitchSchool}>
      <div className="space-y-5">
        {error && (
          <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-4 rounded-2xl text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
            <span>[System Error]: {error}</span>
            <button onClick={() => setError(null)} className="text-rose-500 font-bold">✕</button>
          </div>
        )}

        {/* Page-Level Working Notifications & Pending Tasks Card (Welcome Banner Removed) */}
        <div
          id="page-notification-card"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <BellSvg className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                  Important Notifications & Pending Tasks
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {pendingTasks.length} pending task(s) &bull; {notifications.filter((n) => !n.isRead).length} unread update(s)
                </p>
              </div>
            </div>
            {notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                onClick={async () => {
                  await fetchWithAuth('/v1/school/notifications/read-all', { method: 'POST', body: '{}' });
                  setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>

          {(pendingTasks.length > 0 || notifications.length > 0) ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {pendingTasks.slice(0, 4).map((task) => (
                <div
                  key={task.id}
                  className="p-3 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/30 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{task.title}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">{task.message}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => router.push(task.actionHref)}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold shrink-0"
                  >
                    Resolve &rarr;
                  </button>
                </div>
              ))}
              {notifications.slice(0, 4).map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                    n.isRead
                      ? 'border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 opacity-80'
                      : 'border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/30'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{n.title}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">{n.message}</div>
                  </div>
                  {n.actionHref && (
                    <button
                      type="button"
                      onClick={() => router.push(n.actionHref!)}
                      className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                    >
                      Open &rarr;
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              No pending tasks or unread notifications.
            </div>
          )}
        </div>

          {/* Progressive Guided Setup Wizard (Real Prerequisite Tracking) */}
          {setupStatus && !setupStatus.isSetupComplete && (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-6">
              {/* Wizard Top Banner */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60">
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center text-lg shadow-md shadow-blue-500/20 shrink-0">
                    🎓
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Academic Foundation Setup</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 max-w-xl">
                      Configure your school&apos;s academic foundation to unlock student enrolment, attendance, examination marks, and cashier counter operations.
                    </p>
                  </div>
                </div>

                {/* Real Progress Bar & Actions */}
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                      {completedStages} of 5 Core Prerequisites Satisfied
                    </span>
                    <div className="w-36 h-2 bg-blue-200/60 dark:bg-slate-700 rounded-full overflow-hidden mt-1.5 ml-auto">
                      <div className="h-full bg-blue-600 rounded-full transition-all duration-500" style={{ width: `${progressPercent}%` }}></div>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-blue-600 dark:text-blue-400">{progressPercent}%</span>
                  <button
                    onClick={() => router.push('/finance/structures')}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-sm transition"
                  >
                    Configure Foundation →
                  </button>
                </div>
              </div>

              {/* 5 Real Stage Status Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-3.5">
                {/* Stage 1: Session */}
                <div className="p-4 rounded-2xl bg-[#fff7ed] dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold text-amber-700 dark:text-amber-400 uppercase tracking-wider">01 SESSION</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${setupStatus.counts.academicYears > 0 ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-amber-100 text-amber-800 border border-amber-300'}`}>
                      {setupStatus.counts.academicYears > 0 ? 'Ready' : 'Pending'}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                      {setupStatus.currentAcademicYear?.name || 'No Session'}
                    </span>
                    <button onClick={() => router.push('/finance/structures')} className="text-[10px] font-bold text-amber-700 dark:text-amber-400 hover:underline mt-1 block">
                      {setupStatus.counts.academicYears > 0 ? 'Manage Session →' : '+ Setup Session'}
                    </button>
                  </div>
                </div>

                {/* Stage 2: Classes */}
                <div className="p-4 rounded-2xl bg-[#f0fdf4] dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">02 CLASSES</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${setupStatus.counts.classes > 0 ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-amber-100 text-amber-800 border border-amber-300'}`}>
                      {setupStatus.counts.classes > 0 ? 'Ready' : 'Pending'}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                      {setupStatus.counts.classes} Configured
                    </span>
                    <button onClick={() => router.push('/admin/students')} className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline mt-1 block">
                      View Classes →
                    </button>
                  </div>
                </div>

                {/* Stage 3: Sections */}
                <div className="p-4 rounded-2xl bg-[#f0f9ff] dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold text-sky-700 dark:text-sky-400 uppercase tracking-wider">03 SECTIONS</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${setupStatus.counts.sections > 0 ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-amber-100 text-amber-800 border border-amber-300'}`}>
                      {setupStatus.counts.sections > 0 ? 'Ready' : 'Pending'}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                      {setupStatus.counts.sections} Sections
                    </span>
                    <button onClick={() => router.push('/admin/students')} className="text-[10px] font-bold text-sky-700 dark:text-sky-400 hover:underline mt-1 block">
                      View Sections →
                    </button>
                  </div>
                </div>

                {/* Stage 4: Faculty */}
                <div className="p-4 rounded-2xl bg-[#faf5ff] dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold text-purple-700 dark:text-purple-400 uppercase tracking-wider">04 FACULTY</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${setupStatus.counts.staff > 0 ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-purple-100 text-purple-800 border border-purple-300'}`}>
                      {setupStatus.counts.staff > 0 ? 'Ready' : 'Optional'}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                      {setupStatus.counts.staff} Teachers
                    </span>
                    <button onClick={() => router.push('/admin/staff')} className="text-[10px] font-bold text-purple-700 dark:text-purple-400 hover:underline mt-1 block">
                      Staff Roster →
                    </button>
                  </div>
                </div>

                {/* Stage 5: Fee Heads */}
                <div className="p-4 rounded-2xl bg-[#fffbeb] dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800/60 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold text-amber-700 dark:text-amber-400 uppercase tracking-wider">05 FEE HEADS</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${setupStatus.counts.feeHeads > 0 ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-amber-100 text-amber-800 border border-amber-300'}`}>
                      {setupStatus.counts.feeHeads > 0 ? 'Ready' : 'Pending'}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                      {setupStatus.counts.feeHeads} Categories
                    </span>
                    <button onClick={() => router.push('/finance/structures')} className="text-[10px] font-bold text-amber-700 dark:text-amber-400 hover:underline mt-1 block">
                      Configure Fees →
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4 Real Metric KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
            {/* KPI 1: Students */}
            <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col justify-between hover:shadow-md transition">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400">Enrolled Students</span>
                <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center text-sm">
                  👥
                </div>
              </div>
              <div className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white pt-2">
                {data?.stats.studentCount ?? 0}
              </div>
              <button
                onClick={() => router.push('/admin/students')}
                className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline pt-2 text-left"
              >
                Manage Students →
              </button>
            </div>

            {/* KPI 2: Staff */}
            <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col justify-between hover:shadow-md transition">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400">Staff on Duty</span>
                <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400 flex items-center justify-center text-sm">
                  💼
                </div>
              </div>
              <div className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white pt-2">
                {data?.stats.staffCount ?? 0}
              </div>
              <button
                onClick={() => router.push('/admin/staff')}
                className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:underline pt-2 text-left"
              >
                Staff Roster →
              </button>
            </div>

            {/* KPI 3: Attendance */}
            <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col justify-between hover:shadow-md transition">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400">Today Attendance</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-sm">
                  🗓
                </div>
              </div>
              <div className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white pt-2">
                {data?.stats.todayAttendancePresent ?? 0}
              </div>
              <button
                onClick={() => router.push('/teacher/attendance')}
                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline pt-2 text-left"
              >
                Class Roll-Call Grid →
              </button>
            </div>

            {/* KPI 4: Finance Collection */}
            <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col justify-between hover:shadow-md transition">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400">Fee Collection</span>
                <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center text-sm">
                  ₹
                </div>
              </div>
              <div className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white pt-2">
                ₹{data?.stats.totalCollectionRupees ?? '0.00'}
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pending: ₹{data?.stats.pendingDuesRupees ?? '0.00'}
                </span>
                <button
                  onClick={() => router.push('/finance/cashier')}
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline"
                >
                  Cashier Counter →
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Dual Panels: Administrative Actions & Tenancy Status */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Panel 1: Administrative Actions */}
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Administrative Actions</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Direct access to daily operational modules</p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <button
                  onClick={() => router.push('/admin/students/import')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-emerald-50 dark:bg-slate-800/60 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex flex-col items-center text-center gap-2 transition"
                >
                  <span className="text-xl">📤</span>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Bulk Import</span>
                </button>

                <button
                  onClick={() => router.push('/admin/students/promote')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-blue-50 dark:bg-slate-800/60 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex flex-col items-center text-center gap-2 transition"
                >
                  <span className="text-xl">🎓</span>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Class Promotion</span>
                </button>

                <button
                  onClick={() => router.push('/admin/staff/mapping')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-purple-50 dark:bg-slate-800/60 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex flex-col items-center text-center gap-2 transition"
                >
                  <span className="text-xl">🗺️</span>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Faculty Mapping</span>
                </button>

                <button
                  onClick={() => router.push('/admin/audit')}
                  className="p-3.5 rounded-2xl bg-slate-50 hover:bg-amber-50 dark:bg-slate-800/60 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex flex-col items-center text-center gap-2 transition"
                >
                  <span className="text-xl">📜</span>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Audit Ledger</span>
                </button>
              </div>
            </div>

            {/* Panel 2: School Ledger & Academic Summary */}
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">School Ledger & Academic Summary</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Verified system counters & active institutional records</p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950 dark:text-emerald-400 dark:border-emerald-700 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Verified Ledger
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">School Code:</span>
                  <span className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 block font-mono">
                    {data?.schoolCode || 'N/A'}
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Active Academic Year:</span>
                  <span className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 block">
                    {setupStatus?.currentAcademicYear?.name || 'Pending Creation'}
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Classes & Divisions:</span>
                  <span className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 block">
                    {setupStatus?.counts.classes || 0} Classes / {setupStatus?.counts.sections || 0} Sections
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Total Issued Invoices:</span>
                  <span className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 block">
                    {data?.stats.invoiceCount || 0} Invoices
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </SquareLayout>
  );
}
