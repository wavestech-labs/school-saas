'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareHeader, UserSession } from '@/components/ui/SquareHeader';
import { SquareSidebar } from '@/components/ui/SquareSidebar';
import { SquareCard, SquareButton, SquareSelect, SquareBadge } from '@/components/ui/SquarePrimitives';
import { calculateCbseGrade } from '@school-saas/contracts';

interface AssessmentItem {
  id: string;
  name: string;
  maxMarks: number;
  termName: string;
  subjectName: string;
}

interface StudentItem {
  id: string;
  admissionNo: string;
  fullName: string;
  classSection: string;
}

export default function TeacherMarksPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string>('');
  const [classes, setClasses] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [marksMap, setMarksMap] = useState<Record<string, number>>({});
  const [remarksMap, setRemarksMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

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

        // 1. Fetch Assessments
        const assessRes = await fetchWithAuth<{ assessments: AssessmentItem[] }>('/v1/academics/assessments');
        const assessList = assessRes.assessments || [];
        setAssessments(assessList);
        if (assessList.length > 0) {
          setSelectedAssessmentId(assessList[0].id);
        }

        // 2. Fetch Classes
        const classRes = await fetchWithAuth<{ classes: string[] }>('/v1/school/classes');
        const availableClasses = classRes.classes || [];
        setClasses(availableClasses);
        if (availableClasses.length > 0) {
          setSelectedClass(availableClasses[0]);
          await loadStudents(availableClasses[0]);
        }
      } catch (err: unknown) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router]);

  const loadStudents = async (cls: string) => {
    try {
      const res = await fetchWithAuth<{ students: StudentItem[] }>(`/v1/school/students?classSection=${cls}`);
      const list = res.students || [];
      setStudents(list);

      const defaultMarks: Record<string, number> = {};
      list.forEach((s) => {
        defaultMarks[s.id] = 80; // default initial score
      });
      setMarksMap(defaultMarks);
    } catch (err) {
      console.error(err);
    }
  };

  const handleClassChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const cls = e.target.value;
    setSelectedClass(cls);
    loadStudents(cls);
  };

  const selectedAssessment = assessments.find((a) => a.id === selectedAssessmentId);
  const maxMarks = selectedAssessment?.maxMarks || 100;

  const handleScoreChange = (studentId: string, val: string) => {
    const num = Math.min(Math.max(0, parseFloat(val) || 0), maxMarks);
    setMarksMap((prev) => ({
      ...prev,
      [studentId]: num,
    }));
  };

  const handleSubmitMarks = async () => {
    if (!selectedAssessmentId || students.length === 0) return;

    setSubmitting(true);
    setResultMsg(null);

    const entries = students.map((s) => ({
      studentId: s.id,
      marksObtained: marksMap[s.id] ?? 0,
      remarks: remarksMap[s.id] || 'Term evaluation',
    }));

    try {
      const res = await fetchWithAuth<{ success: boolean; count: number }>('/v1/academics/marks/bulk', {
        method: 'POST',
        body: JSON.stringify({
          assessmentId: selectedAssessmentId,
          entries,
        }),
      });

      setResultMsg({
        type: 'success',
        text: `Marks recorded: ${res.count} student grades computed & upserted under tenant isolation.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to record marks';
      setResultMsg({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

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
                Exam Marks & Grading Entry
              </h1>
              <p className="text-xs text-slate-400">
                Spreadsheet Marks Matrix // Automatic CBSE & ICSE Grade Calculations
              </p>
            </div>
            <SquareButton
              variant="primary"
              size="sm"
              onClick={handleSubmitMarks}
              disabled={submitting || students.length === 0}
            >
              {submitting ? '[ COMPUTING & SAVING... ]' : 'SAVE MARKS SHEET'}
            </SquareButton>
          </div>

          {resultMsg && (
            <div
              className={`p-3 text-xs border ${
                resultMsg.type === 'success'
                  ? 'bg-emerald-950/80 border-emerald-600 text-emerald-200'
                  : 'bg-red-950/80 border-red-600 text-red-200'
              }`}
            >
              [{resultMsg.type.toUpperCase()}]: {resultMsg.text}
            </div>
          )}

          {/* Selector Toolbar */}
          <SquareCard>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 items-end">
              <SquareSelect
                label="Examination Assessment"
                value={selectedAssessmentId}
                onChange={(e) => setSelectedAssessmentId(e.target.value)}
                options={assessments.map((a) => ({
                  label: `${a.subjectName} — ${a.name} (Max: ${a.maxMarks})`,
                  value: a.id,
                }))}
              />

              <SquareSelect
                label="Class-Section"
                value={selectedClass}
                onChange={handleClassChange}
                options={classes.map((c) => ({ label: `Class ${c}`, value: c }))}
              />

              <div className="bg-slate-900 border border-slate-700 p-2 text-xs">
                <span className="text-slate-400">MAXIMUM MARKS:</span>{' '}
                <strong className="text-blue-400 font-bold">{maxMarks}</strong>
              </div>
            </div>
          </SquareCard>

          {/* Spreadsheet Data Entry Grid */}
          {loading ? (
            <div className="py-12 text-center text-slate-500 font-mono">
              [ LOADING MARKS ENTRY MATRIX... ]
            </div>
          ) : students.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-mono bg-slate-900 border border-slate-800">
              No students enrolled in Class {selectedClass}.
            </div>
          ) : (
            <div className="border border-slate-700 bg-slate-950 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono">
                <thead className="bg-slate-900 border-b border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-300 w-32 border-r border-slate-800">
                      Admission No
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-300 w-64 border-r border-slate-800">
                      Student Name
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-300 w-36 border-r border-slate-800">
                      Marks (/{maxMarks})
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-300 w-28 border-r border-slate-800">
                      Percentage
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-300 w-28 border-r border-slate-800">
                      CBSE Grade
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-300">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {students.map((student, idx) => {
                    const score = marksMap[student.id] ?? 0;
                    const pct = maxMarks > 0 ? (score / maxMarks) * 100 : 0;
                    const gradeInfo = calculateCbseGrade(pct);

                    return (
                      <tr
                        key={student.id}
                        className={`hover:bg-slate-900/60 transition-colors ${
                          idx % 2 === 0 ? 'bg-slate-950' : 'bg-slate-900/30'
                        }`}
                      >
                        <td className="py-2 px-3 text-blue-400 font-bold border-r border-slate-800">
                          {student.admissionNo}
                        </td>
                        <td className="py-2 px-3 text-white font-bold border-r border-slate-800">
                          {student.fullName}
                        </td>
                        <td className="py-1.5 px-3 border-r border-slate-800">
                          <input
                            type="number"
                            min="0"
                            max={maxMarks}
                            value={score}
                            onChange={(e) => handleScoreChange(student.id, e.target.value)}
                            className="w-24 bg-slate-900 border border-slate-700 px-2 py-1 text-white font-mono text-xs rounded-none focus:border-blue-500 focus:outline-none"
                          />
                        </td>
                        <td className="py-2 px-3 text-slate-300 border-r border-slate-800 font-bold">
                          {pct.toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 border-r border-slate-800">
                          <SquareBadge
                            status={gradeInfo.grade}
                            variant={
                              gradeInfo.grade.startsWith('A')
                                ? 'active'
                                : gradeInfo.grade.startsWith('E')
                                ? 'danger'
                                : 'info'
                            }
                          />
                        </td>
                        <td className="py-1.5 px-3">
                          <input
                            type="text"
                            value={remarksMap[student.id] || gradeInfo.remarks}
                            onChange={(e) =>
                              setRemarksMap((prev) => ({
                                ...prev,
                                [student.id]: e.target.value,
                              }))
                            }
                            placeholder="Remarks..."
                            className="w-full bg-slate-900 border border-slate-800 px-2 py-1 text-slate-300 font-mono text-xs rounded-none focus:border-blue-500 focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
