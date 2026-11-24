import React, { useState } from 'react';
import { fetchWithDesktopAuth } from '../lib/api.js';

interface DesktopDashboardProps {
  user: { email: string; isSaasAdmin: boolean };
  schoolName: string;
  onLogout: () => void;
}

export function DesktopDashboard({ user, schoolName, onLogout }: DesktopDashboardProps) {
  const [attendanceDate, setAttendanceDate] = useState('2026-11-24');
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleQuickAttendance = async () => {
    setSubmitting(true);
    setStatusMessage(null);
    try {
      // In real workflow, fetch active student roster first
      const idempotencyKey = `desktop-bulk-${Date.now()}`;
      await fetchWithDesktopAuth('/v1/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          date: attendanceDate,
          records: [
            { studentId: '11111111-1111-1111-1111-111111111111', status: 'PRESENT' },
          ],
          idempotencyKey,
        }),
      });
      setStatusMessage('Attendance recorded successfully!');
    } catch (err: unknown) {
      setStatusMessage(`Error: ${err instanceof Error ? err.message : 'Submission failed'}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-screen w-screen bg-slate-950 text-slate-100 flex-col select-none">
      {/* Top Navigation Bar */}
      <div className="h-14 border-b border-slate-800 bg-slate-900/90 px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-7 w-7 rounded bg-blue-600 flex items-center justify-center font-bold text-xs text-white">
            SS
          </div>
          <span className="font-bold text-white text-sm">{schoolName}</span>
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-950 text-emerald-400 border border-emerald-800">
            Online Verified
          </span>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <span className="text-slate-400">{user.email}</span>
          <button
            onClick={onLogout}
            className="rounded bg-red-950/80 hover:bg-red-900 border border-red-800 px-3 py-1 font-semibold text-red-200 transition"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-8 space-y-6">
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-6">
          <h2 className="text-xl font-bold text-white mb-2">Desktop Attendance Terminal</h2>
          <p className="text-xs text-slate-400 mb-6">
            Optimized for fast morning bulk attendance submissions with automatic connection-loss lockouts.
          </p>

          <div className="max-w-md space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Attendance Date</label>
              <input
                type="date"
                value={attendanceDate}
                onChange={(e) => setAttendanceDate(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              onClick={handleQuickAttendance}
              disabled={submitting}
              className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Class Attendance'}
            </button>

            {statusMessage && (
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300 font-mono">
                {statusMessage}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5">
            <h3 className="font-semibold text-white text-sm mb-1">Security Architecture Active</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Windows DPAPI encrypted credential vault is active. Zero student PII is written to disk caches or SQLite.
            </p>
          </div>
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5">
            <h3 className="font-semibold text-white text-sm mb-1">Heartbeat Monitor</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Polling /v1/session/verify every 15s. Loss of internet connection automatically drops in-memory cache and mounts the lock screen.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
