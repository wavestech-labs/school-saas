'use client';

import React from 'react';
import { useOnlineGuard } from '@school-saas/online-guard';
import { ThemeToggle } from './ThemeToggle';
import { BellSvg } from './NotificationCenter';

export interface UserSession {
  email: string;
  isSaasAdmin: boolean;
  schoolId?: string;
  schoolName?: string;
  role?: string;
  memberships?: Array<{ schoolId: string; schoolName: string; role: string }>;
}

export interface SquareHeaderProps {
  session: UserSession | null;
  schoolLogoUrl?: string | null;
  resolvedSchoolName?: string | null;
  onLogout: () => void;
  onSwitchSchool?: (schoolId: string) => void;
  onToggleMobileMenu?: () => void;
  isMobileMenuOpen?: boolean;
  notificationCount?: number;
  onOpenNotifications?: () => void;
}

export function SquareHeader({
  session,
  schoolLogoUrl,
  resolvedSchoolName,
  onLogout,
  onSwitchSchool,
  onToggleMobileMenu,
  isMobileMenuOpen,
  notificationCount = 0,
  onOpenNotifications,
}: SquareHeaderProps) {
  const guard = useOnlineGuard();

  const connectionState = guard?.connectionState || 'CONNECTED';
  const displaySchoolName = resolvedSchoolName || session?.schoolName || 'School Management ERP';
  const statusTone =
    connectionState === 'CONNECTED'
      ? {
          wrap: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200/80 dark:border-emerald-800',
          dot: 'bg-emerald-500',
          text: 'text-emerald-700 dark:text-emerald-300',
          label: 'Online',
        }
      : connectionState === 'VERIFICATION_PENDING'
      ? {
          wrap: 'bg-amber-50 dark:bg-amber-950/60 border-amber-200/80 dark:border-amber-800',
          dot: 'bg-amber-500 animate-pulse',
          text: 'text-amber-700 dark:text-amber-300',
          label: 'Syncing',
        }
      : {
          wrap: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200/80 dark:border-rose-800',
          dot: 'bg-rose-500',
          text: 'text-rose-700 dark:text-rose-300',
          label: 'Offline',
        };

  return (
    <header className="w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-3 sm:px-6 py-2.5 flex items-center justify-between text-xs font-sans text-slate-900 dark:text-slate-100 shadow-sm z-30 shrink-0 transition-colors">
      {/* Left: Mobile Hamburger & Active Tenant School (Single Source of Truth) */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label="Toggle navigation menu"
            aria-expanded={Boolean(isMobileMenuOpen)}
            className="md:hidden p-1.5 -ml-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            {isMobileMenuOpen ? (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        )}

        {schoolLogoUrl ? (
          <img
            id="navbar-school-logo"
            src={schoolLogoUrl}
            alt={displaySchoolName}
            className="w-8 h-8 rounded-lg object-contain bg-white/95 p-0.5 shrink-0 shadow-sm"
          />
        ) : (
          <div className="w-2.5 h-2.5 rounded-full bg-blue-600 dark:bg-blue-500 shrink-0"></div>
        )}
        <div className="min-w-0">
          <h1
            className="font-semibold text-sm sm:text-[15px] tracking-normal text-slate-900 dark:text-white leading-snug truncate max-w-[160px] xs:max-w-[220px] sm:max-w-xs md:max-w-md"
            title={displaySchoolName}
          >
            {displaySchoolName}
          </h1>
        </div>
      </div>

      {/* Right: Security Heartbeat, Theme Switcher & Actions */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Real Live Heartbeat Indicator */}
        <div
          role="status"
          aria-live="polite"
          title={`Connection status: ${connectionState}`}
          className={`flex items-center gap-1.5 border px-2 sm:px-2.5 py-1 rounded-full ${statusTone.wrap}`}
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${statusTone.dot}`}></span>
          <span className={`text-[10px] sm:text-[11px] font-semibold hidden xs:inline ${statusTone.text}`}>
            {statusTone.label}
          </span>
        </div>

        {/* Real Notification Bell Icon (Live DB count — zero fake badges) */}
        {onOpenNotifications && (
          <button
            id="navbar-notification-btn"
            type="button"
            onClick={onOpenNotifications}
            aria-label={`Open notifications and pending tasks${notificationCount > 0 ? ` (${notificationCount})` : ''}`}
            className="relative p-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <BellSvg className="w-4 h-4" />
            {notificationCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm">
                {notificationCount > 99 ? '99+' : notificationCount}
              </span>
            )}
          </button>
        )}

        {/* Sleek Theme Toggle Switch */}
        <ThemeToggle />

        {/* Real Tenant Switcher (Only shown if user has multiple school memberships) */}
        {session?.memberships && session.memberships.length > 1 && (
          <div className="flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-800 pl-2 sm:pl-3">
            <label htmlFor="tenant-school-switcher" className="text-slate-500 dark:text-slate-400 text-[11px] font-medium hidden md:inline">
              Switch:
            </label>
            <select
              id="tenant-school-switcher"
              aria-label="Switch active school"
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs px-2 py-1 rounded-xl font-sans focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer max-w-[110px] sm:max-w-none truncate"
              value={session.schoolId}
              onChange={(e) => onSwitchSchool && onSwitchSchool(e.target.value)}
            >
              {session.memberships.map((m) => (
                <option key={m.schoolId} value={m.schoolId}>
                  {m.schoolName} ({m.role.replace(/_/g, ' ')})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Logout Action (User identity and role are consolidated in the sidebar profile) */}
        {session && (
          <div className="border-l border-slate-200 dark:border-slate-800 pl-2 sm:pl-3">
            <button
              onClick={onLogout}
              className="text-xs font-semibold px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl text-slate-600 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-300 dark:hover:text-rose-400 dark:hover:bg-rose-950/40 border border-slate-200 dark:border-slate-700 hover:border-rose-200 transition"
            >
              Logout
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
