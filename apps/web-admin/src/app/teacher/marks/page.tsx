'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareSelect, SquareBadge, SquareInput } from '@/components/ui/SquarePrimitives';
import { calculateCbseGrade } from '@school-saas/contracts';

interface AssessmentItem {
  id: string;
  name: string;
  maxMarks: number;
  termName: string;
  subjectName: string;
}

interface TermItem {
  id: string;
  name: string;
}

interface SubjectItem {
  id: string;
  code: string;
  name: string;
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
  const [enteredMap, setEnteredMap] = useState<Record<string, boolean>>({});
  const [absentMap, setAbsentMap] = useState<Record<string, boolean>>({});
  const [remarksMap, setRemarksMap] = useState<Record<string, string>>({});
  const [hasSavedMarks, setHasSavedMarks] = useState(false);
  const [loadingMarks, setLoadingMarks] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Quick Create Assessment state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [terms, setTerms] = useState<TermItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [mySubjectNames, setMySubjectNames] = useState<Set<string>>(new Set());
  const [newAssessName, setNewAssessName] = useState('');
  const [newAssessTermId, setNewAssessTermId] = useState('');
  const [newAssessSubjectId, setNewAssessSubjectId] = useState('');
  const [newAssessMaxMarks, setNewAssessMaxMarks] = useState('100');
  const [creatingAssess, setCreatingAssess] = useState(false);

  const loadAssessments = async (): Promise<string> => {
    try {
      const assessRes = await fetchWithAuth<{ assessments: AssessmentItem[] }>('/v1/academics/assessments');
      const assessList = assessRes.assessments || [];
      setAssessments(assessList);
      if (assessList.length > 0) {
        setSelectedAssessmentId((prev) => prev || assessList[0].id);
        return assessList[0].id;
      }
    } catch (err) {
      console.error(err);
      setResultMsg({ type: 'error', text: err instanceof Error ? err.message : 'Assessments could not be loaded.' });
    }
    return '';
  };

  const loadPrerequisites = async () => {
    try {
      const [termsRes, subjectsRes] = await Promise.all([
        fetchWithAuth<{ terms: TermItem[] }>('/v1/academics/terms'),
        fetchWithAuth<{ subjects: SubjectItem[] }>('/v1/school/subjects'),
      ]);
      setTerms(termsRes.terms || []);
      setSubjects(subjectsRes.subjects || []);

      if (termsRes.terms && termsRes.terms.length > 0) {
        setNewAssessTermId((prev) => prev || termsRes.terms[0].id);
      }
      if (subjectsRes.subjects && subjectsRes.subjects.length > 0) {
        setNewAssessSubjectId((prev) => prev || subjectsRes.subjects[0].id);
      }
    } catch (err) {
      console.error(err);
      setResultMsg({ type: 'error', text: err instanceof Error ? err.message : 'Academic terms and subjects could not be loaded.' });
    }
  };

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

        const firstAssessId = await loadAssessments();
        await loadPrerequisites();
        fetchWithAuth<{ mappings: Array<{ subject: { id: string; name: string }; teacher: { id: string } | null }> }>('/v1/school/class-subjects')
          .then((mRes) => {
            const names = new Set(
              (mRes.mappings || [])
                .filter((m) => m.teacher?.id === verifyRes.user.id)
                .map((m) => m.subject.name)
            );
            setMySubjectNames(names);
          })
          .catch(() => {});

        // 2. Fetch Classes
        const classRes = await fetchWithAuth<{ classes: string[] }>('/v1/school/classes');
        const availableClasses = classRes.classes || [];
        setClasses(availableClasses);
        if (availableClasses.length > 0) {
          setSelectedClass(availableClasses[0]);
          await loadStudents(availableClasses[0], firstAssessId);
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

  const handleCreateTermQuick = async () => {
    try {
      const termRes = await fetchWithAuth<{ term: TermItem }>('/v1/academics/terms', {
        method: 'POST',
        body: JSON.stringify({ name: 'Term 1', weightagePercent: 50 }),
      });
      await loadPrerequisites();
      setNewAssessTermId(termRes.term.id);
      setResultMsg({ type: 'success', text: 'Term 1 created successfully.' });
    } catch (err) {
      setResultMsg({ type: 'error', text: err instanceof Error ? err.message : 'Failed to create term' });
    }
  };

  const handleCreateAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssessName.trim() || !newAssessTermId || !newAssessSubjectId) return;

