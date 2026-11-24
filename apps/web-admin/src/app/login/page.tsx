'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  setAuthToken,
  setActiveSchoolId,
  setActiveRole,
  setCurrentUser,
} from '@/lib/api';
import { SquareButton, SquareInput, SquareBadge } from '@/components/ui/SquarePrimitives';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('Password@123');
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
        throw new Error(data.message || data.error || 'Authentication rejected by security gate.');
      }

      setAuthToken(data.accessToken);
      setCurrentUser(data.user);

      if (data.user.isSaasAdmin) {
        setActiveRole('SAAS_SUPER_ADMIN');
        router.push('/saas-admin');
      } else if (data.user.memberships && data.user.memberships.length > 0) {
        const primaryMembership = data.user.memberships[0];
        setActiveSchoolId(primaryMembership.schoolId);
        setActiveRole(primaryMembership.role);

        // Smart route by role
        const role = primaryMembership.role;
        if (role === 'TEACHER' || role === 'CLASS_TEACHER') {
          router.push('/teacher/attendance');
        } else if (role === 'ACCOUNTANT') {
          router.push('/finance/cashier');
        } else if (role === 'PARENT' || role === 'STUDENT') {
          router.push('/portal/children');
        } else {
          router.push('/admin/dashboard');
        }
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
    <div className="flex min-h-screen items-center justify-center p-4 bg-slate-950 font-mono">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-700 shadow-2xl p-6">
        {/* Terminal Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-6">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-blue-500"></span>
            <span className="text-xs font-bold uppercase tracking-widest text-white">
              SCHOOL MANAGEMENT ERP // AUTH GATEWAY
            </span>
          </div>
          <SquareBadge status="SECURE" variant="active" />
        </div>

        {error && (
          <div className="mb-4 bg-red-950/80 border border-red-600 p-2.5 text-xs text-red-200">
            [SECURITY REJECTION]: {error}
          </div>
        )}

        {/* Login Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLogin();
          }}
          className="space-y-4 mb-6"
        >
          <SquareInput
            label="User Identity / Email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@school-a.com"
          />

          <SquareInput
            label="Security Passphrase"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••••••"
          />

          <div className="pt-2">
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

        {/* Demo Fast-Switch Panel */}
        <div className="border-t border-slate-800 pt-4">
          <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-2">
            QUICK DEMO PERSONA LOGIN (ONE-CLICK):
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <SquareButton
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDemoCredentials('admin@saas.local')}
            >
              Super Admin
            </SquareButton>
            <SquareButton
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDemoCredentials('admin@school-a.com')}
            >
              School Admin
            </SquareButton>
            <SquareButton
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDemoCredentials('teacher@school-a.com')}
            >
              Teacher
            </SquareButton>
            <SquareButton
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDemoCredentials('parent@school-a.com')}
            >
              Parent
            </SquareButton>
            <SquareButton
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDemoCredentials('admin@school-b.com')}
            >
              School B (Tenant B)
            </SquareButton>
            <SquareButton
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDemoCredentials('teacher@school-b.com')}
            >
              Teacher B
            </SquareButton>
          </div>
        </div>

        <div className="mt-6 pt-3 border-t border-slate-800 text-[10px] text-slate-500 flex justify-between">
          <span>POLICY: NO-PERSISTENT-SENSITIVE-CACHE</span>
          <span>POSTGRES RLS: ENFORCED</span>
        </div>
      </div>
    </div>
  );
}
