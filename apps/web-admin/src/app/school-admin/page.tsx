'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, setAuthToken, getActiveSchoolId } from '@/lib/api';

interface SessionData {
  valid: boolean;
  email: string;
  school: {
    id: string;
    code: string;
    name: string;
    status: string;
    role: string;
  } | null;
}

export default function SchoolAdminDashboard() {
  const router = useRouter();
  const [session, setSession] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const verifyAndLoad = async () => {
      try {
        const data = await fetchWithAuth<SessionData>('/v1/session/verify');
        setSession(data);
      } catch {
        router.push('/login');
      } finally {
        setLoading(false);
      }
    };
    verifyAndLoad();
  }, [router]);

  const handleLogout = async () => {
    try {
      await fetchWithAuth('/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      setAuthToken(null);
      router.push('/login');
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  const school = session?.school;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-950 text-emerald-400 border border-emerald-800">
                Tenant Portal
              </span>
              <h1 className="text-2xl font-bold text-white">
                {school?.name || 'School Admin Portal'}
              </h1>
            </div>
            <p className="text-sm text-slate-400 mt-1">
              Logged in as <span className="text-slate-200">{session?.email}</span> (Role: {school?.role})
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="rounded-lg bg-red-950/80 hover:bg-red-900 border border-red-800/80 text-red-200 px-4 py-2 text-sm font-medium transition"
          >
            Sign Out
          </button>
        </div>

        {/* Overview Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              School Code
            </div>
            <div className="text-2xl font-mono font-bold text-blue-400 mt-2">{school?.code || '—'}</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Subscription
            </div>
            <div className="text-2xl font-bold text-emerald-400 mt-2">{school?.status || 'ACTIVE'}</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Academic Year
            </div>
            <div className="text-2xl font-bold text-white mt-2">2026-2027</div>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Security Mode
            </div>
            <div className="text-2xl font-bold text-purple-400 mt-2">Online-Only</div>
          </div>
        </div>

        {/* Modules Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-6 space-y-3">
            <div className="text-lg font-bold text-white">Student Enrollment</div>
            <p className="text-xs text-slate-400">
              Manage student admissions, section assignments, and guardian linkages under CBSE/ICSE formats.
            </p>
            <div className="text-xs text-blue-400 font-semibold cursor-pointer hover:underline">
              View Student Roster →
            </div>
          </div>

          <div className="rounded-xl bg-slate-900 border border-slate-800 p-6 space-y-3">
            <div className="text-lg font-bold text-white">Attendance Tracking</div>
            <p className="text-xs text-slate-400">
              Bulk attendance submissions by section with Redis idempotency and instant parent push alerts.
            </p>
            <div className="text-xs text-blue-400 font-semibold cursor-pointer hover:underline">
              Attendance Records →
            </div>
          </div>

          <div className="rounded-xl bg-slate-900 border border-slate-800 p-6 space-y-3">
            <div className="text-lg font-bold text-white">Fee Management</div>
            <p className="text-xs text-slate-400">
              Integer paise invoices, installment plans, sibling concessions, and collection receipts.
            </p>
            <div className="text-xs text-blue-400 font-semibold cursor-pointer hover:underline">
              Invoices & Payments →
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
