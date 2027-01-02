'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareSelect, SquareBadge } from '@/components/ui/SquarePrimitives';
import { buildAbsenceMessage, buildWhatsAppShareUrl } from '@/lib/whatsapp';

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
  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toLocaleDateString('en-CA'));
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceStatusType>>({});
  const [hasSavedRecords, setHasSavedRecords] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const lastAttemptRef = useRef<{ signature: string; key: string } | null>(null);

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

        const classRes = await fetchWithAuth<{
          classes: string[];
          classList?: Array<{ name: string; sections: Array<{ name: string; classTeacherUserId?: string | null }> }>;
        }>('/v1/school/classes');
        const availableClasses = classRes.classes || [];
        setClasses(availableClasses);

        // Bind to teacher's assigned Class Teacher section if one matches
        let defaultClass = availableClasses[0] || '';
        for (const cls of classRes.classList || []) {
          const mySec = cls.sections.find((s) => s.classTeacherUserId === verifyRes.user.id);
          if (mySec) {
            const label = `${cls.name} - ${mySec.name}`;
            if (availableClasses.includes(label)) {
              defaultClass = label;
              break;
            }
          }
        }

        if (defaultClass) {
          setSelectedClass(defaultClass);
          await loadClassStudents(defaultClass, selectedDate);
        }
      } catch (err: unknown) {
        console.error(err);
        router.push('/login');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router]);

  const loadClassStudents = async (cls: string, dateStr: string = selectedDate) => {
    setLoading(true);
    setSubmitMsg(null);
    try {
      const [res, attRes] = await Promise.all([
        fetchWithAuth<{ students: StudentItem[] }>(`/v1/school/students?classSection=${encodeURIComponent(cls)}`),
        fetchWithAuth<{ records: Array<{ studentId: string; status: AttendanceStatusType }> }>(
          `/v1/attendance?date=${encodeURIComponent(dateStr)}`
        ).catch(() => ({ records: [] })),
      ]);
      const list = res.students || [];
      setStudents(list);

      const savedById = new Map<string, AttendanceStatusType>();
      (attRes.records || []).forEach((r) => savedById.set(r.studentId, r.status));

      let foundSaved = false;
      const initialMap: Record<string, AttendanceStatusType> = {};
      list.forEach((s) => {
        const saved = savedById.get(s.id);
        if (saved) foundSaved = true;
        initialMap[s.id] = saved || 'PRESENT';
      });
      setHasSavedRecords(foundSaved);
      setAttendanceMap(initialMap);
    } finally {
      setLoading(false);
    }
  };

  const handleClassChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const cls = e.target.value;
    setSelectedClass(cls);
    loadClassStudents(cls, selectedDate);
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newDate = e.target.value;
    setSelectedDate(newDate);
    if (selectedClass && newDate) {
      loadClassStudents(selectedClass, newDate);
    }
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

    const records = students.map((s) => ({
      studentId: s.id,
      status: attendanceMap[s.id] || 'PRESENT',
    }));
    const signature = JSON.stringify({ cls: selectedClass, date: selectedDate, records });
    if (!lastAttemptRef.current || lastAttemptRef.current.signature !== signature) {
      lastAttemptRef.current = {
        signature,
        key: `att-${selectedClass}-${selectedDate}-${typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`,
      };
    }
    const idempotencyKey = lastAttemptRef.current.key;

    try {
      const res = await fetchWithAuth<{ count: number; duplicatesIgnored: number }>('/v1/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          date: selectedDate,
          records,
          idempotencyKey,
        }),
      });
      setHasSavedRecords(true);
      lastAttemptRef.current = null;

      setSubmitMsg({
        type: 'success',
        text: `Attendance saved for ${res.count} student${res.count === 1 ? '' : 's'} on ${selectedDate}.`,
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
    <SquareLayout
      session={session}
      onLogout={() => {
        clearClientSession();
        router.push('/login');
      }}
      onSwitchSchool={(schoolId) => {
        setActiveSchoolId(schoolId);
        window.location.reload();
      }}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Class Daily Roll-Call Grid
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Rapid Classroom Attendance // Date: {selectedDate} // Class: {selectedClass || '...'}
                {hasSavedRecords && (
                  <span className="ml-2 inline-block px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">
                    LOADED SAVED ROLL-CALL
                  </span>
                )}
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
                  ? 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-600 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/80 border-red-600 text-red-800 dark:text-red-200'
              }`}
            >
              [{submitMsg.type.toUpperCase()}]: {submitMsg.text}
            </div>
          )}

          {/* Controls Bar */}
          <SquareCard>
            <div className="flex flex-col sm:flex-row gap-4 items-end justify-between">
              <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                <div className="w-full sm:w-56">
                  <SquareSelect
                    label="Select Class-Section"
                    value={selectedClass}
                    onChange={handleClassChange}
                    options={classes.map((c) => ({ label: `Class ${c}`, value: c }))}
                  />
                </div>
                <div className="w-full sm:w-44">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Attendance Date
                  </label>
                  <input
                    type="date"
                    value={selectedDate}
                    max={new Date().toLocaleDateString('en-CA')}
                    onChange={handleDateChange}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white font-sans shadow-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs font-mono">
                <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-1.5 flex gap-2">
                  <span className="text-slate-500 dark:text-slate-400">TOTAL:</span>
                  <strong className="text-slate-900 dark:text-white">{students.length}</strong>
                </div>
                <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-700 px-3 py-1.5 flex gap-2">
                  <span className="text-emerald-700 dark:text-emerald-400">PRESENT:</span>
                  <strong className="text-emerald-800 dark:text-emerald-300">{presentCount}</strong>
                </div>
                <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-700 px-3 py-1.5 flex gap-2">
                  <span className="text-rose-700 dark:text-rose-400">ABSENT:</span>
                  <strong className="text-rose-800 dark:text-rose-300">{absentCount}</strong>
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
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 font-sans rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              No students enrolled in Class {selectedClass}. Use CSV Import to enroll students.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
              {students.map((student) => {
                const currentStatus = attendanceMap[student.id] || 'PRESENT';
                return (
                  <div
                    key={student.id}
                    className={`border p-3.5 rounded-2xl transition-colors shadow-sm ${
                      currentStatus === 'PRESENT'
                        ? 'border-emerald-200 bg-emerald-50/80 dark:border-emerald-800/70 dark:bg-emerald-950/25'
                        : currentStatus === 'ABSENT'
                        ? 'border-rose-200 bg-rose-50/80 dark:border-rose-800/70 dark:bg-rose-950/30'
                        : 'border-amber-200 bg-amber-50/80 dark:border-amber-800/70 dark:bg-amber-950/25'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-bold text-blue-700 dark:text-blue-400 font-mono">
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

                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate mb-3">
                      {student.fullName}
                    </div>

                    {/* Status Action Buttons */}
                    <div className="grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        aria-pressed={currentStatus === 'PRESENT'}
                        aria-label={`Mark ${student.fullName} present`}
                        onClick={() => handleStatusToggle(student.id, 'PRESENT')}
                        className={`py-1.5 text-[10px] font-sans font-bold uppercase rounded-lg border transition-colors ${
                          currentStatus === 'PRESENT'
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Pres
                      </button>
                      <button
                        type="button"
                        aria-pressed={currentStatus === 'ABSENT'}
                        aria-label={`Mark ${student.fullName} absent`}
                        onClick={() => handleStatusToggle(student.id, 'ABSENT')}
                        className={`py-1.5 text-[10px] font-sans font-bold uppercase rounded-lg border transition-colors ${
                          currentStatus === 'ABSENT'
                            ? 'bg-rose-600 text-white border-rose-500'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Abs
                      </button>
                      <button
                        type="button"
                        aria-pressed={currentStatus === 'LATE'}
                        aria-label={`Mark ${student.fullName} late`}
                        onClick={() => handleStatusToggle(student.id, 'LATE')}
                        className={`py-1.5 text-[10px] font-sans font-bold uppercase rounded-lg border transition-colors ${
                          currentStatus === 'LATE'
                            ? 'bg-amber-600 text-white border-amber-500'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Late
                      </button>
                      <button
                        type="button"
                        aria-pressed={currentStatus === 'HALF_DAY'}
                        aria-label={`Mark ${student.fullName} half day`}
                        onClick={() => handleStatusToggle(student.id, 'HALF_DAY')}
                        className={`py-1.5 text-[10px] font-sans font-bold uppercase rounded-lg border transition-colors ${
                          currentStatus === 'HALF_DAY'
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Half
                      </button>
                    </div>
                    {currentStatus === 'ABSENT' && (
                      <a
                        href={buildWhatsAppShareUrl(
                          buildAbsenceMessage({
                            schoolName: session?.schoolName,
                            studentName: student.fullName,
                            date: selectedDate,
                            className: student.classSection,
                          }),
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-flex w-full items-center justify-center rounded-md border border-emerald-300 bg-emerald-50 py-1 text-[10px] font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      >
                        Notify Parent on WhatsApp
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SquareLayout>
    );
  }
