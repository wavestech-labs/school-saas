'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Briefcase,
  CalendarCheck,
  ClipboardList,
  GraduationCap,
  IdCard,
  IndianRupee,
  Megaphone,
  MessageCircle,
  Network,
  Receipt,
  ScrollText,
  Settings,
  ShieldCheck,
  TrendingUp,
  Upload,
  Users,
} from 'lucide-react';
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
  const [notifError, setNotifError] = useState<string | null>(null);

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
        } else {
          setNotifError('Notifications could not be loaded right now.');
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

  const setupStages = setupStatus
    ? [
        {
          step: '01 SESSION',
          ready: setupStatus.counts.academicYears > 0,
          value: setupStatus.currentAcademicYear?.name || 'No Session',
          action: setupStatus.counts.academicYears > 0 ? 'Manage Session →' : '+ Setup Session',
          href: '/finance/structures',
          tone: 'border-amber-200 bg-amber-50/60 dark:border-amber-800/60 dark:bg-amber-950/25',
        },
        {
          step: '02 CLASSES',
          ready: setupStatus.counts.classes > 0,
          value: `${setupStatus.counts.classes} Configured`,
          action: 'View Classes →',
          href: '/admin/students',
          tone: 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-800/60 dark:bg-emerald-950/25',
        },
        {
          step: '03 SECTIONS',
          ready: setupStatus.counts.sections > 0,
          value: `${setupStatus.counts.sections} Sections`,
          action: 'View Sections →',
          href: '/admin/students',
          tone: 'border-sky-200 bg-sky-50/60 dark:border-sky-800/60 dark:bg-sky-950/25',
        },
        {
          step: '04 FACULTY',
          ready: setupStatus.counts.staff > 0,
          value: `${setupStatus.counts.staff} Teachers`,
          action: 'Staff Roster →',
          href: '/admin/staff',
          tone: 'border-purple-200 bg-purple-50/60 dark:border-purple-800/60 dark:bg-purple-950/25',
        },
        {
          step: '05 FEE HEADS',
          ready: setupStatus.counts.feeHeads > 0,
          value: `${setupStatus.counts.feeHeads} Categories`,
          action: 'Configure Fees →',
          href: '/finance/structures',
          tone: 'border-yellow-200 bg-yellow-50/60 dark:border-yellow-800/60 dark:bg-yellow-950/25',
        },
      ]
    : [];
  const completedStages = setupStages.filter((stage) => stage.ready).length;
  const progressPercent = setupStages.length > 0 ? Math.round((completedStages / setupStages.length) * 100) : 0;
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <SquareLayout
      session={session}
      onLogout={handleLogout}
      onSwitchSchool={handleSwitchSchool}
      mainClassName="flex-1 overflow-y-auto min-w-0 min-h-0 custom-scrollbar p-4 sm:p-5 lg:p-6 space-y-4"
    >
      <div className="mx-auto max-w-[1440px] space-y-4">
        {/* Clean Compact Dashboard Header */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="ms-page-title text-slate-900 dark:text-white">
                School Overview
              </h2>
              {data?.schoolCode && (
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  {data.schoolCode}
                </span>
              )}
              {setupStatus?.currentAcademicYear?.name && (
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                  AY {setupStatus.currentAcademicYear.name}
                </span>
              )}
            </div>
            <p className="mt-0.5 ms-supporting text-slate-500 dark:text-slate-400">
              Live enrollment, attendance, fees, quick actions, and tasks at a glance.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => router.push('/finance/cashier')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-500"
            >
              <IndianRupee className="h-4 w-4" />
              Collect Fee
            </button>
            <button
              type="button"
              onClick={() => router.push('/teacher/attendance')}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Take Attendance
            </button>
            <button
              type="button"
              onClick={() => router.push('/admin/students')}
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-500"
            >
              Manage Students
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
            <span>{error}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => setError(null)}
              className="font-semibold text-rose-600 hover:text-rose-800 dark:text-rose-300 dark:hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        {/* ABOVE-THE-FOLD PRIMARY WORKSPACE: Main Content (KPIs + Quick Actions) + Self-Scrolling Right Notifications Side Window */}
        <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_350px]">
          {/* Left Main Column */}
          <div className="min-w-0 space-y-4">
            {/* 4 Compact Real Metric KPI Cards */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Enrolled Students</span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                    <Users className="h-4 w-4" />
                  </span>
                </div>
                <div className="pt-2 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                  {loading ? '—' : data?.stats.studentCount ?? 0}
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/admin/students')}
                  className="mt-1.5 inline-flex items-center gap-1 text-left text-[12px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Manage <ArrowRight className="h-3 w-3" />
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Staff on Duty</span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950 dark:text-purple-400">
                    <Briefcase className="h-4 w-4" />
                  </span>
                </div>
                <div className="pt-2 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                  {loading ? '—' : data?.stats.staffCount ?? 0}
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/admin/staff')}
                  className="mt-1.5 inline-flex items-center gap-1 text-left text-[12px] font-semibold text-purple-600 hover:underline dark:text-purple-400"
                >
                  Staff Roster <ArrowRight className="h-3 w-3" />
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Today Attendance</span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                    <CalendarCheck className="h-4 w-4" />
                  </span>
                </div>
                <div className="pt-2 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                  {loading ? '—' : data?.stats.todayAttendancePresent ?? 0}
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/teacher/attendance')}
                  className="mt-1.5 inline-flex items-center gap-1 text-left text-[12px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  Roll-Call <ArrowRight className="h-3 w-3" />
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Fee Collection</span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
                    <IndianRupee className="h-4 w-4" />
                  </span>
                </div>
                <div className="pt-2 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white truncate">
                  {loading ? '—' : `₹${data?.stats.totalCollectionRupees ?? '0.00'}`}
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="truncate text-[12px] text-slate-500 dark:text-slate-400">
                    Due: ₹{data?.stats.pendingDuesRupees ?? '0.00'}
                  </span>
                  <button
                    type="button"
                    onClick={() => router.push('/finance/cashier')}
                    className="shrink-0 text-[12px] font-semibold text-amber-600 hover:underline dark:text-amber-400"
                  >
                    Cashier →
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Actions — Always Front & Center (Above the Fold) */}
            <div
              id="dashboard-quick-actions"
              className="space-y-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="ms-card-heading text-slate-900 dark:text-white">Quick Actions</h3>
                  <p className="mt-0.5 ms-supporting text-slate-500 dark:text-slate-400">
                    Direct shortcuts to daily school operations
                  </p>
                </div>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[12px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  14 modules
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {[
                  { label: 'Collect Fee', href: '/finance/cashier', icon: <IndianRupee className="h-5 w-5 text-amber-600 dark:text-amber-400" /> },
                  { label: 'Fee Setup', href: '/finance/structures', icon: <Receipt className="h-5 w-5 text-orange-600 dark:text-orange-400" /> },
                  { label: 'Attendance', href: '/teacher/attendance', icon: <CalendarCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" /> },
                  { label: 'Exam Marks', href: '/teacher/marks', icon: <ClipboardList className="h-5 w-5 text-indigo-600 dark:text-indigo-400" /> },
                  { label: 'Homework WA', href: '/teacher/homework', icon: <MessageCircle className="h-5 w-5 text-green-600 dark:text-green-400" /> },
                  { label: 'Notices', href: '/admin/notices', icon: <Megaphone className="h-5 w-5 text-amber-500 dark:text-amber-400" /> },
                  { label: 'Students', href: '/admin/students', icon: <Users className="h-5 w-5 text-blue-600 dark:text-blue-400" /> },
                  { label: 'Bulk Import', href: '/admin/students/import', icon: <Upload className="h-5 w-5 text-teal-600 dark:text-teal-400" /> },
                  { label: 'ID Cards', href: '/admin/id-cards', icon: <IdCard className="h-5 w-5 text-cyan-600 dark:text-cyan-400" /> },
                  { label: 'Promotion', href: '/admin/students/promote', icon: <TrendingUp className="h-5 w-5 text-sky-600 dark:text-sky-400" /> },
                  { label: 'Staff Roster', href: '/admin/staff', icon: <Briefcase className="h-5 w-5 text-purple-600 dark:text-purple-400" /> },
                  { label: 'Faculty Map', href: '/admin/staff/mapping', icon: <Network className="h-5 w-5 text-violet-600 dark:text-violet-400" /> },
                  { label: 'Audit Ledger', href: '/admin/audit', icon: <ScrollText className="h-5 w-5 text-slate-600 dark:text-slate-400" /> },
                  { label: 'School Profile', href: '/admin/school-profile', icon: <Settings className="h-5 w-5 text-rose-600 dark:text-rose-400" /> },
                ].map((action) => (
                  <button
                    key={action.href}
                    type="button"
                    onClick={() => router.push(action.href)}
                    className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-3 text-center transition hover:border-blue-300 hover:bg-blue-50/60 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700/80 dark:bg-slate-800/50 dark:hover:border-blue-500/50 dark:hover:bg-slate-800"
                  >
                    {action.icon}
                    <span className="text-[13px] font-medium text-slate-800 dark:text-slate-200">{action.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Side Window: Self-Scrolling Notifications & Pending Tasks (Matches Left Column Height on Desktop) */}
          <div className="relative min-h-[340px] xl:min-h-0">
            <aside
              id="page-notification-card"
              aria-label="Notifications and Pending Tasks"
              className="flex h-full max-h-[420px] flex-col rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:absolute xl:inset-0 xl:max-h-none"
            >
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    <BellSvg className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="ms-card-heading truncate text-slate-900 dark:text-white">
                      Notifications & Tasks
                    </h3>
                    <p className="text-[12px] text-slate-500 dark:text-slate-400">
                      {pendingTasks.length} pending · {unreadCount} unread
                    </p>
                  </div>
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      setNotifError(null);
                      try {
                        await fetchWithAuth('/v1/school/notifications/read-all', { method: 'POST', body: '{}' });
                        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                      } catch (err) {
                        setNotifError(err instanceof Error ? err.message : 'Unable to mark notifications as read.');
                      }
                    }}
                    className="shrink-0 text-[12px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Mark read
                  </button>
                )}
              </div>

              {notifError && (
                <div role="alert" className="mx-4 mt-3 shrink-0 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  {notifError}
                </div>
              )}

              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4 custom-scrollbar">
                {pendingTasks.length > 0 || notifications.length > 0 ? (
                  <>
                    {pendingTasks.map((task) => (
                      <div
                        key={task.id}
                        className="space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 dark:border-amber-800/60 dark:bg-amber-950/30"
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-slate-900 dark:text-white leading-snug">{task.title}</div>
                          <div className="mt-0.5 text-[12px] text-slate-600 dark:text-slate-400 leading-snug">{task.message}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => router.push(task.actionHref)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[12px] font-semibold text-white transition hover:bg-amber-500"
                        >
                          Resolve <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`space-y-1.5 rounded-xl border p-3 ${
                          n.isRead
                            ? 'border-slate-200/70 bg-slate-50/50 opacity-80 dark:border-slate-800 dark:bg-slate-800/30'
                            : 'border-blue-200 bg-blue-50/40 dark:border-blue-800 dark:bg-blue-950/30'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-slate-900 dark:text-white leading-snug">{n.title}</div>
                          <div className="mt-0.5 text-[12px] text-slate-600 dark:text-slate-400 leading-snug">{n.message}</div>
                        </div>
                        {n.actionHref && (
                          <button
                            type="button"
                            onClick={() => router.push(n.actionHref!)}
                            className="text-[12px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                          >
                            Open →
                          </button>
                        )}
                      </div>
                    ))}
                  </>
                ) : (
                  <div className="py-6 text-center text-[13px] text-slate-500 dark:text-slate-400">
                    All caught up — no pending tasks or unread notifications.
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>

        {/* BELOW THE FOLD: Guided Setup Wizard (only while incomplete) */}
        {setupStatus && !setupStatus.isSetupComplete && (
          <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
            <div className="flex flex-col gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 dark:border-blue-900/60 dark:bg-blue-950/40 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-500/20">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="ms-card-heading text-slate-900 dark:text-white">Academic Foundation Setup</h3>
                  <p className="mt-0.5 max-w-xl ms-supporting text-slate-600 dark:text-slate-400">
                    Complete these prerequisites to unlock enrollment, attendance, exam marks, and cashier operations.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right">
                  <span className="block text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                    {completedStages} of 5 Ready
                  </span>
                  <div className="mt-1.5 ml-auto h-2 w-32 overflow-hidden rounded-full bg-blue-200/70 dark:bg-slate-700">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-500"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
                <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">{progressPercent}%</span>
                <button
                  type="button"
                  onClick={() => router.push('/finance/structures')}
                  className="shrink-0 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-500"
                >
                  Configure →
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {setupStages.map((stage) => (
                <div key={stage.step} className={`flex flex-col justify-between space-y-2.5 rounded-2xl border p-3.5 ${stage.tone}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      {stage.step}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        stage.ready
                          ? 'border border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'border border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {stage.ready ? 'Ready' : 'Pending'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[13px] font-semibold text-slate-900 dark:text-white">{stage.value}</span>
                    <button
                      type="button"
                      onClick={() => router.push(stage.href)}
                      className="mt-1 block text-[12px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
                    >
                      {stage.action}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Academic & Ledger Summary */}
        <div className="space-y-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="ms-card-heading text-slate-900 dark:text-white">Academic & Ledger Summary</h3>
              <p className="mt-0.5 ms-supporting text-slate-500 dark:text-slate-400">
                Verified system counters for this school
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" /> Verified
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200/60 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="block text-[12px] text-slate-500 dark:text-slate-400">School Code</span>
              <span className="mt-0.5 block font-mono text-sm font-semibold text-slate-900 dark:text-white">
                {data?.schoolCode || 'N/A'}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/60 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="block text-[12px] text-slate-500 dark:text-slate-400">Active Academic Year</span>
              <span className="mt-0.5 block text-sm font-semibold text-slate-900 dark:text-white">
                {setupStatus?.currentAcademicYear?.name || 'Pending Creation'}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/60 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="block text-[12px] text-slate-500 dark:text-slate-400">Classes & Sections</span>
              <span className="mt-0.5 block text-sm font-semibold text-slate-900 dark:text-white">
                {setupStatus?.counts.classes || 0} Classes / {setupStatus?.counts.sections || 0} Sections
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/60 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <span className="block text-[12px] text-slate-500 dark:text-slate-400">Issued Invoices</span>
              <span className="mt-0.5 block text-sm font-semibold text-slate-900 dark:text-white">
                {data?.stats.invoiceCount || 0} Invoices
              </span>
            </div>
          </div>
        </div>
      </div>
    </SquareLayout>
  );
}
