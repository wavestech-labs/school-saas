'use client';

import React from 'react';
import { SquareBadge, SquareButton } from './SquarePrimitives';
import { useOnlineGuard } from '@school-saas/online-guard';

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
  onLogout: () => void;
  onSwitchSchool?: (schoolId: string) => void;
}

export function SquareHeader({ session, onLogout, onSwitchSchool }: SquareHeaderProps) {
  const guard = useOnlineGuard();

  const connectionState = guard?.connectionState || 'CONNECTED';

  const connectionVariant =
    connectionState === 'CONNECTED'
      ? 'active'
      : connectionState === 'VERIFICATION_PENDING'
      ? 'pending'
      : 'suspended';

  return (
    <header className="w-full bg-slate-950 border-b border-slate-800 px-4 py-2 flex items-center justify-between text-xs font-mono">
      {/* Left: Branding & Tenant Context */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 bg-blue-500 inline-block"></span>
          <span className="font-bold tracking-widest text-slate-100 uppercase">
            SCHOOL ERP <span className="text-blue-400">// V1.0</span>
          </span>
        </div>

        {session?.schoolName && (
          <div className="hidden md:flex items-center gap-2 border-l border-slate-800 pl-4">
            <span className="text-slate-400 text-[11px] uppercase">TENANT:</span>
            {session.memberships && session.memberships.length > 1 ? (
              <select
                className="bg-slate-900 border border-slate-700 text-white text-xs px-2 py-0.5 rounded-none font-mono focus:outline-none"
                value={session.schoolId}
                onChange={(e) => onSwitchSchool && onSwitchSchool(e.target.value)}
              >
                {session.memberships.map((m) => (
                  <option key={m.schoolId} value={m.schoolId}>
                    {m.schoolName} ({m.role})
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-white font-bold">{session.schoolName}</span>
            )}
          </div>
        )}
      </div>

      {/* Right: Security Heartbeat & User Info */}
      <div className="flex items-center gap-3">
        {/* 7-State Connection Indicator */}
        <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 px-2.5 py-1">
          <span
            className={`w-2 h-2 inline-block ${
              connectionState === 'CONNECTED'
                ? 'bg-emerald-500'
                : connectionState === 'VERIFICATION_PENDING'
                ? 'bg-amber-500 animate-pulse'
                : 'bg-rose-500'
            }`}
          ></span>
          <span className="text-[10px] tracking-wider uppercase text-slate-300">
            {connectionState}
          </span>
        </div>

        {/* Role Badge */}
        {session && (
          <SquareBadge
            status={session.isSaasAdmin ? 'SAAS_SUPER_ADMIN' : session.role || 'USER'}
            variant={session.isSaasAdmin ? 'danger' : 'info'}
          />
        )}

        {/* User Email & Logout */}
        {session && (
          <div className="flex items-center gap-2 border-l border-slate-800 pl-3">
            <span className="text-slate-400 text-[11px] hidden sm:inline">{session.email}</span>
            <SquareButton variant="outline" size="sm" onClick={onLogout}>
              Logout
            </SquareButton>
          </div>
        )}
      </div>
    </header>
  );
}
