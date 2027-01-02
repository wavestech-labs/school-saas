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

export function LoginCard({ compact = false }: { compact?: boolean }) {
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
          ...(typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('schoolSlug')
            ? { schoolDomain: new URLSearchParams(window.location.search).get('schoolSlug') }
            : {}),
        }),
      });

      const data = await res.json().catch(() => ({})) as {
        message?: string;
        error?: string;
        accessToken: string;
        refreshToken: string;
        user: {
          mustChangePassword?: boolean;
          isSaasAdmin?: boolean;
          activeSchoolId?: string | null;
          memberships?: Array<{ schoolId: string; role: string }>;
        };
      };
      if (!res.ok) {
        if (res.status >= 502 && res.status <= 504) {
          throw new Error('The WavesEdu service is temporarily unavailable. Please wait a few seconds and try again.');
        }
        throw new Error(data.message || 'Invalid email or password. Please check your credentials and try again.');
      }

      setAuthToken(data.accessToken, data.refreshToken);
      setCurrentUser(data.user);

      if (data.user.mustChangePassword) {
        router.push('/force-password-change');
      } else if (data.user.isSaasAdmin) {
        setActiveRole('SAAS_SUPER_ADMIN');
        router.push('/saas-admin');
      } else if (data.user.memberships && data.user.memberships.length > 0) {
        const primaryMembership =
          data.user.memberships.find((membership: { schoolId: string }) => membership.schoolId === data.user.activeSchoolId) ||
          data.user.memberships[0];
        setActiveSchoolId(primaryMembership.schoolId);
        setActiveRole(primaryMembership.role);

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
    <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl p-6 sm:p-7 font-sans text-slate-900 dark:text-slate-100">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-4 mb-5">
        {compact ? (
          <div>
            <h2 className="ms-card-heading text-slate-900 dark:text-white">Sign in to WavesEdu</h2>
            <p className="ms-supporting text-slate-500 dark:text-slate-400">Use your school or staff account</p>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <img src="/wavesedu-logo.png" alt="WavesEdu" className="h-10 w-10 rounded-xl shadow-sm" />
            <div>
              <span className="block text-[20px] font-semibold leading-tight tracking-tight text-slate-900 dark:text-white">
                WavesEdu
              </span>
              <span className="block text-[13px] font-normal text-slate-500 dark:text-slate-400">
                School Management by Waves Technology
              </span>
            </div>
          </div>
        )}
        <SquareBadge status="Secure" variant="active" />
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl bg-red-50 dark:bg-red-950/80 border border-red-300 dark:border-red-700 p-3 text-[13px] text-red-800 dark:text-red-200"
        >
          {error}
        </div>
      )}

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
              const data = await res.json().catch(() => ({})) as { emailSent?: boolean; message?: string };
              if (!res.ok) {
                setForgotMsg({
                  type: 'error',
                  text: data.message || 'Unable to process your password reset request right now. Please try again.',
                });
              } else {
                setForgotMsg({
                  type: data.emailSent ? 'success' : 'error',
                  text: data.message || 'Check your email or contact your School Admin.',
                });
              }
            } catch {
              setForgotMsg({
                type: 'error',
                text: 'Unable to reach the WavesEdu server. Check your internet connection and try again.',
              });
            } finally {
              setSendingReset(false);
            }
          }}
          className="space-y-4"
        >
          {forgotMsg && (
            <div
              role={forgotMsg.type === 'error' ? 'alert' : 'status'}
              className={`rounded-xl p-3 text-[13px] border ${
                forgotMsg.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'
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
          <SquareButton type="submit" variant="primary" size="lg" className="w-full" disabled={sendingReset}>
            {sendingReset ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                <span>Sending…</span>
              </>
            ) : (
              'Request Password Reset'
            )}
          </SquareButton>
          <button
            type="button"
            onClick={() => {
              setForgotMode(false);
              setForgotMsg(null);
            }}
            className="w-full text-center text-[13px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            ← Back to Login
          </button>
        </form>
      ) : (
        <form onSubmit={handleLogin} className="space-y-4">
          <SquareInput
            label="Official Email Address"
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@school.org"
          />

          <div className="relative">
            <SquareInput
              label="Password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="pr-16"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-3 bottom-2 text-[12px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 focus:outline-none focus:underline"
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
              className="text-[13px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Forgot Password?
            </button>
          </div>

          <div className="pt-1">
            <SquareButton
              type="submit"
              variant="primary"
              size="lg"
              className="w-full"
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                  <span>Signing in…</span>
                </>
              ) : (
                'Sign in'
              )}
            </SquareButton>
          </div>
        </form>
      )}

      <div className="mt-6 pt-4 border-t border-slate-200/80 dark:border-slate-800 text-[12px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
        <span>Encrypted session</span>
        <span>Isolated school access</span>
      </div>
    </div>
  );
}
