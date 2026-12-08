'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  API_BASE,
  setAuthToken,
  setActiveSchoolId,
  setActiveRole,
  setCurrentUser,
} from '@/lib/api';
import { SquareButton, SquareInput, SquareBadge } from '@/components/ui/SquarePrimitives';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotMsg, setForgotMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [sendingReset, setSendingReset] = useState(false);

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(typeof window !== 'undefined' && window.location.hostname !== (process.env.NEXT_PUBLIC_PLATFORM_HOST || 'wavesedu.vercel.app') && window.location.hostname.includes('.')
            ? { schoolDomain: window.location.hostname.toLowerCase() }
            : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Authentication rejected by security gate.');
      }

      setAuthToken(data.accessToken, data.refreshToken);
      setCurrentUser(data.user);

      if (data.user.mustChangePassword) {
        router.push('/force-password-change');
      } else if (data.user.isSaasAdmin) {
        setActiveRole('SAAS_SUPER_ADMIN');
        router.push('/saas-admin');
      } else if (data.user.memberships && data.user.memberships.length > 0) {
        const primaryMembership = data.user.memberships.find((membership: { schoolId: string }) => membership.schoolId === data.user.activeSchoolId)
          || data.user.memberships[0];
        setActiveSchoolId(primaryMembership.schoolId);
        setActiveRole(primaryMembership.role);

        // Smart route by role
        const role = primaryMembership.role;
        if (role === 'TEACHER' || role === 'CLASS_TEACHER') {
          router.push('/teacher/attendance');
        } else if (role === 'EXAM_CONTROLLER' || role === 'ACADEMIC_COORDINATOR') {
          router.push('/teacher/marks');
        } else if (role === 'ADMISSION_OFFICER') {
          router.push('/admin/students');
        } else if (role === 'ACCOUNTANT') {
          router.push('/finance/cashier');
        } else if (role === 'PARENT' || role === 'STUDENT') {
          router.push('/portal/children');
        } else {
          router.push('/admin/dashboard');
        }
      } else {
        setError('No active school membership found for this account.');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Login failed';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-slate-50 dark:bg-slate-950 font-mono text-slate-900 dark:text-slate-100 transition-colors">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-6">
        {/* Terminal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 mb-6">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-blue-600 dark:bg-blue-500"></span>
            <span className="text-xs font-bold uppercase tracking-widest text-slate-900 dark:text-white">
              SCHOOL MANAGEMENT ERP // AUTH GATEWAY
            </span>
          </div>
          <SquareBadge status="SECURE" variant="active" />
        </div>

        {error && (
          <div className="mb-4 bg-red-100 dark:bg-red-950/80 border border-red-300 dark:border-red-600 p-2.5 text-xs text-red-700 dark:text-red-200">
            [AUTHENTICATION FAILED]: {error}
          </div>
        )}

        {/* Clean Production Login / Forgot Password Form */}
        {forgotMode ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setForgotMsg(null);
              setSendingReset(true);
              try {
                const res = await fetch(`${API_BASE}/v1/auth/forgot-password`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ email: email.trim() }),
                });
                const data = await res.json();
                setForgotMsg({
                  type: data.emailSent ? 'success' : 'error',
                  text: data.message || 'Check your email or contact your School Admin.',
                });
              } catch (err) {
                setForgotMsg({ type: 'error', text: err instanceof Error ? err.message : 'Request failed' });
              } finally {
                setSendingReset(false);
              }
            }}
            className="space-y-4"
          >
            {forgotMsg && (
              <div
                className={`p-2.5 text-xs border ${
                  forgotMsg.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 text-emerald-800 dark:text-emerald-200'
                    : 'bg-amber-50 dark:bg-amber-950/60 border-amber-400 text-amber-800 dark:text-amber-200'
                }`}
              >
                {forgotMsg.text}
              </div>
            )}
            <SquareInput
              label="Registered Email Address"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teacher@school.org"
            />
            <SquareButton type="submit" variant="primary" size="md" className="w-full" disabled={sendingReset}>
              {sendingReset ? 'Sending...' : 'Request Password Reset'}
            </SquareButton>
            <button
              type="button"
              onClick={() => {
                setForgotMode(false);
                setForgotMsg(null);
              }}
              className="w-full text-center text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              ← Back to Login
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <SquareInput
              label="User Identity / Official Email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@school.org"
            />

            <div className="relative">
              <SquareInput
                label="Security Passphrase"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-[30px] text-[10px] font-bold uppercase tracking-wider text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setForgotMode(true);
                  setError(null);
                }}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Forgot Password?
              </button>
            </div>

            <div className="pt-1">
              <SquareButton
                type="submit"
                variant="primary"
                size="md"
                className="w-full"
                disabled={loading}
              >
                {loading ? '[ VERIFYING CREDENTIALS... ]' : 'AUTHENTICATE & ENTER'}
              </SquareButton>
            </div>
          </form>
        )}

        <div className="mt-8 pt-3 border-t border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 flex justify-between">
          <span>POLICY: NO-PERSISTENT-SENSITIVE-CACHE</span>
          <span>POSTGRES RLS: ENFORCED</span>
        </div>
      </div>
    </div>
  );
}
