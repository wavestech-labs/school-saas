import React, { useState } from 'react';
import { fetchWithDesktopAuth } from '../lib/api.js';

interface PasswordChangeScreenProps {
  email: string;
  onComplete: () => Promise<void>;
}

function meetsPasswordPolicy(value: string) {
  return value.length >= 12 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value);
}

export function PasswordChangeScreen({ email, onComplete }: PasswordChangeScreenProps) {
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
      await fetchWithDesktopAuth('/v1/profile/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      await onComplete();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to change the password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex h-screen w-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
      <form onSubmit={submit} className="w-full max-w-md space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-7">
        <h1 className="text-xl font-bold">Change your temporary password</h1>
        <p className="text-sm text-slate-400">{email} must set a personal password before opening school records.</p>
        {error && <p role="alert" className="rounded border border-red-800 bg-red-950 p-3 text-sm text-red-200">{error}</p>}
        <label className="block text-sm">Current password<input required type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="mt-1 w-full rounded border border-slate-700 bg-slate-950 p-2" /></label>
        <label className="block text-sm">New password<input required type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="mt-1 w-full rounded border border-slate-700 bg-slate-950 p-2" /></label>
        <label className="block text-sm">Confirm new password<input required type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="mt-1 w-full rounded border border-slate-700 bg-slate-950 p-2" /></label>
        <button disabled={submitting} className="w-full rounded bg-blue-600 p-2.5 font-semibold disabled:opacity-50">{submitting ? 'Updating…' : 'Update password'}</button>
      </form>
    </main>
  );
}
