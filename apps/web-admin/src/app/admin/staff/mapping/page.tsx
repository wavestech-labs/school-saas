'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareBadge, SquareInput, SquareSelect } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface SchoolClass {
  id: string;
  name: string;
  numericOrder: number;
  sections: Array<{
    id: string;
    name: string;
    classTeacherUserId?: string | null;
    classTeacher?: { id: string; name: string; email: string } | null;
  }>;
}

interface SubjectItem {
  id: string;
  name: string;
  code: string;
  type: string;
}

interface TeacherItem {
  id: string;
  userId: string;
  name?: string;
  email: string;
  role: string;
  classTeacherOf?: { sectionId: string; className: string; sectionName: string } | null;
  subjectAssignments?: Array<{ id: string; className: string; subjectName: string }>;
}

interface ClassSubjectMapping {
  id: string;
  class: { id: string; name: string };
  subject: { id: string; name: string; code: string; type: string };
  teacher: { id: string; name?: string; email: string } | null;
}

export default function FacultyMappingPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [classList, setClassList] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [mappings, setMappings] = useState<ClassSubjectMapping[]>([]);
  const [loading, setLoading] = useState(true);
  const [assigning, setAssigning] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingDeleteMapping, setPendingDeleteMapping] = useState<ClassSubjectMapping | null>(null);
  const [removingMapping, setRemovingMapping] = useState(false);

  // Form state
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState('');

  // Class-Teacher Section Assignment state
  const [ctSectionId, setCtSectionId] = useState('');
  const [ctTeacherUserId, setCtTeacherUserId] = useState('');
  const [savingCt, setSavingCt] = useState(false);
  const [ctConflictMsg, setCtConflictMsg] = useState<string | null>(null);

  // Quick create subject modal state
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [newSubName, setNewSubName] = useState('');
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubType, setNewSubType] = useState<'SCHOLASTIC' | 'CO_SCHOLASTIC'>('SCHOLASTIC');
  const [creatingSubject, setCreatingSubject] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [classRes, subRes, staffRes, mapRes] = await Promise.all([
        fetchWithAuth<{ classes?: any[]; classList?: SchoolClass[] }>('/v1/school/classes').catch(() => ({ classList: [], classes: [] })),
        fetchWithAuth<{ subjects: SubjectItem[] }>('/v1/school/subjects').catch(() => ({ subjects: [] })),
        fetchWithAuth<{ staff: TeacherItem[] }>('/v1/school/staff').catch(() => ({ staff: [] })),
        fetchWithAuth<{ mappings: ClassSubjectMapping[] }>('/v1/school/class-subjects').catch(() => ({ mappings: [] })),
      ]);

      const cls = classRes.classList || (classRes.classes as unknown as SchoolClass[]) || [];
      const subs = subRes.subjects || [];
      const stf = staffRes.staff || [];
      const teachingStaff = stf.filter((s) => s.role === 'TEACHER' || s.role === 'CLASS_TEACHER');

      setClassList(cls);
      setSubjects(subs);
      setTeachers(teachingStaff);
      setMappings(mapRes.mappings || []);

      if (cls.length > 0 && !selectedClassId) setSelectedClassId(cls[0].id);
      if (cls.length > 0 && cls[0].sections.length > 0 && !ctSectionId) {
        setCtSectionId(cls[0].sections[0].id);
        setCtTeacherUserId(cls[0].sections[0].classTeacherUserId || '');
      }
      if (subs.length > 0 && !selectedSubjectId) setSelectedSubjectId(subs[0].id);
      if (teachingStaff.length > 0 && !selectedTeacherId) setSelectedTeacherId(teachingStaff[0].userId);
    } catch (err: unknown) {
      console.error(err);
    } finally {
      setLoading(false);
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

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'SCHOOL_ADMIN';
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        });

        await loadData();
      } catch (err: unknown) {
        console.error(err);
        router.push('/login');
      }
    }
    init();
  }, [router]);

  const handleAssignClassTeacher = async (forceReassign = false) => {
    if (!ctSectionId) return;
    setSavingCt(true);
    setActionMsg(null);
    setCtConflictMsg(null);
    try {
      await fetchWithAuth(`/v1/school/sections/${ctSectionId}/class-teacher`, {
        method: 'PATCH',
        body: JSON.stringify({
          teacherUserId: ctTeacherUserId || null,
          forceReassign,
        }),
      });
      setActionMsg({
        type: 'success',
        text: ctTeacherUserId ? 'Class Teacher assigned to section.' : 'Class Teacher unassigned from section.',
      });
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to assign Class Teacher';
      if (msg.toLowerCase().includes('already class teacher')) {
        setCtConflictMsg(msg);
      } else {
        setActionMsg({ type: 'error', text: msg });
      }
    } finally {
      setSavingCt(false);
    }
  };

  const executeDeleteMapping = async () => {
    if (!pendingDeleteMapping) return;
    setRemovingMapping(true);
    setActionMsg(null);
    try {
      await fetchWithAuth(`/v1/school/class-subjects/${pendingDeleteMapping.id}`, { method: 'DELETE' });
      setActionMsg({
        type: 'success',
        text: `Removed ${pendingDeleteMapping.subject.name} mapping from ${pendingDeleteMapping.class.name}.`,
      });
      setPendingDeleteMapping(null);
      await loadData();
    } catch (err: unknown) {
      setActionMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to remove mapping. Please try again.',
      });
      setPendingDeleteMapping(null);
    } finally {
      setRemovingMapping(false);
    }
  };

  const handleAssignMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId || !selectedSubjectId) {
      setActionMsg({ type: 'error', text: 'Please select both a class and a subject.' });
      return;
    }

    setAssigning(true);
    setActionMsg(null);
    try {
      await fetchWithAuth('/v1/school/class-subjects', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          subjectId: selectedSubjectId,
          teacherUserId: selectedTeacherId || undefined,
        }),
      });

      const clsObj = classList.find((c) => c.id === selectedClassId);
      const subObj = subjects.find((s) => s.id === selectedSubjectId);
      const tchObj = teachers.find((t) => t.userId === selectedTeacherId);

      setActionMsg({
        type: 'success',
        text: `Assigned: ${tchObj?.name || tchObj?.email || 'Faculty'} to teach ${subObj?.name} in ${clsObj?.name}.`,
      });

      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Assignment failed';
      setActionMsg({ type: 'error', text: msg });
    } finally {
      setAssigning(false);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubName.trim()) return;

    setCreatingSubject(true);
    try {
      const autoCode = newSubCode.trim() || ('SUB_' + newSubName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '_').slice(0, 10));
      const res = await fetchWithAuth<{ subject: SubjectItem }>('/v1/school/subjects', {
        method: 'POST',
        body: JSON.stringify({
          name: newSubName.trim(),
          code: autoCode,
          type: newSubType,
        }),
      });

      setShowSubjectModal(false);
      setNewSubName('');
      setNewSubCode('');
      setNewSubType('SCHOLASTIC');
      await loadData();
      setSelectedSubjectId(res.subject.id);
      setActionMsg({ type: 'success', text: `Subject created successfully: ${res.subject.name} (${res.subject.code})` });
    } catch (err: unknown) {
      setActionMsg({ type: 'error', text: err instanceof Error ? err.message : 'Failed to create subject' });
    } finally {
      setCreatingSubject(false);
    }
  };

  const columns: Column<ClassSubjectMapping>[] = [
    {
      header: 'Class / Grade',
      cell: (row) => <span className="font-bold text-slate-900 dark:text-white font-mono">{row.class.name}</span>,
      className: 'w-40',
    },
    {
      header: 'Subject Name',
      cell: (row) => (
        <div>
          <span className="font-bold text-cyan-700 dark:text-cyan-400">{row.subject.name}</span>
          <span className="text-[10px] text-slate-500 font-mono ml-2">({row.subject.code})</span>
        </div>
      ),
      className: 'w-56',
    },
    {
      header: 'Type',
      cell: (row) => <SquareBadge status={row.subject.type} variant="info" />,
      className: 'w-36',
    },
    {
      header: 'Assigned Subject Teacher',
      cell: (row) =>
        row.teacher ? (
          <div>
            <span className="font-bold text-emerald-700 dark:text-emerald-400">{row.teacher.name || row.teacher.email}</span>
            {row.teacher.name && (
              <span className="text-[10px] text-slate-500 font-mono ml-2">({row.teacher.email})</span>
            )}
          </div>
        ) : (
          <span className="text-amber-700 dark:text-amber-400 text-xs italic">[ Unassigned Faculty ]</span>
        ),
      className: 'w-64',
    },
    {
      header: 'Action',
      cell: (row) => (
        <SquareButton variant="danger" size="sm" onClick={() => setPendingDeleteMapping(row)}>
          Remove
        </SquareButton>
      ),
      className: 'w-24 text-right',
    },
  ];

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
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 gap-2">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Class-Subject & Faculty Assignment Matrix
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Curriculum Mapping // Assign Verified Faculty Members to Specific Class Subjects
              </p>
            </div>
            <div className="flex gap-2">
              <SquareButton variant="outline" size="sm" onClick={() => setShowSubjectModal(true)}>
                + New Master Subject
              </SquareButton>
              <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/staff')}>
                Staff Directory
              </SquareButton>
            </div>
          </div>

          {actionMsg && (
            <div
              className={`p-3 text-xs border ${
                actionMsg.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-600 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/80 border-red-600 text-red-800 dark:text-red-200'
              }`}
            >
              [{actionMsg.type.toUpperCase()}]: {actionMsg.text}
            </div>
          )}

          {/* Section Class-Teacher Assignment (Smart Free vs Assigned Dropdown) */}
          <SquareCard title="1. Section Class-Teacher Assignment (Availability-Aware)">
            <div className="space-y-3 pt-2">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300 mb-1">
                    Class & Section
                  </label>
                  <select
                    id="ct-section-select"
                    value={ctSectionId}
                    onChange={(e) => {
                      const secId = e.target.value;
                      setCtSectionId(secId);
                      setCtConflictMsg(null);
                      const foundSec = classList.flatMap((c) => c.sections).find((s) => s.id === secId);
                      setCtTeacherUserId(foundSec?.classTeacherUserId || '');
                    }}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 font-mono"
                  >
                    <option value="">-- Select Section --</option>
                    {classList.flatMap((c) =>
                      c.sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {c.name} - {s.name}{' '}
                          {s.classTeacher ? `(Class Teacher: ${s.classTeacher.name})` : '(Unassigned)'}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300 mb-1">
                    Select Class Teacher (Shows Existing Class Assignment)
                  </label>
                  <select
                    id="ct-teacher-select"
                    value={ctTeacherUserId}
                    onChange={(e) => {
                      setCtTeacherUserId(e.target.value);
                      setCtConflictMsg(null);
                    }}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 font-mono"
                  >
                    <option value="">-- Unassigned / Clear Class Teacher --</option>
                    {teachers.map((t) => {
                      const assignedElsewhere =
                        t.classTeacherOf && t.classTeacherOf.sectionId !== ctSectionId
                          ? `${t.classTeacherOf.className} - ${t.classTeacherOf.sectionName}`
                          : null;
                      const statusLabel = assignedElsewhere
                        ? `[CLASS TEACHER: ${assignedElsewhere}]`
                        : t.classTeacherOf
                        ? `[CURRENT SECTION]`
                        : `[FREE]`;
                      return (
                        <option key={t.userId} value={t.userId}>
                          {statusLabel} {t.name || t.email} ({t.role})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <SquareButton
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={savingCt || !ctSectionId}
                  onClick={() => handleAssignClassTeacher(false)}
                >
                  {savingCt ? 'SAVING...' : 'SAVE CLASS TEACHER'}
                </SquareButton>
              </div>

              {ctConflictMsg && (
                <div className="bg-amber-50 dark:bg-amber-950/60 border border-amber-400 p-3 rounded-lg text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>{ctConflictMsg}</span>
                  <SquareButton
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => handleAssignClassTeacher(true)}
                  >
                    Confirm & Reassign Here
                  </SquareButton>
                </div>
              )}
            </div>
          </SquareCard>

          {/* Assignment Control Card */}
          <SquareCard title="2. Link Subject & Assign Teacher">
            <form onSubmit={handleAssignMapping} className="space-y-4 pt-2">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Class */}
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300">
                      Target School Class
                    </label>
                  </div>
                  <select
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                    required
                  >
                    <option value="">-- Select Class --</option>
                    {classList.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Subject */}
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300">
                      Curriculum Subject
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowSubjectModal(true)}
                      className="text-[10px] text-cyan-700 dark:text-cyan-400 hover:text-cyan-800 dark:text-cyan-300 underline font-mono"
                    >
                      [+ Quick Add]
                    </button>
                  </div>
                  <select
                    value={selectedSubjectId}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                    required
                  >
                    <option value="">-- Select Subject --</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Teacher */}
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300">
                      Assigned Subject Teacher
                    </label>
                    <button
                      type="button"
                      onClick={() => router.push('/admin/staff/import')}
                      className="text-[10px] text-cyan-700 dark:text-cyan-400 hover:text-cyan-800 dark:text-cyan-300 underline font-mono"
                    >
                      [+ Bulk Staff]
                    </button>
                  </div>
                  <select
                    value={selectedTeacherId}
                    onChange={(e) => setSelectedTeacherId(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                  >
                    <option value="">-- Select Faculty / Teacher --</option>
                    {teachers.map((t) => {
                      const subCount = t.subjectAssignments?.length || 0;
                      const loadText = subCount === 0 ? 'Free (0 subjects)' : `${subCount} subject${subCount > 1 ? 's' : ''}`;
                      return (
                        <option key={t.userId} value={t.userId}>
                          {t.name || t.email} ({t.role}) — {loadText}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                <SquareButton
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={assigning || !selectedClassId || !selectedSubjectId}
                >
                  {assigning ? '[ ASSIGNING... ]' : '+ SAVE SUBJECT FACULTY ASSIGNMENT'}
                </SquareButton>
              </div>
            </form>
          </SquareCard>

          {/* Active Mappings Table */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Active Class Curriculum & Faculty Roster ({mappings.length} Mappings)
              </span>
            </div>
            <SquareTable
              columns={columns}
              data={mappings}
              keyExtractor={(item) => item.id}
              isLoading={loading}
              emptyMessage="No class subjects mapped yet. Select a class and subject above to establish assignments."
            />
          </div>

          {/* Quick Create Subject Modal */}
          {showSubjectModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 font-mono">
              <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                    + CREATE NEW MASTER SUBJECT
                  </span>
                  <button
                    onClick={() => setShowSubjectModal(false)}
                    className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-white"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleCreateSubject} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Subject Official Name
                    </label>
                    <SquareInput
                      placeholder="e.g. Mathematics, English Core, Physics"
                      value={newSubName}
                      onChange={(e) => setNewSubName(e.target.value)}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Subject Code (System Unique ID)
                    </label>
                    <div className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-mono text-cyan-700 dark:text-cyan-400 font-bold flex items-center justify-between select-all">
                      <span>{newSubName.trim() ? 'SUB_' + newSubName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '_').slice(0, 10) : 'SUB_AUTO_ALLOCATED'}</span>
                      <span className="text-[9px] bg-cyan-50 dark:bg-cyan-950 border border-cyan-800 text-cyan-800 dark:text-cyan-300 px-1.5 py-0.5">
                        AUTO // VIEW ONLY
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Curriculum Classification
                    </label>
                    <select
                      value={newSubType}
                      onChange={(e) => setNewSubType(e.target.value as 'SCHOLASTIC' | 'CO_SCHOLASTIC')}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                    >
                      <option value="SCHOLASTIC">SCHOLASTIC (Academic / Exam Gradebook)</option>
                      <option value="CO_SCHOLASTIC">CO_SCHOLASTIC (Sports, Arts, Discipline)</option>
                    </select>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <SquareButton
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowSubjectModal(false)}
                    >
                      Cancel
                    </SquareButton>
                    <SquareButton
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={creatingSubject}
                    >
                      {creatingSubject ? 'Saving Subject...' : '+ Save Subject'}
                    </SquareButton>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
        <ConfirmDialog
          open={pendingDeleteMapping !== null}
          variant="danger"
          loading={removingMapping}
          title="Remove Subject Mapping?"
          description={
            pendingDeleteMapping
              ? `Remove "${pendingDeleteMapping.subject.name}" from "${pendingDeleteMapping.class.name}"${pendingDeleteMapping.teacher ? ` (currently assigned to ${pendingDeleteMapping.teacher.name || pendingDeleteMapping.teacher.email})` : ''}?`
              : ''
          }
          consequence="This removes the subject-teacher link for this class. You can re-add it later if needed."
          confirmLabel="Remove Mapping"
          onCancel={() => {
            if (!removingMapping) setPendingDeleteMapping(null);
          }}
          onConfirm={executeDeleteMapping}
        />
      </SquareLayout>
    );
  }