    setCreatingAssess(true);
    setResultMsg(null);
    try {
      const res = await fetchWithAuth<{ assessment: { id: string; name: string } }>('/v1/academics/assessments', {
        method: 'POST',
        body: JSON.stringify({
          termId: newAssessTermId,
          subjectId: newAssessSubjectId,
          name: newAssessName.trim(),
          maxMarks: parseFloat(newAssessMaxMarks) || 100,
        }),
      });

      await loadAssessments();
      setSelectedAssessmentId(res.assessment.id);
      setShowCreateModal(false);
      setNewAssessName('');
      setResultMsg({ type: 'success', text: `Assessment "${res.assessment.name}" created and selected.` });
    } catch (err) {
      setResultMsg({ type: 'error', text: err instanceof Error ? err.message : 'Failed to create assessment' });
    } finally {
      setCreatingAssess(false);
    }
  };

  const loadSavedMarksForAssessment = async (assessmentId: string, roster: StudentItem[]) => {
    if (!assessmentId || roster.length === 0) return;
    setLoadingMarks(true);
    try {
      const marksRes = await fetchWithAuth<{
        marks: Array<{ studentId: string; marksObtained: number; remarks?: string | null }>;
      }>(`/v1/academics/marks?assessmentId=${encodeURIComponent(assessmentId)}`);

      const savedById = new Map<string, { marksObtained: number; remarks?: string | null }>();
      (marksRes.marks || []).forEach((m) => savedById.set(m.studentId, m));

      const nextMarks: Record<string, number> = {};
      const nextEntered: Record<string, boolean> = {};
      const nextAbsent: Record<string, boolean> = {};
      const nextRemarks: Record<string, string> = {};
      let foundAny = false;

      roster.forEach((s) => {
        const saved = savedById.get(s.id);
        if (saved) {
          foundAny = true;
          nextMarks[s.id] = Number(saved.marksObtained) || 0;
          nextEntered[s.id] = true;
          const isAbs = (saved.remarks || '').toUpperCase() === 'ABSENT';
          nextAbsent[s.id] = isAbs;
          if (saved.remarks) nextRemarks[s.id] = saved.remarks;
        } else {
          nextMarks[s.id] = 0;
          nextEntered[s.id] = false;
          nextAbsent[s.id] = false;
        }
      });

      setHasSavedMarks(foundAny);
      setMarksMap(nextMarks);
      setEnteredMap(nextEntered);
      setAbsentMap(nextAbsent);
      setRemarksMap(nextRemarks);
    } catch (err) {
      setResultMsg({ type: 'error', text: err instanceof Error ? err.message : 'Saved marks could not be loaded.' });
    } finally {
      setLoadingMarks(false);
    }
  };

  const loadStudents = async (cls: string, assessmentId: string = selectedAssessmentId) => {
    try {
      const res = await fetchWithAuth<{ students: StudentItem[] }>(
        `/v1/school/students?classSection=${encodeURIComponent(cls)}`
      );
      const list = res.students || [];
      setStudents(list);

      if (assessmentId) {
        await loadSavedMarksForAssessment(assessmentId, list);
      } else {
        const defaultMarks: Record<string, number> = {};
        const defaultEntered: Record<string, boolean> = {};
        list.forEach((s) => {
          defaultMarks[s.id] = 0;
          defaultEntered[s.id] = false;
        });
        setMarksMap(defaultMarks);
        setEnteredMap(defaultEntered);
        setAbsentMap({});
        setHasSavedMarks(false);
      }
    } catch (err) {
      console.error(err);
      setResultMsg({ type: 'error', text: err instanceof Error ? err.message : 'Student roster could not be loaded.' });
    }
  };

  useEffect(() => {
    if (selectedAssessmentId && students.length > 0) {
      loadSavedMarksForAssessment(selectedAssessmentId, students);
    }
  }, [selectedAssessmentId]);

  const handleClassChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const cls = e.target.value;
    setSelectedClass(cls);
    loadStudents(cls, selectedAssessmentId);
  };

  const selectedAssessment = assessments.find((a) => a.id === selectedAssessmentId);
  const maxMarks = selectedAssessment?.maxMarks || 100;

  const handleScoreChange = (studentId: string, val: string) => {
    const num = Math.min(Math.max(0, parseFloat(val) || 0), maxMarks);
    setMarksMap((prev) => ({
      ...prev,
      [studentId]: num,
    }));
    setEnteredMap((prev) => ({ ...prev, [studentId]: true }));
  };

  const handleSubmitMarks = async () => {
    if (!selectedAssessmentId || students.length === 0) return;

    const incompleteCount = students.filter((student) => !absentMap[student.id] && !enteredMap[student.id]).length;
    if (incompleteCount > 0) {
      setResultMsg({
        type: 'error',
        text: `Enter marks or mark absent for all students. ${incompleteCount} row(s) need attention.`,
      });
      return;
    }

    setSubmitting(true);
    setResultMsg(null);

    const entries = students.map((s) => {
      const isAbs = Boolean(absentMap[s.id]);
      return {
        studentId: s.id,
        marksObtained: isAbs ? 0 : (marksMap[s.id] ?? 0),
        remarks: isAbs ? 'ABSENT' : (remarksMap[s.id] || 'Term evaluation'),
      };
    });

    try {
      const res = await fetchWithAuth<{ success: boolean; count: number }>('/v1/academics/marks/bulk', {
        method: 'POST',
        body: JSON.stringify({
          assessmentId: selectedAssessmentId,
          entries,
        }),
      });
      setHasSavedMarks(true);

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
                Exam Marks & Grading Entry
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Spreadsheet Marks Matrix // Automatic CBSE & ICSE Grade Calculations
              </p>
            </div>
            <div className="flex items-center gap-2">
              <SquareButton
                variant="outline"
                size="sm"
                onClick={() => setShowCreateModal(true)}
              >
                + Create Assessment
              </SquareButton>
              <SquareButton
                variant="primary"
                size="sm"
                onClick={handleSubmitMarks}
                disabled={submitting || students.length === 0 || !selectedAssessmentId}
              >
                {submitting ? '[ COMPUTING & SAVING... ]' : 'SAVE MARKS SHEET'}
              </SquareButton>
            </div>
          </div>

          {resultMsg && (
            <div
              role={resultMsg.type === 'error' ? 'alert' : 'status'}
              className={`p-3 text-xs border ${
                resultMsg.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-600 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/80 border-red-600 text-red-800 dark:text-red-200'
              }`}
            >
              [{resultMsg.type.toUpperCase()}]: {resultMsg.text}
            </div>
          )}

          {assessments.length === 0 && (
            <div className="bg-amber-50 dark:bg-amber-950/60 border border-amber-400 dark:border-amber-600 p-4 text-xs text-amber-900 dark:text-amber-200 flex justify-between items-center">
              <div>
                <div className="font-bold uppercase tracking-wider">[ DEPENDENCY REQUIRED ]: No Exam Assessments Found</div>
                <p className="text-amber-800 dark:text-amber-300 mt-1">
                  To record marks, create an assessment (e.g. Periodic Test 1, Term End) mapped to an active subject and academic term.
                </p>
              </div>
              <SquareButton variant="primary" size="sm" onClick={() => setShowCreateModal(true)}>
                + Create Assessment
              </SquareButton>
            </div>
          )}

          {/* Quick Create Assessment Modal */}
          {showCreateModal && (
            <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
              <div className="bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-700 p-6 max-w-lg w-full space-y-4">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-2">
                  <h3 className="text-sm font-bold uppercase text-slate-900 dark:text-white">Quick Create Exam Assessment</h3>
                  <button onClick={() => setShowCreateModal(false)} className="text-slate-500 dark:text-slate-400 hover:text-white">✕</button>
                </div>

                <form onSubmit={handleCreateAssessment} className="space-y-3 text-xs">
                  {terms.length === 0 ? (
                    <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-slate-700 dark:text-slate-300">
                      <p className="mb-2">No exam terms (e.g. Term 1, Term 2) exist yet.</p>
                      <SquareButton type="button" variant="primary" size="sm" onClick={handleCreateTermQuick}>
                        + Initialize Term 1 (50% Weightage)
                      </SquareButton>
                    </div>
                  ) : (
                    <SquareSelect
                      label="Examination Term"
                      value={newAssessTermId}
                      onChange={(e) => setNewAssessTermId(e.target.value)}
                      options={terms.map((t) => ({ label: t.name, value: t.id }))}
                    />
                  )}

                  <SquareSelect
                    label="Subject"
                    value={newAssessSubjectId}
                    onChange={(e) => setNewAssessSubjectId(e.target.value)}
                    options={subjects.map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id }))}
                  />

                  <SquareInput
                    label="Assessment Name"
                    placeholder="e.g. Periodic Test 1, Half Yearly Written..."
                    value={newAssessName}
                    onChange={(e) => setNewAssessName(e.target.value)}
                    required
                  />

                  <SquareInput
                    label="Maximum Marks"
                    type="number"
                    value={newAssessMaxMarks}
                    onChange={(e) => setNewAssessMaxMarks(e.target.value)}
                    required
                  />

                  <div className="flex justify-end gap-2 pt-2">
                    <SquareButton type="button" variant="outline" size="sm" onClick={() => setShowCreateModal(false)}>
                      Cancel
                    </SquareButton>
                    <SquareButton type="submit" variant="primary" size="sm" disabled={creatingAssess}>
                      {creatingAssess ? 'Creating...' : '+ Commit Assessment'}
                    </SquareButton>
                  </div>
                </form>
              </div>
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
                  label: `${mySubjectNames.has(a.subjectName) ? '★ ' : ''}${a.subjectName} — ${a.name} (Max: ${a.maxMarks})`,
                  value: a.id,
                }))}
              />

              <SquareSelect
                label="Class-Section"
                value={selectedClass}
                onChange={handleClassChange}
                options={classes.map((c) => ({ label: `Class ${c}`, value: c }))}
              />

              <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs flex items-center justify-between gap-2">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">MAXIMUM MARKS:</span>{' '}
                  <strong className="text-blue-700 dark:text-blue-400 font-bold">{maxMarks}</strong>
                </div>
                {hasSavedMarks && (
                  <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">
                    LOADED SAVED MARKS
                  </span>
                )}
              </div>
            </div>
          </SquareCard>

          {/* Spreadsheet Data Entry Grid */}
          {loading ? (
            <div className="py-12 text-center text-slate-500 font-mono">
              [ LOADING MARKS ENTRY MATRIX... ]
            </div>
          ) : students.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              No students enrolled in Class {selectedClass}.
            </div>
          ) : (
            <div className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono">
                <thead className="bg-slate-100 dark:bg-slate-900 border-b border-slate-300 dark:border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-700 dark:text-slate-300 w-32 border-r border-slate-200 dark:border-slate-800">
                      Admission No
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-700 dark:text-slate-300 w-64 border-r border-slate-200 dark:border-slate-800">
                      Student Name
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-700 dark:text-slate-300 w-24 border-r border-slate-200 dark:border-slate-800">
                      Absent
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-700 dark:text-slate-300 w-36 border-r border-slate-200 dark:border-slate-800">
                      Marks (/{maxMarks})
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-700 dark:text-slate-300 w-28 border-r border-slate-200 dark:border-slate-800">
                      Percentage
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-700 dark:text-slate-300 w-28 border-r border-slate-200 dark:border-slate-800">
                      CBSE Grade
                    </th>
                    <th className="py-2.5 px-3 font-bold uppercase text-slate-700 dark:text-slate-300">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {students.map((student, idx) => {
                    const isAbsent = Boolean(absentMap[student.id]);
                    const score = isAbsent ? 0 : (marksMap[student.id] ?? 0);
                    const pct = maxMarks > 0 ? (score / maxMarks) * 100 : 0;
                    const gradeInfo = calculateCbseGrade(pct);

                    return (
                      <tr
                        key={student.id}
                        className={`hover:bg-blue-50/50 dark:hover:bg-slate-900/60 transition-colors ${
                          idx % 2 === 0 ? 'bg-white dark:bg-slate-950' : 'bg-slate-50/70 dark:bg-slate-900/30'
                        }`}
                      >
                        <td className="py-2 px-3 text-blue-700 dark:text-blue-400 font-bold border-r border-slate-200 dark:border-slate-800">
                          {student.admissionNo}
                        </td>
                        <td className="py-2 px-3 text-slate-900 dark:text-white font-bold border-r border-slate-200 dark:border-slate-800">
                          {student.fullName}
                        </td>
                        <td className="py-2 px-3 text-center border-r border-slate-200 dark:border-slate-800">
                          <input
                            type="checkbox"
                            checked={isAbsent}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setAbsentMap((prev) => ({ ...prev, [student.id]: checked }));
                              if (checked) {
                                setMarksMap((prev) => ({ ...prev, [student.id]: 0 }));
                                setEnteredMap((prev) => ({ ...prev, [student.id]: true }));
                                setRemarksMap((prev) => ({ ...prev, [student.id]: 'ABSENT' }));
                              } else {
                                setEnteredMap((prev) => ({ ...prev, [student.id]: false }));
                                setRemarksMap((prev) => ({
                                  ...prev,
                                  [student.id]: prev[student.id] === 'ABSENT' ? '' : prev[student.id],
                                }));
                              }
                            }}
                            className="w-4 h-4 accent-rose-600 cursor-pointer"
                            title="Mark student absent for this exam"
                          />
                        </td>
                        <td className="py-1.5 px-3 border-r border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            max={maxMarks}
                            aria-label={`Marks for ${student.fullName}`}
                            disabled={isAbsent || loadingMarks}
                            value={score}
                            onChange={(e) => handleScoreChange(student.id, e.target.value)}
                            className="w-24 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-slate-900 dark:text-white disabled:opacity-50 font-sans tabular-nums text-xs rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                          />
                        </td>
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-800 font-bold tabular-nums">
                          {pct.toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 dark:border-slate-800">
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
                            aria-label={`Remarks for ${student.fullName}`}
                            value={remarksMap[student.id] || gradeInfo.remarks}
                            onChange={(e) =>
                              setRemarksMap((prev) => ({
                                ...prev,
                                [student.id]: e.target.value,
                              }))
                            }
                            placeholder="Remarks..."
                            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-slate-700 dark:text-slate-200 font-sans text-xs rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </SquareLayout>
    );
  }
