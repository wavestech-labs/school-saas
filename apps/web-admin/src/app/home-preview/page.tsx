'use client';

import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarCheck,
  Clock,
  Globe,
  GraduationCap,
  IndianRupee,
  Megaphone,
  PencilRuler,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { LoginCard } from '@/components/auth/LoginCard';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

type DemoId = 1 | 2 | 3 | 4;

const DEMOS: Array<{ id: DemoId; name: string; tag: string }> = [
  { id: 1, name: 'Living Campus', tag: 'Orbiting 3D + Plane' },
  { id: 2, name: 'Playful Classroom', tag: 'Bouncing School World' },
  { id: 3, name: 'Kinetic Waves', tag: 'Fluent Waves + Shimmer' },
  { id: 4, name: 'Spotlight Studio', tag: 'Parallax + Light Beam' },
];

const FEATURES = [
  {
    icon: Users,
    title: 'Students & Admissions',
    description: 'Searchable directory, bulk CSV import, class promotion, and printable ID cards.',
  },
  {
    icon: CalendarCheck,
    title: 'Attendance & Exams',
    description: 'Daily class roll-call, exam marks grid, and official CBSE report cards.',
  },
  {
    icon: IndianRupee,
    title: 'Fees & Billing',
    description: 'Fee structures, cashier counter collections, and verifiable payment receipts.',
  },
  {
    icon: Megaphone,
    title: 'Notices & Communication',
    description: 'School notice board, WhatsApp homework share, and role-based portals.',
  },
];

