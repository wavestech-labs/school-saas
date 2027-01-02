'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarCheck, IndianRupee, Megaphone, ShieldCheck, Users } from 'lucide-react';
import { getAuthToken, fetchWithAuth, getActiveRole, clearClientSession } from '@/lib/api';
import { LoginCard } from '@/components/auth/LoginCard';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const FEATURES = [
  {
    icon: Users,
    title: 'Students & Admissions',
    description: 'Searchable student directory, bulk CSV import, class promotion, and printable ID cards.',
  },
  {
    icon: CalendarCheck,
    title: 'Attendance & Exams',
    description: 'Daily class roll-call, exam marks entry grid, and official CBSE report cards.',
  },
  {
    icon: IndianRupee,
    title: 'Fees & Billing',
    description: 'Fee structures, cashier counter collections, and verifiable payment receipts.',
  },
  {
    icon: Megaphone,
    title: 'Notices & Communication',
    description: 'School notice board, WhatsApp homework sharing, and parent/teacher role portals.',
  },
];

export default function Home() {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    async function routeAuthenticatedUser() {
      const token = getAuthToken();
      if (!token) {
        setCheckingSession(false);
        return;
      }
      try {
        const res = await fetchWithAuth<{
          valid: boolean;
          user: { isSaasAdmin: boolean };
          memberships: Array<{ role: string }>;
        }>('/v1/session/verify');
        if (!res.valid) {
          clearClientSession();
          setCheckingSession(false);
          return;
        }
        if (res.user.isSaasAdmin) {
          router.replace('/saas-admin');
          return;
        }
        const role = getActiveRole() || res.memberships[0]?.role || '';
        if (role === 'TEACHER' || role === 'CLASS_TEACHER') {
          router.replace('/teacher/attendance');
        } else if (role === 'EXAM_CONTROLLER' || role === 'ACADEMIC_COORDINATOR') {
          router.replace('/teacher/marks');
        } else if (role === 'ADMISSION_OFFICER') {
          router.replace('/admin/students');
        } else if (role === 'ACCOUNTANT') {
          router.replace('/finance/cashier');
        } else if (role === 'PARENT' || role === 'STUDENT') {
          router.replace('/portal/children');
        } else {
          router.replace('/admin/dashboard');
        }
      } catch {
        clearClientSession();
        setCheckingSession(false);
      }
    }
    routeAuthenticatedUser();
  }, [router]);

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600 dark:border-slate-800 dark:border-t-blue-400" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 font-sans text-slate-900 transition-colors dark:from-slate-950 dark:via-[#091124] dark:to-slate-950 dark:text-slate-100">
      {/* Full-Width Enterprise Top Bar */}
      <header className="w-full border-b border-slate-200/80 bg-white/85 backdrop-blur-sm dark:border-slate-800/80 dark:bg-slate-900/80">
        <div className="mx-auto flex w-full max-w-[1380px] items-center justify-between px-5 py-3 sm:px-8 lg:px-10">
          <div className="flex items-center gap-3">
            <img src="/wavesedu-logo.png" alt="WavesEdu" className="h-9 w-9 rounded-xl shadow-sm" />
            <div>
              <span className="block text-[16px] font-semibold leading-tight tracking-tight text-slate-900 dark:text-white">
                WavesEdu
              </span>
              <span className="block text-[12px] text-slate-500 dark:text-slate-400">
                School Management Platform
              </span>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      {/* Main Split Hero: Wide, Balanced, Zero Dead Margin */}
      <main className="mx-auto grid w-full max-w-[1380px] flex-1 grid-cols-1 items-center gap-8 px-5 py-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12 lg:px-10 lg:py-10">
        {/* Left: Product Overview */}
        <section className="space-y-6">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[12px] font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Enterprise School ERP
            </span>
            <h1 className="max-w-2xl text-3xl font-semibold leading-[1.15] tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[42px] lg:text-[46px]">
              Modern school management, built for clarity.
            </h1>
            <p className="max-w-2xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
              WavesEdu brings admissions, daily attendance, exam grading, fee collection, and parent communication into one secure, role-based workspace for schools.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div
                  key={feature.title}
                  className="flex h-full items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-sm transition hover:border-blue-200 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-blue-800/70"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                      {feature.title}
                    </h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
                      {feature.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-[13px] text-slate-500 dark:text-slate-400">
            <span>✓ Role-based access</span>
            <span>✓ Isolated school workspaces</span>
            <span>✓ Light &amp; dark themes</span>
          </div>
        </section>

        {/* Right: Embedded Real Login Window */}
        <section aria-label="Sign in" className="flex w-full justify-center lg:justify-end">
          <LoginCard compact />
        </section>
      </main>

      {/* Full-Width Subtle Footer */}
      <footer className="w-full border-t border-slate-200/80 bg-white/70 py-3.5 text-center text-[13px] text-slate-500 dark:border-slate-800/80 dark:bg-slate-900/60 dark:text-slate-400">
        Powered by <span className="font-semibold text-slate-700 dark:text-slate-200">Waves Technology</span>
      </footer>
    </div>
  );
}
