import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchWithDesktopAuth } from '../lib/api.js';

interface DesktopDashboardProps {
  user: { email: string; isSaasAdmin: boolean };
  schoolName: string;
  onLogout: () => void;
}
interface Student { id: string; fullName: string; admissionNo: string; classSection: string; }
type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY';

function localDateString() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

export function DesktopDashboard({ user, schoolName, onLogout }: DesktopDashboardProps) {
  const [classes, setClasses] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(localDateString());
  const [students, setStudents] = useState<Student[]>([]);
  const [statusByStudent, setStatusByStudent] = useState<Record<string, AttendanceStatus>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchWithDesktopAuth<{ classes: string[] }>('/v1/school/classes')
      .then(({ classes: available }) => {
        if (!active) return;
        setClasses(available || []);
        setSelectedClass(available?.[0] || '');
        if (!available?.length) setLoading(false);
      })
      .catch((error: unknown) => {
        if (active) {
          setStatusMessage(error instanceof Error ? error.message : 'Unable to load classes.');
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, []);

  const loadRoster = useCallback(async () => {
    if (!selectedClass) return;
    setLoading(true);
    try {
      const [studentsResult, attendanceResult] = await Promise.all([
        fetchWithDesktopAuth<{ students: Student[] }>(`/v1/school/students?classSection=${encodeURIComponent(selectedClass)}&limit=500`),
        fetchWithDesktopAuth<{ records: Array<{ studentId: string; status: AttendanceStatus }> }>(`/v1/attendance?date=${encodeURIComponent(attendanceDate)}`),
      ]);
      const roster = studentsResult.students || [];
      const saved = new Map((attendanceResult.records || []).map((record) => [record.studentId, record.status]));
      setStudents(roster);
      setStatusByStudent(Object.fromEntries(roster.map((student) => [student.id, saved.get(student.id) || 'PRESENT'])));
      setStatusMessage(null);
    } catch (error) {
      setStudents([]);
      setStatusByStudent({});
      setStatusMessage(error instanceof Error ? error.message : 'Unable to load attendance roster.');
    } finally {
      setLoading(false);
    }
  }, [selectedClass, attendanceDate]);

  useEffect(() => { void loadRoster(); }, [loadRoster]);

  const counts = useMemo(() => Object.values(statusByStudent).reduce((totals, status) => {
    totals[status] += 1;
    return totals;
  }, { PRESENT: 0, ABSENT: 0, LATE: 0, HALF_DAY: 0 }), [statusByStudent]);

  const toggleStatus = (studentId: string) => {
    const cycle: AttendanceStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY'];
    setStatusByStudent((current) => {
      const index = cycle.indexOf(current[studentId] || 'PRESENT');
      return { ...current, [studentId]: cycle[(index + 1) % cycle.length] };
    });
  };

  const submitAttendance = async () => {
    if (!students.length) return;
    setSubmitting(true);
    setStatusMessage(null);
    try {
      await fetchWithDesktopAuth('/v1/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          date: attendanceDate,
          records: students.map((student) => ({ studentId: student.id, status: statusByStudent[student.id] || 'PRESENT' })),
          idempotencyKey: `desktop-${attendanceDate}-${selectedClass}-${Date.now()}`,
        }),
      });
      setStatusMessage(`Attendance saved for ${students.length} students.`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Attendance submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col bg-slate-950 text-slate-100 select-none">
      <div className="flex h-14 items-center justify-between border-b border-slate-800 bg-slate-900/90 px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center rounded bg-blue-600 text-xs font-bold text-white">SS</div>
          <span className="text-sm font-bold text-white">{schoolName}</span>
          <span className="rounded border border-emerald-800 bg-emerald-950 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">Session Verified</span>
        </div>
        <div className="flex items-center gap-4 text-xs"><span className="text-slate-400">{user.email}</span><button onClick={onLogout} className="rounded border border-red-800 bg-red-950/80 px-3 py-1 font-semibold text-red-200">Sign Out</button></div>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        <section className="mx-auto max-w-5xl rounded-xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="text-xl font-bold text-white">Daily Attendance</h2>
          <p className="mb-5 mt-1 text-xs text-slate-400">Attendance roster is loaded from the active school tenant.</p>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="text-xs font-semibold text-slate-300">Date<input type="date" value={attendanceDate} onChange={(event) => setAttendanceDate(event.target.value)} className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" /></label>
            <label className="text-xs font-semibold text-slate-300">Class and section<select value={selectedClass} onChange={(event) => setSelectedClass(event.target.value)} className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Choose class</option>{classes.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
            <div className="flex flex-wrap items-end gap-3 pb-2 text-[11px] text-slate-300"><span>Present {counts.PRESENT}</span><span>Absent {counts.ABSENT}</span><span>Late {counts.LATE}</span><span>Half-day {counts.HALF_DAY}</span></div>
          </div>
          {statusMessage && <div role="status" className="mt-4 rounded border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200">{statusMessage}</div>}
          {loading ? <div className="py-10 text-center text-sm text-slate-400">Loading roster…</div> : (
            <div className="mt-5 divide-y divide-slate-800 rounded-lg border border-slate-800">
              {students.length === 0 ? <div className="p-6 text-center text-xs text-slate-500">{classes.length ? 'No students are enrolled in this class.' : 'No classes are configured.'}</div> : students.map((student) => (
                <button key={student.id} onClick={() => toggleStatus(student.id)} className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-800/70">
                  <span><span className="block text-sm font-medium text-slate-100">{student.fullName}</span><span className="mt-1 block text-[10px] text-slate-500">{student.admissionNo} · {student.classSection}</span></span>
                  <span className="rounded bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-cyan-300">{(statusByStudent[student.id] || 'PRESENT').replace('_', ' ')}</span>
                </button>
              ))}
            </div>
          )}
          <button onClick={submitAttendance} disabled={!students.length || submitting} className="mt-4 w-full rounded bg-blue-600 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{submitting ? 'Saving attendance…' : 'Save attendance'}</button>
        </section>
        <section className="mx-auto mt-4 grid max-w-5xl gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h3 className="text-sm font-semibold text-white">Privacy</h3><p className="mt-2 text-xs text-slate-400">Attendance data remains in memory and is removed when the session locks or you sign out.</p></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h3 className="text-sm font-semibold text-white">Connectivity monitor</h3><p className="mt-2 text-xs text-slate-400">The session is checked every 15 seconds. Connectivity loss locks the client and clears cached queries.</p></div>
        </section>
      </div>
    </div>
  );
}
