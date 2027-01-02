'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearClientSession, fetchWithAuth } from '@/lib/api';
import { SquareButton, SquareInput, SquareBadge } from '@/components/ui/SquarePrimitives';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

function meetsPasswordPolicy(value: string) {
  return value.length >= 12 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value);
}

export default function ForcePasswordChangePage() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!meetsPasswordPolicy(newPassword)) {
      setError('Use at least 12 characters, including uppercase, lowercase, a number, and a symbol.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await fetchWithAuth('/v1/profile/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      clearClientSession();
      router.replace('/login?passwordChanged=1');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to change the password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 p-4 font-sans text-slate-900 transition-colors dark:from-slate-950 dark:via-[#091124] dark:to-slate-950 dark:text-slate-100">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <form
        onSubmit={submit}
        className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-7"
      >
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <img src="/wavesedu-logo.png" alt="WavesEdu" className="h-9 w-9 rounded-xl shadow-sm" />
            <div>
              <h1 className="ms-card-heading text-slate-900 dark:text-white">Change temporary password</h1>
              <p className="ms-supporting text-slate-500 dark:text-slate-400">Set a personal password to continue</p>
            </div>
          </div>
          <SquareBadge status="Required" variant="warning" />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
          >
            {error}
          </div>
        )}

        <div className="space-y-4">
          <SquareInput
            label="Current temporary password"
            required
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            placeholder="Enter temporary password"
          />
          <div>
            <SquareInput
              label="New password (min 12 characters)"
              required
              minLength={12}
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Enter at least 12 characters"
            />
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Must include uppercase, lowercase, a number, and a symbol.
            </p>
          </div>
          <SquareInput
            label="Confirm new password"
            required
            minLength={12}
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="Re-enter your new password"
          />
        </div>

        <SquareButton type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
          {submitting ? 'Updating…' : 'Update password'}
        </SquareButton>
      </form>
    </main>
  );
}
