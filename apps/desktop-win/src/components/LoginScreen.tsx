import React, { useState } from 'react';
import { saveAuthTokenSecure } from '../lib/secureStorage.js';

interface LoginScreenProps {
  onLoginSuccess: (user: {
    id: string;
    email: string;
    isSaasAdmin: boolean;
    memberships: Array<{ schoolId: string; schoolName: string; role: string }>;
  }) => void;
}

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const executeLogin = async (loginEmail?: string, loginPassword?: string) => {
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('http://localhost:4000/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: loginEmail || email,
          password: loginPassword || password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Login failed');
      }

      await saveAuthTokenSecure(data.accessToken);
      onLoginSuccess(data.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-screen w-screen items-center justify-center p-6 bg-slate-950 select-none">
      <div className="w-full max-w-md rounded-2xl bg-slate-900/90 border border-slate-800 p-8 shadow-2xl backdrop-blur-xl">
        <div className="text-center mb-6">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white font-bold text-xl mb-3 shadow-lg shadow-blue-500/30">
            🪟
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Windows Desktop Client</h1>
          <p className="text-xs text-slate-400 mt-1">Tauri 2 • DPAPI Encrypted Auth • Zero Disk PII</p>
        </div>

        {error && (
          <div className="mb-5 rounded-lg bg-red-950/70 border border-red-800 p-3 text-xs text-red-300">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeLogin();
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
              placeholder="admin@school-a.com"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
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
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50 mt-2 shadow-lg shadow-blue-600/20"
          >
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 border-t border-slate-800/80 pt-5">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2.5 text-center">
            One-Click Demo Login
          </p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              onClick={() => {
                setEmail('admin@school-a.com');
                setPassword('Password@123');
                executeLogin('admin@school-a.com', 'Password@123');
              }}
              className="rounded-lg bg-slate-800 hover:bg-slate-700 p-2 text-slate-300 text-left border border-slate-700"
            >
              <div className="font-semibold text-white">School A Admin</div>
              <div className="text-[10px] text-slate-400">Delhi Public</div>
            </button>
            <button
              onClick={() => {
                setEmail('teacher@school-a.com');
                setPassword('Password@123');
                executeLogin('teacher@school-a.com', 'Password@123');
              }}
              className="rounded-lg bg-slate-800 hover:bg-slate-700 p-2 text-slate-300 text-left border border-slate-700"
            >
              <div className="font-semibold text-white">Teacher A</div>
              <div className="text-[10px] text-slate-400">Attendance</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
