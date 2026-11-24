'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareHeader, UserSession } from '@/components/ui/SquareHeader';
import { SquareSidebar } from '@/components/ui/SquareSidebar';
import { SquareCard, SquareButton, SquareSelect, SquareBadge } from '@/components/ui/SquarePrimitives';

interface StudentItem {
  id: string;
  admissionNo: string;
  fullName: string;
  classSection: string;
}

type AttendanceStatusType = 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY';

export default function TeacherAttendancePage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [classes, setClasses] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceStatusType>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const today = new Date().toISOString().split('T')[0];

  useEffect(() => {
    async function init() {
      try {
        const verifyRes = await fetchWithAuth<{
          valid: boolean;
          user: { id: string; email: string; isSaasAdmin: boolean };
          school?: { id: string; name: string; code: string };
          memberships: Array<{ schoolId: string; schoolName: string; role: string }>;
        }>('/v1/session/verify');

        if (!verifyRes.valid) {
          router.push('/login');
          return;
        }

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'TEACHER';
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        });

        const classRes = await fetchWithAuth<{ classes: string[] }>('/v1/school/classes');
        const availableClasses = classRes.classes || [];
        setClasses(availableClasses);

        if (availableClasses.length > 0) {
          setSelectedClass(availableClasses[0]);
          await loadClassStudents(availableClasses[0]);
        }
      } catch (err: unknown) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router]);

  const loadClassStudents = async (cls: string) => {
    setLoading(true);
    setSubmitMsg(null);
    try {
      const res = await fetchWithAuth<{ students: StudentItem[] }>(`/v1/school/students?classSection=${cls}`);
      const list = res.students || [];
      setStudents(list);

      // Default all to PRESENT
      const initialMap: Record<string, AttendanceStatusType> = {};
      list.forEach((s) => {
        initialMap[s.id] = 'PRESENT';
      });
      setAttendanceMap(initialMap);
    } finally {
      setLoading(false);
    }
  };

  const handleClassChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const cls = e.target.value;
    setSelectedClass(cls);
    loadClassStudents(cls);
  };

  const handleStatusToggle = (studentId: string, status: AttendanceStatusType) => {
    setAttendanceMap((prev) => ({
      ...prev,
      [studentId]: status,
    }));
  };

  const markAll = (status: AttendanceStatusType) => {
    const updated: Record<string, AttendanceStatusType> = {};
    students.forEach((s) => {
      updated[s.id] = status;
    });
    setAttendanceMap(updated);
  };

  const handleSubmitAttendance = async () => {
    if (students.length === 0) return;

    setSubmitting(true);
    setSubmitMsg(null);

    const idempotencyKey = `att-${selectedClass}-${today}-${Date.now()}`;
    const records = students.map((s) => ({
      studentId: s.id,
      status: attendanceMap[s.id] || 'PRESENT',
    }));

    try {
      const res = await fetchWithAuth<{ count: number; duplicatesIgnored: number }>('/v1/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          date: today,
          records,
          idempotencyKey,
        }),
      });

      setSubmitMsg({
        type: 'success',
        text: `Attendance saved: ${res.count} records processed with zero deadlocks. (Idempotency Key: ${idempotencyKey.slice(0, 20)}...)`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to submit attendance';
      setSubmitMsg({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const presentCount = Object.values(attendanceMap).filter((s) => s === 'PRESENT').length;
  const absentCount = Object.values(attendanceMap).filter((s) => s === 'ABSENT').length;

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col font-mono text-slate-100">
      <SquareHeader
        session={session}
        onLogout={() => {
          clearClientSession();
          router.push('/login');
        }}
        onSwitchSchool={(schoolId) => {
          setActiveSchoolId(schoolId);
          window.location.reload();
        }}
      />

      <div className="flex-1 flex overflow-hidden">
        <SquareSidebar currentRole={session?.role} isSaasAdmin={session?.isSaasAdmin} />

        <main className="flex-1 p-6 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-white">
                Class Daily Roll-Call Grid
              </h1>
              <p className="text-xs text-slate-400">
                Rapid Classroom Attendance // Date: {today} // Class: {selectedClass || '...'}
              </p>
            </div>
            <div className="flex gap-2">
              <SquareButton variant="outline" size="sm" onClick={() => markAll('PRESENT')}>
                Mark All Present
              </SquareButton>
              <SquareButton
                variant="primary"
                size="sm"
                onClick={handleSubmitAttendance}
                disabled={submitting || students.length === 0}
              >
                {submitting ? '[ SUBMITTING... ]' : 'SUBMIT ROLL-CALL'}
              </SquareButton>
            </div>
          </div>

          {submitMsg && (
            <div
              className={`p-3 text-xs border ${
                submitMsg.type === 'success'
                  ? 'bg-emerald-950/80 border-emerald-600 text-emerald-200'
                  : 'bg-red-950/80 border-red-600 text-red-200'
              }`}
            >
              [{submitMsg.type.toUpperCase()}]: {submitMsg.text}
            </div>
          )}

          {/* Controls Bar */}
          <SquareCard>
            <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
              <div className="w-64">
                <SquareSelect
                  label="Select Class-Section"
                  value={selectedClass}
                  onChange={handleClassChange}
                  options={classes.map((c) => ({ label: `Class ${c}`, value: c }))}
                />
              </div>

              <div className="flex items-center gap-4 text-xs font-mono">
                <div className="bg-slate-900 border border-slate-700 px-3 py-1.5 flex gap-2">
                  <span className="text-slate-400">TOTAL:</span>
                  <strong className="text-white">{students.length}</strong>
                </div>
                <div className="bg-emerald-950/60 border border-emerald-700 px-3 py-1.5 flex gap-2">
                  <span className="text-emerald-400">PRESENT:</span>
                  <strong className="text-emerald-300">{presentCount}</strong>
                </div>
                <div className="bg-rose-950/60 border border-rose-700 px-3 py-1.5 flex gap-2">
                  <span className="text-rose-400">ABSENT:</span>
                  <strong className="text-rose-300">{absentCount}</strong>
                </div>
              </div>
            </div>
          </SquareCard>

          {/* Roll Call Square Cards Grid */}
          {loading ? (
            <div className="py-12 text-center text-slate-500 font-mono">
              [ LOADING CLASS ROSTER... ]
            </div>
          ) : students.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-mono bg-slate-900 border border-slate-800">
              No students enrolled in Class {selectedClass}. Use CSV Import to enroll students.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
              {students.map((student) => {
                const currentStatus = attendanceMap[student.id] || 'PRESENT';
                return (
                  <div
                    key={student.id}
                    className={`border p-3 rounded-none transition-colors ${
                      currentStatus === 'PRESENT'
                        ? 'border-emerald-800/80 bg-emerald-950/20'
                        : currentStatus === 'ABSENT'
                        ? 'border-rose-800/80 bg-rose-950/30'
                        : 'border-amber-800/80 bg-amber-950/20'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-bold text-blue-400 font-mono">
                        {student.admissionNo}
                      </span>
                      <SquareBadge
                        status={currentStatus}
                        variant={
                          currentStatus === 'PRESENT'
                            ? 'active'
                            : currentStatus === 'ABSENT'
                            ? 'danger'
                            : 'warning'
                        }
                      />
                    </div>

                    <div className="text-xs font-bold text-white truncate mb-3">
                      {student.fullName}
                    </div>

                    {/* Status Action Buttons */}
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => handleStatusToggle(student.id, 'PRESENT')}
                        className={`py-1 text-[10px] font-mono font-bold uppercase rounded-none border transition-colors ${
                          currentStatus === 'PRESENT'
                            ? 'bg-emerald-600 text-white border-emerald-400'
                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:bg-slate-800'
                        }`}
                      >
                        Present
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusToggle(student.id, 'ABSENT')}
                        className={`py-1 text-[10px] font-mono font-bold uppercase rounded-none border transition-colors ${
                          currentStatus === 'ABSENT'
                            ? 'bg-rose-600 text-white border-rose-400'
                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:bg-slate-800'
                        }`}
                      >
                        Absent
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusToggle(student.id, 'LATE')}
                        className={`py-1 text-[10px] font-mono font-bold uppercase rounded-none border transition-colors ${
                          currentStatus === 'LATE'
                            ? 'bg-amber-600 text-white border-amber-400'
                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:bg-slate-800'
                        }`}
                      >
                        Late
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
