'use client';

import React from 'react';
import { useTheme } from '@/lib/theme';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      onClick={toggleTheme}
      type="button"
      id="theme-toggle-btn"
      aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
      title={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} theme`}
      className={`relative inline-flex items-center justify-between w-14 h-8 px-1 rounded-full border transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer select-none ${
        theme === 'light'
          ? 'bg-slate-100 border-slate-200 hover:border-slate-300 text-slate-700'
          : 'bg-slate-800 border-slate-700 hover:border-slate-600 text-slate-200'
      } ${className}`}
    >
      {/* Background Icons */}
      <span className="flex items-center justify-center w-5 h-5 text-amber-500">
        {/* Sun SVG */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-3.5 h-3.5"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2" />
          <path d="M12 20v2" />
          <path d="m4.93 4.93 1.41 1.41" />
          <path d="m17.66 17.66 1.41 1.41" />
          <path d="M2 12h2" />
          <path d="M20 12h2" />
          <path d="m6.34 17.66-1.41 1.41" />
          <path d="m19.07 4.93-1.41 1.41" />
        </svg>
      </span>

      <span className="flex items-center justify-center w-5 h-5 text-blue-400">
        {/* Moon SVG */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-3.5 h-3.5"
        >
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
      </span>

      {/* Sliding Thumb */}
      <span
        aria-hidden="true"
        className={`absolute top-[3px] bottom-[3px] w-6 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-600 shadow-sm flex items-center justify-center transition-transform duration-200 ${
          theme === 'dark' ? 'translate-x-6' : 'translate-x-0'
        }`}
      >
        {theme === 'light' ? (
          <span className="w-1.5 h-1.5 bg-amber-500 rounded-full"></span>
        ) : (
          <span className="w-1.5 h-1.5 bg-blue-400 rounded-full"></span>
        )}
      </span>
    </button>
  );
}
