'use client';

import React from 'react';
import { LoginCard } from '@/components/auth/LoginCard';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

export default function LoginPage() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center p-4 bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 dark:from-slate-950 dark:via-[#091124] dark:to-slate-950 font-sans text-slate-900 dark:text-slate-100 transition-colors">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <LoginCard />
      <p className="mt-6 text-[13px] text-slate-500 dark:text-slate-400">
        Powered by <span className="font-semibold text-slate-700 dark:text-slate-200">Waves Technology</span>
      </p>
    </div>
  );
}