export default function HomePreviewPage() {
  const [active, setActive] = useState<DemoId>(1);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (active !== 4) return;
    const x = (e.clientX / window.innerWidth - 0.5) * 18;
    const y = (e.clientY / window.innerHeight - 0.5) * 18;
    setTilt({ x, y });
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      className={`relative flex min-h-screen flex-col overflow-hidden font-sans text-slate-900 transition-colors duration-500 dark:text-slate-100 ${
        active === 1
          ? 'bg-gradient-to-br from-slate-50 via-sky-50/70 to-indigo-50/60 dark:from-slate-950 dark:via-[#08122b] dark:to-[#0f172a]'
          : active === 2
          ? 'bg-gradient-to-br from-amber-50/60 via-sky-50/70 to-emerald-50/60 dark:from-[#0b1020] dark:via-[#0d1930] dark:to-[#09201c]'
          : active === 3
          ? 'bg-gradient-to-br from-blue-50 via-white to-cyan-50/70 dark:from-[#030712] dark:via-[#08152f] dark:to-[#062033]'
          : 'bg-gradient-to-br from-slate-100 via-indigo-50/50 to-slate-50 dark:from-[#020617] dark:via-[#0b1128] dark:to-[#0f172a]'
      }`}
    >
      {/* DEMO 1 — Living Campus Background */}
      {active === 1 && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="animate-aurora-drift absolute -top-24 -left-24 h-96 w-96 rounded-full bg-blue-400/25 blur-3xl dark:bg-blue-600/25" />
          <div className="animate-aurora-drift absolute right-0 top-1/3 h-[26rem] w-[26rem] rounded-full bg-indigo-400/20 blur-3xl dark:bg-indigo-600/25" style={{ animationDelay: '-5s' }} />
          <div className="animate-plane-glide absolute left-[10%] top-[14%] text-blue-600/80 dark:text-blue-400/80">
            <Send className="h-6 w-6" />
          </div>
          <div className="animate-plane-glide absolute left-[28%] bottom-[22%] text-indigo-500/70 dark:text-indigo-400/70" style={{ animationDelay: '-5.5s' }}>
            <Send className="h-4 w-4" />
          </div>
        </div>
      )}

      {/* DEMO 2 — Playful Classroom Background */}
      {active === 2 && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="animate-bounce-gentle absolute left-[6%] bottom-[16%] rounded-2xl bg-amber-100/90 p-3 text-amber-600 shadow-lg dark:bg-amber-950/70 dark:text-amber-300">
            <BookOpen className="h-6 w-6" />
          </div>
          <div className="animate-bounce-gentle absolute left-[24%] bottom-[10%] rounded-2xl bg-emerald-100/90 p-2.5 text-emerald-600 shadow-lg dark:bg-emerald-950/70 dark:text-emerald-300" style={{ animationDelay: '-1.5s' }}>
            <Award className="h-5 w-5" />
          </div>
          <div className="animate-bounce-gentle absolute left-[42%] bottom-[18%] rounded-2xl bg-blue-100/90 p-3 text-blue-600 shadow-lg dark:bg-blue-950/70 dark:text-blue-300" style={{ animationDelay: '-2.6s' }}>
            <GraduationCap className="h-6 w-6" />
          </div>
          <div className="animate-float-reverse absolute left-[52%] top-[14%] rounded-2xl bg-rose-100/90 p-2.5 text-rose-600 shadow-lg dark:bg-rose-950/70 dark:text-rose-300">
            <Clock className="h-5 w-5" />
          </div>
          <div className="animate-float-slow absolute right-[36%] bottom-[12%] rounded-2xl bg-violet-100/90 p-2.5 text-violet-600 shadow-lg dark:bg-violet-950/70 dark:text-violet-300">
            <PencilRuler className="h-5 w-5" />
          </div>
          <div className="animate-plane-glide absolute left-[8%] top-[16%] text-amber-500">
            <Send className="h-6 w-6" />
          </div>
          {/* Soft confetti orbs */}
          <div className="animate-float-slow absolute top-[28%] left-[48%] h-4 w-4 rounded-full bg-amber-400/50" />
          <div className="animate-float-reverse absolute top-[68%] left-[14%] h-3 w-3 rounded-full bg-emerald-400/50" />
          <div className="animate-float-slow absolute top-[22%] right-[30%] h-5 w-5 rounded-full bg-blue-400/40" />
        </div>
      )}

      {/* DEMO 3 — Kinetic Waves (WavesEdu signature flowing ocean waves) */}
      {active === 3 && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="animate-aurora-drift absolute -top-20 left-1/4 h-80 w-80 rounded-full bg-cyan-400/25 blur-3xl dark:bg-cyan-500/20" />
          <div className="animate-aurora-drift absolute top-1/4 -right-20 h-96 w-96 rounded-full bg-blue-500/25 blur-3xl dark:bg-blue-600/20" style={{ animationDelay: '-4s' }} />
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
      )}

      {/* DEMO 4 — Spotlight Studio (Blueprint Grid + Parallax Watermark + Light Beam) */}
      {active === 4 && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div
            className="absolute inset-0 opacity-40 dark:opacity-25"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(99,102,241,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(99,102,241,0.12) 1px, transparent 1px)',
              backgroundSize: '44px 44px',
            }}
          />
          <div className="animate-beam-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-blue-400/20 to-transparent dark:via-indigo-400/20" />
          <img
            src="/wavesedu-hero-school.jpg"
            alt=""
            className="animate-breathe absolute bottom-8 left-[6%] hidden w-[460px] rounded-3xl object-cover mix-blend-multiply transition-transform duration-300 ease-out dark:mix-blend-screen lg:block"
            style={{ transform: `translate(${tilt.x}px, ${tilt.y}px)` }}
          />
        </div>
      )}

      {/* Top Bar + Live 4-Demo Switcher */}
      <header className="relative z-20 w-full border-b border-slate-200/70 bg-white/80 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/75">
        <div className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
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

          {/* 4-Demo Instant Switcher */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1 dark:border-slate-700/80 dark:bg-slate-800/80">
            {DEMOS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setActive(d.id)}
                className={`rounded-xl px-3 py-1.5 text-[12px] font-semibold transition ${
                  active === d.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
                }`}
              >
                {d.id}. {d.name}
              </button>
            ))}
          </div>

          <ThemeToggle />
        </div>
      </header>

      {/* Main Split Content */}
      <main className="relative z-10 grid w-full flex-1 grid-cols-1 items-start gap-6 px-4 pt-6 pb-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-8 lg:pt-7">
        {/* Left Column */}
        <section key={active} className="space-y-5">
          <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
            <div className="animate-fade-up space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-white/80 px-3 py-1 text-[12px] font-semibold text-blue-700 shadow-sm backdrop-blur-sm dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                <Sparkles className="h-3.5 w-3.5" />
                Demo {active}: {DEMOS[active - 1].name} · {DEMOS[active - 1].tag}
              </span>
              <h1
                className={`text-3xl font-semibold leading-[1.13] tracking-[-0.025em] sm:text-[42px] ${
                  active === 3 || active === 2
                    ? 'animate-gradient-shimmer bg-gradient-to-r from-blue-700 via-indigo-600 to-cyan-500 bg-clip-text text-transparent dark:from-blue-300 dark:via-indigo-300 dark:to-cyan-300'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                Modern school management, built for clarity.
              </h1>
              <p className="max-w-xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                Admissions, daily attendance, exam grading, fee billing, and parent communication unified in one secure, role-based workspace.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px] font-medium text-slate-600 dark:text-slate-300">
                {['Admins', 'Teachers', 'Accountants', 'Parents', 'Students'].map((role) => (
                  <span
                    key={role}
                    className="rounded-full border border-slate-200/80 bg-white/75 px-2.5 py-0.5 backdrop-blur-sm dark:border-slate-700/80 dark:bg-slate-800/60"
                  >
                    {role}
                  </span>
                ))}
              </div>
            </div>

            {/* Right-of-hero Artwork Area (distinct animation per demo) */}
            <div className="animate-fade-up relative flex items-center justify-center" style={{ animationDelay: '100ms' }}>
              {active === 1 ? (
                /* Orbiting Ring around 3D Students & Books */
                <div className="relative flex h-[270px] w-full max-w-[380px] items-center justify-center">
                  <div className="animate-orbit-spin pointer-events-none absolute h-[250px] w-[250px] rounded-full border border-dashed border-blue-400/50 dark:border-blue-500/40">
                    <div className="animate-orbit-counter absolute -top-4 left-1/2 -translate-x-1/2 rounded-xl border border-white bg-white p-2 text-blue-600 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400">
                      <BookOpen className="h-4 w-4" />
                    </div>
                    <div className="animate-orbit-counter absolute -bottom-4 left-1/2 -translate-x-1/2 rounded-xl border border-white bg-white p-2 text-indigo-600 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-400">
                      <GraduationCap className="h-4 w-4" />
                    </div>
                    <div className="animate-orbit-counter absolute top-1/2 -left-4 -translate-y-1/2 rounded-xl border border-white bg-white p-2 text-emerald-600 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-400">
                      <Globe className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="animate-float-slow relative z-10 overflow-hidden rounded-3xl border border-white/80 bg-white/90 p-1.5 shadow-2xl dark:border-slate-700/70 dark:bg-white">
                    <img
                      src="/wavesedu-hero-school.jpg"
                      alt="Smiling students with open books"
                      className="h-[190px] w-[320px] rounded-2xl object-cover"
                    />
                  </div>
                </div>
              ) : (
                <div
                  className={`relative overflow-hidden rounded-3xl border p-2 shadow-2xl transition-transform duration-300 ${
                    active === 3
                      ? 'animate-float-slow border-cyan-300/70 bg-white/80 dark:border-cyan-500/40 dark:bg-slate-900/60'
                      : active === 2
                      ? 'animate-float-reverse border-amber-300/70 bg-white/90 dark:border-amber-500/40 dark:bg-slate-900/60'
                      : 'border-indigo-300/70 bg-white/85 dark:border-indigo-500/40 dark:bg-slate-900/60'
                  }`}
                  style={active === 4 ? { transform: `perspective(800px) rotateY(${tilt.x * 0.4}deg) rotateX(${-tilt.y * 0.4}deg)` } : undefined}
                >
                  <img
                    src="/wavesedu-hero-school.jpg"
                    alt="Smiling students with open books and school essentials"
                    className="h-auto w-full max-w-[380px] rounded-2xl object-cover"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 4 Staggered Animated Feature Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {FEATURES.map((feature, idx) => {
              const Icon = feature.icon;
              return (
                <div
                  key={`${active}-${feature.title}`}
                  className={`animate-fade-up group flex h-full items-start gap-3.5 rounded-2xl border p-4 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:shadow-xl ${
                    active === 2
                      ? 'border-white/90 bg-white/85 hover:rotate-[-0.5deg] hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900/75 dark:hover:border-amber-500/60'
                      : active === 3
                      ? 'border-cyan-100 bg-white/75 hover:border-cyan-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-cyan-500/60'
                      : 'border-white/80 bg-white/80 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-blue-600/60'
                  }`}
                  style={{ animationDelay: `${140 + idx * 80}ms` }}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-3 dark:bg-blue-950/90 dark:text-blue-400">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                      {feature.title}
                    </h2>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
                      {feature.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Embedded Real Login Card with subtle shimmer ring on Demo 3 */}
        <section aria-label="Sign in" className="animate-fade-up flex w-full justify-center lg:justify-end" style={{ animationDelay: '90ms' }}>
          <div
            className={`w-full max-w-md ${
              active === 3
                ? 'animate-gradient-shimmer rounded-[18px] bg-gradient-to-r from-blue-500 via-cyan-400 to-indigo-500 p-[2px] shadow-2xl'
                : ''
            }`}
          >
            <LoginCard compact />
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 flex w-full items-center justify-center gap-2 border-t border-slate-200/70 bg-white/75 py-3.5 text-center text-[13px] text-slate-500 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/65 dark:text-slate-400">
        <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
        <span>
          Powered by <span className="font-semibold text-slate-700 dark:text-slate-200">Waves Technology</span>
        </span>
      </footer>
    </div>
  );
}
