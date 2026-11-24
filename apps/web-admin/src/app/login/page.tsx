'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { setAuthToken, setActiveSchoolId } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (loginEmail?: string, loginPassword?: string) => {
    setError(null);
    setLoading(true);

    const targetEmail = loginEmail || email;
    const targetPassword = loginPassword || password;

    try {
      const res = await fetch('http://localhost:4000/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Authentication failed');
      }

      setAuthToken(data.accessToken);

      if (data.user.isSaasAdmin) {
        router.push('/saas-admin');
      } else if (data.user.memberships.length > 0) {
        setActiveSchoolId(data.user.memberships[0].schoolId);
        router.push('/school-admin');
      } else {
        router.push('/saas-admin');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Login failed';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const setDemoCredentials = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('Password@123');
    handleLogin(demoEmail, 'Password@123');
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-slate-950">
      <div className="w-full max-w-md rounded-xl bg-slate-900 p-8 border border-slate-800 shadow-2xl">
        <div className="text-center mb-8">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-lg bg-blue-600 text-white font-bold text-xl mb-3">
            SS
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">School SaaS Portal</h1>
          <p className="text-sm text-slate-400 mt-1">Multi-Tenant Management & Control Plane</p>
        </div>

        {error && (
          <div className="mb-6 rounded-lg bg-red-950/60 border border-red-800/80 p-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLogin();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@saas.local"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50 mt-2"
          >
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-8 border-t border-slate-800 pt-6">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 text-center">
            Quick 1-Click Demo Accounts
          </p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              onClick={() => setDemoCredentials('admin@saas.local')}
              className="rounded bg-slate-800 hover:bg-slate-700 p-2 text-slate-300 text-left border border-slate-700"
            >
              <div className="font-semibold text-white">SaaS Admin</div>
              <div className="text-[10px] text-slate-400">Control Plane</div>
            </button>
            <button
              onClick={() => setDemoCredentials('admin@school-a.com')}
              className="rounded bg-slate-800 hover:bg-slate-700 p-2 text-slate-300 text-left border border-slate-700"
            >
              <div className="font-semibold text-white">School A Admin</div>
              <div className="text-[10px] text-slate-400">Delhi Public</div>
            </button>
            <button
              onClick={() => setDemoCredentials('teacher@school-a.com')}
              className="rounded bg-slate-800 hover:bg-slate-700 p-2 text-slate-300 text-left border border-slate-700"
            >
              <div className="font-semibold text-white">Teacher A</div>
              <div className="text-[10px] text-slate-400">Attendance</div>
            </button>
            <button
              onClick={() => setDemoCredentials('parent@school-a.com')}
              className="rounded bg-slate-800 hover:bg-slate-700 p-2 text-slate-300 text-left border border-slate-700"
            >
              <div className="font-semibold text-white">Parent A</div>
              <div className="text-[10px] text-slate-400">Fee Status</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
