import React from 'react';

export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading WavesEdu"
      className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gradient-to-br from-blue-50 via-white to-cyan-50/70 font-sans text-slate-900 dark:from-[#030712] dark:via-[#08152f] dark:to-[#062033] dark:text-slate-100"
    >
      <div className="relative flex h-20 w-20 items-center justify-center">
        <div className="absolute inset-0 animate-spin rounded-full border-[3px] border-blue-200/80 border-t-blue-600 dark:border-slate-700 dark:border-t-cyan-400" />
        <div
          className="absolute inset-2 animate-spin rounded-full border-2 border-cyan-200/70 border-b-cyan-500 dark:border-slate-800 dark:border-b-blue-400"
          style={{ animationDirection: 'reverse', animationDuration: '1.4s' }}
        />
        <img
          src="/wavesedu-logo.png"
          alt="WavesEdu"
          className="h-10 w-10 rounded-xl shadow-md"
        />
      </div>

      <div className="text-center">
        <p className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
          Loading WavesEdu…
        </p>
        <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">
          Preparing your workspace
        </p>
      </div>

      <div className="h-1.5 w-44 overflow-hidden rounded-full bg-blue-100 dark:bg-slate-800">
        <div className="animate-gradient-shimmer h-full w-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-indigo-500" />
      </div>
    </div>
  );
}
