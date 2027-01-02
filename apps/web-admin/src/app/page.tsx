'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Award,
  Backpack,
  BookOpen,
  Calculator,
  CalendarCheck,
  Globe,
  GraduationCap,
  IndianRupee,
  Megaphone,
  PencilRuler,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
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
  const [redirecting, setRedirecting] = useState(false);

  useEffect(() => {
    async function routeAuthenticatedUser() {
      const token = getAuthToken();
      if (!token) return;
      setRedirecting(true);
      try {
        const res = await fetchWithAuth<{
          valid: boolean;
          user: { isSaasAdmin: boolean };
          memberships: Array<{ role: string }>;
        }>('/v1/session/verify');
        if (!res.valid) {
          clearClientSession();
          setRedirecting(false);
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
        setRedirecting(false);
      }
    }
    routeAuthenticatedUser();
  }, [router]);

  if (redirecting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gradient-to-br from-blue-50 via-white to-cyan-50/70 font-sans dark:from-[#030712] dark:via-[#08152f] dark:to-[#062033]">
        <div className="relative flex h-16 w-16 items-center justify-center">
          <div className="absolute inset-0 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600 dark:border-slate-700 dark:border-t-cyan-400" />
          <img src="/wavesedu-logo.png" alt="WavesEdu" className="h-10 w-10 rounded-xl shadow-sm" />
        </div>
        <p className="text-[14px] font-medium text-slate-600 dark:text-slate-300">
          Opening your workspace…
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-br from-blue-50 via-white to-cyan-50/70 font-sans text-slate-900 transition-colors dark:from-[#030712] dark:via-[#08152f] dark:to-[#062033] dark:text-slate-100">
      {/* Ambient Aurora & Flowing Waves Background */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-aurora-drift absolute -top-20 left-1/4 h-80 w-80 rounded-full bg-cyan-400/20 blur-3xl dark:bg-cyan-500/20" />
        <div className="animate-aurora-drift absolute top-1/4 -right-20 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl dark:bg-blue-600/20" style={{ animationDelay: '-4s' }} />
        <div className="animate-plane-glide absolute left-[12%] top-[12%] hidden text-blue-500/75 dark:text-blue-400/75 lg:block">
          <Send className="h-5 w-5" />
        </div>
        <svg
          viewBox="0 0 1440 220"
          preserveAspectRatio="none"
          className="animate-wave-drift absolute bottom-0 left-0 h-44 w-[115%] text-blue-500/15 dark:text-blue-400/15"
          fill="currentColor"
        >
          <path d="M0,128L60,117.3C120,107,240,85,360,90.7C480,96,600,128,720,138.7C840,149,960,139,1080,117.3C1200,96,1320,64,1380,48L1440,32L1440,220L0,220Z" />
        </svg>
        <svg
          viewBox="0 0 1440 220"
          preserveAspectRatio="none"
          className="animate-wave-drift absolute bottom-0 left-0 h-36 w-[115%] text-cyan-500/15 dark:text-cyan-400/15"
          style={{ animationDuration: '16s', animationDirection: 'reverse' }}
          fill="currentColor"
        >
          <path d="M0,160L80,144C160,128,320,96,480,106.7C640,117,800,171,960,170.7C1120,171,1280,117,1360,90.7L1440,64L1440,220L0,220Z" />
        </svg>
      </div>

      {/* Full-Width Glass Top Bar */}
      <header className="relative z-10 w-full border-b border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/75">
        <div className="flex w-full items-center justify-between px-4 py-3 sm:px-6">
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

      {/* Main Split Hero: Full-Width, Tight Margins, Starts Cleanly Below Header */}
      <main className="relative z-10 grid w-full flex-1 grid-cols-1 items-start gap-6 px-4 pt-6 pb-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-8 lg:pt-8">
        {/* Left: Product Overview + Orbiting 3D School Illustration */}
        <section className="space-y-5">
          <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
            <div className="animate-fade-up space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-white/80 px-3 py-1 text-[12px] font-semibold text-blue-700 shadow-sm backdrop-blur-sm dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Enterprise School ERP
              </span>
              <h1 className="text-4xl font-semibold leading-[1.1] tracking-[-0.03em] text-slate-900 dark:text-white sm:text-[48px] lg:text-[54px]">
                Where learning
                <br />
                meets{' '}
                <span className="text-blue-600 dark:text-blue-400">possibility.</span>
              </h1>
              <p className="max-w-xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                WavesEdu brings admissions, daily attendance, exam grading, fee collection, and parent communication into one secure, role-based workspace for schools.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px] font-medium text-slate-600 dark:text-slate-300">
                {['Admins', 'Teachers', 'Accountants', 'Parents', 'Students'].map((role) => (
                  <span
                    key={role}
                    className="rounded-full border border-slate-200/80 bg-white/80 px-2.5 py-0.5 backdrop-blur-sm dark:border-slate-700/80 dark:bg-slate-800/60"
                  >
                    {role}
                  </span>
                ))}
              </div>
            </div>

            {/* Stable 3D Students & Books Artwork inside 2 Clearly Visible Crossing School-Item Orbit Rings */}
            <div className="animate-fade-up relative flex items-center justify-center" style={{ animationDelay: '100ms' }}>
              <div className="relative flex h-[340px] w-full max-w-[440px] items-center justify-center">
                {/* Orbit Ring 1 (Clearly visible blue crossing circle, clockwise) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                >
                  <div className="animate-orbit-spin relative h-[320px] w-[320px] rounded-full border-2 border-blue-500/75 shadow-[0_0_20px_rgba(59,130,246,0.18)] dark:border-blue-400/75">
                    <div className="animate-orbit-counter absolute -top-5 left-1/2 -ml-5 flex h-10 w-10 items-center justify-center rounded-full border border-blue-200 bg-white text-blue-600 shadow-lg dark:border-blue-700 dark:bg-slate-900 dark:text-blue-400">
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <div className="animate-orbit-counter absolute -bottom-5 left-1/2 -ml-5 flex h-10 w-10 items-center justify-center rounded-full border border-indigo-200 bg-white text-indigo-600 shadow-lg dark:border-indigo-700 dark:bg-slate-900 dark:text-indigo-400">
                      <GraduationCap className="h-5 w-5" />
                    </div>
                    <div className="animate-orbit-counter absolute top-1/2 -right-5 -mt-5 flex h-10 w-10 items-center justify-center rounded-full border border-amber-200 bg-white text-amber-600 shadow-lg dark:border-amber-700 dark:bg-slate-900 dark:text-amber-400">
                      <PencilRuler className="h-5 w-5" />
                    </div>
                  </div>
                </div>

                {/* Orbit Ring 2 (Clearly visible cyan crossing ellipse + upright round school icons via outer ring) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
                  style={{ transform: 'rotate(38deg) scaleX(1.14) scaleY(0.72)' }}
                >
                  <div className="h-[330px] w-[330px] rounded-full border-2 border-cyan-500/80 shadow-[0_0_20px_rgba(6,182,212,0.2)] dark:border-cyan-400/75" />
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                >
                  <div
                    className="animate-orbit-counter relative h-[356px] w-[356px] rounded-full border border-dashed border-cyan-500/35 dark:border-cyan-400/35"
                    style={{ animationDuration: '28s' }}
                  >
                    <div className="animate-orbit-spin absolute -top-5 left-1/2 -ml-5 flex h-10 w-10 items-center justify-center rounded-full border border-emerald-200 bg-white text-emerald-600 shadow-lg dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-400" style={{ animationDuration: '28s' }}>
                      <Backpack className="h-5 w-5" />
                    </div>
                    <div className="animate-orbit-spin absolute -bottom-5 left-1/2 -ml-5 flex h-10 w-10 items-center justify-center rounded-full border border-cyan-200 bg-white text-cyan-600 shadow-lg dark:border-cyan-700 dark:bg-slate-900 dark:text-cyan-400" style={{ animationDuration: '28s' }}>
                      <Globe className="h-5 w-5" />
                    </div>
                    <div className="animate-orbit-spin absolute top-1/2 -left-5 -mt-5 flex h-10 w-10 items-center justify-center rounded-full border border-rose-200 bg-white text-rose-600 shadow-lg dark:border-rose-700 dark:bg-slate-900 dark:text-rose-400" style={{ animationDuration: '28s' }}>
                      <Calculator className="h-5 w-5" />
                    </div>
                  </div>
                </div>

                {/* Completely Stable Center Photo (never moves or overlaps orbital badges) */}
                <div className="relative z-10 overflow-hidden rounded-full border-4 border-white bg-white p-1.5 shadow-2xl ring-2 ring-blue-500/20 dark:border-slate-100">
                  <img
                    src="/wavesedu-hero-school.jpg"
                    alt="Smiling students with open books and school essentials"
                    className="block h-[215px] w-[215px] rounded-full object-cover object-center"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {FEATURES.map((feature, idx) => {
              const Icon = feature.icon;
              return (
                <div
                  key={feature.title}
                  className="animate-fade-up group flex h-full items-start gap-3.5 rounded-2xl border border-white/85 bg-white/80 p-4 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:border-blue-300 hover:bg-white/95 hover:shadow-xl dark:border-slate-800 dark:bg-slate-900/75 dark:hover:border-blue-600/60"
                  style={{ animationDelay: `${140 + idx * 75}ms` }}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-3 dark:bg-blue-950/90 dark:text-blue-400">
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
        </section>

        {/* Right: Embedded Real Login Window with Subtle Gradient Ring */}
        <section aria-label="Sign in" className="animate-fade-up flex w-full justify-center lg:justify-end" style={{ animationDelay: '90ms' }}>
          <div className="animate-gradient-shimmer w-full max-w-md rounded-[18px] bg-gradient-to-r from-blue-500 via-cyan-400 to-indigo-500 p-[2px] shadow-2xl">
            <LoginCard compact />
          </div>
        </section>
      </main>

      {/* Full-Width Subtle Footer */}
      <footer className="relative z-10 flex w-full items-center justify-center gap-2 border-t border-slate-200/80 bg-white/75 py-3.5 text-center text-[13px] text-slate-500 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/65 dark:text-slate-400">
        <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
        <span>
          Powered by <span className="font-semibold text-slate-700 dark:text-slate-200">Waves Technology</span>
        </span>
      </footer>
    </div>
  );
}
