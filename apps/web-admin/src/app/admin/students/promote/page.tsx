'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareBadge, SquareSelect } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface SchoolClass {
  id: string;
  name: string;
  numericOrder: number;
  sections: Array<{ id: string; name: string }>;
}

interface AcademicYear {
  id: string;
  name: string;
  isActive: boolean;
}

interface StudentPerformance {
  id: string;
  admissionNo: string;
  fullName: string;
  classSection: string;
  classId?: string;
  sectionId?: string;
  avgMarks: number;
  hasMarks: boolean;
  isPassed: boolean;
}

export default function StudentPromotionPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [classList, setClassList] = useState<SchoolClass[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);

  // Promotion parameters
  const [sourceClassId, setSourceClassId] = useState('');
  const [sourceSectionId, setSourceSectionId] = useState(''); // empty means all sections
  const [targetType, setTargetType] = useState<'CLASS' | 'GRADUATION'>('CLASS');
  const [targetClassId, setTargetClassId] = useState('');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [targetAcademicYearId, setTargetAcademicYearId] = useState('');

  // Student roster state
  const [students, setStudents] = useState<StudentPerformance[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    sourceLabel: string;
    targetLabel: string;
    targetClassId?: string;
    targetSectionId?: string;
    count: number;
  } | null>(null);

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

        const [classRes, yearRes] = await Promise.all([
          fetchWithAuth<{ classes?: any[]; classList?: SchoolClass[] }>('/v1/school/classes').catch(() => ({ classList: [], classes: [] })),
          fetchWithAuth<{ academicYears: AcademicYear[] }>('/v1/school/academic-years').catch(() => ({ academicYears: [] })),
        ]);

        const classes = classRes.classList || (classRes.classes as unknown as SchoolClass[]) || [];
        const years = yearRes.academicYears || [];

        setClassList(classes);
        setAcademicYears(years);

        if (years.length > 0) {
          const active = years.find((y: AcademicYear & { isCurrent?: boolean }) => y.isCurrent || y.isActive) || years[0];
          setTargetAcademicYearId(active.id);
        }

        if (classes.length > 0) {
          setSourceClassId(classes[0].id);
          // Auto select next class as target if available
          if (classes.length > 1) {
            setTargetClassId(classes[1].id);
            setTargetSectionId(classes[1].sections[0]?.id || '');
          } else {
            setTargetClassId(classes[0].id);
            setTargetSectionId(classes[0].sections[0]?.id || '');
          }
          loadClassStudents(classes[0].id, '', classes);
        }
      } catch (err: unknown) {
        console.error(err);
        router.push('/login');
      }
    }
    init();
  }, [router]);

  const loadClassStudents = async (cId: string, sId: string, currentClasses?: SchoolClass[]) => {
    if (!cId) return;
    setLoading(true);
    setSelectedIds(new Set());
    try {
      const activeList = currentClasses && currentClasses.length > 0 ? currentClasses : classList;
      const selectedClass = activeList.find((c) => c.id === cId);
      const queryParam = sId || cId || selectedClass?.name || '';

      const res = await fetchWithAuth<{ students: StudentPerformance[] }>(
        `/v1/school/students/class-performance/${encodeURIComponent(queryParam)}`
      );

      let list = res.students || [];
      if (sId) {
        list = list.filter((s) => s.sectionId === sId);
      }
      setStudents(list);

      // Keep ungraded students visible for manual review; only scored passes are preselected.
      const passedIds = new Set(list.filter((s) => s.hasMarks && s.isPassed).map((s) => s.id));
      setSelectedIds(passedIds);
    } catch (err: unknown) {
      console.error(err);
      setStudents([]);
      setActionMsg({ type: 'error', text: err instanceof Error ? err.message : 'Student roster could not be loaded.' });
    } finally {
      setLoading(false);
    }
  };

  const handleSourceClassChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const cId = e.target.value;
    setSourceClassId(cId);
    setSourceSectionId('');
    loadClassStudents(cId, '');
  };

  const handleSourceSectionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const sId = e.target.value;
    setSourceSectionId(sId);
    loadClassStudents(sourceClassId, sId);
  };

  const handleTargetClassChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const cId = e.target.value;
    setTargetClassId(cId);
    const targetObj = classList.find((c) => c.id === cId);
    setTargetSectionId(targetObj?.sections[0]?.id || '');
  };

  const toggleSelectStudent = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const handleSelectOnlyPassed = () => {
    const passedIds = new Set(students.filter((s) => s.hasMarks && s.isPassed).map((s) => s.id));
    setSelectedIds(passedIds);
  };

  const handleSelectAll = () => {
    setSelectedIds(new Set(students.map((s) => s.id)));
  };

  const handleDeselectAll = () => {
    setSelectedIds(new Set());
  };

  const handleExecutePromotion = async () => {
    if (selectedIds.size === 0) {
      setActionMsg({ type: 'error', text: 'Please select at least one student to promote.' });
      return;
    }

    const sourceObj = classList.find((c) => c.id === sourceClassId);
    const sourceLabel = sourceObj ? sourceObj.name : 'Current Class';

    let targetLabel = 'GRADUATED';
    let targetClassIdParam: string | undefined = undefined;
    let targetSectionIdParam: string | undefined = undefined;

    if (targetType === 'CLASS') {
      const targetObj = classList.find((c) => c.id === targetClassId);
      if (!targetObj) {
        setActionMsg({ type: 'error', text: 'Please select a valid destination class.' });
        return;
      }
      const targetSecObj = targetObj.sections.find((s) => s.id === targetSectionId);
      const secName = targetSecObj ? targetSecObj.name : (targetObj.sections[0]?.name || 'A');
      targetLabel = `${targetObj.name} - ${secName}`;
      targetClassIdParam = targetObj.id;
      targetSectionIdParam = targetSecObj?.id || targetObj.sections[0]?.id;
    }

    setPendingPromotion({
      sourceLabel,
      targetLabel,
      targetClassId: targetClassIdParam,
      targetSectionId: targetSectionIdParam,
      count: selectedIds.size,
    });
  };

  const executeConfirmedPromotion = async () => {
    if (!pendingPromotion) return;
    setPromoting(true);
    setActionMsg(null);
    try {
      const res = await fetchWithAuth<{ message: string; promotedCount: number }>('/v1/school/students/promote', {
        method: 'POST',
        body: JSON.stringify({
          studentIds: Array.from(selectedIds),
          sourceClassId,
          sourceClass: pendingPromotion.sourceLabel,
          targetClass: pendingPromotion.targetLabel,
          targetClassId: pendingPromotion.targetClassId,
          targetSectionId: pendingPromotion.targetSectionId,
          targetAcademicYearId: targetAcademicYearId || undefined,
        }),
      });

      setActionMsg({
        type: 'success',
        text: `Success: ${res.message}`,
      });
      setPendingPromotion(null);

      // Reload source class students
      loadClassStudents(sourceClassId, sourceSectionId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to promote students. Please try again.';
      setActionMsg({ type: 'error', text: msg });
      setPendingPromotion(null);
    } finally {
      setPromoting(false);
    }
  };

  const currentSourceClass = classList.find((c) => c.id === sourceClassId);
  const currentTargetClass = classList.find((c) => c.id === targetClassId);

  const columns: Column<StudentPerformance>[] = [
    {
      header: 'Select',
      cell: (row) => (
        <input
          type="checkbox"
          checked={selectedIds.has(row.id)}
          onChange={() => toggleSelectStudent(row.id)}
          className="w-4 h-4 rounded-none bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-0 cursor-pointer"
        />
      ),
      className: 'w-16 text-center',
    },
    {
      header: 'Admission No',
      accessorKey: 'admissionNo',
      className: 'font-bold text-cyan-700 dark:text-cyan-400 font-mono w-36',
    },
    {
      header: 'Student Full Name',
      accessorKey: 'fullName',
      className: 'font-bold text-slate-900 dark:text-white',
    },
    {
      header: 'Current Class & Section',
      accessorKey: 'classSection',
      className: 'w-36 font-mono',
    },
    {
      header: 'Academic Exam Score',
      cell: (row) =>
        row.hasMarks ? (
          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
            {row.avgMarks}% Avg
          </span>
        ) : (
          <span className="text-[11px] text-slate-500 font-mono">No Exam Data</span>
        ),
      className: 'w-36',
    },
    {
      header: 'Academic Standing',
      cell: (row) => {
        if (!row.hasMarks) return <SquareBadge status="REVIEW — NO MARKS" variant="info" />;
        return row.isPassed ? (
          <SquareBadge status="PASSED" variant="active" />
        ) : (
          <SquareBadge status="DETENTION / FAILED" variant="danger" />
        );
      },
      className: 'w-44',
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
                Bulk Student Academic Promotion Engine
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                End-of-Year Academic Progression // Bulk Promote Passed Students to Next Grade with Relational Integrity
              </p>
            </div>
            <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/students')}>
              Back to Student Directory
            </SquareButton>
          </div>

          {actionMsg && (
            <div
              role={actionMsg.type === 'error' ? 'alert' : 'status'}
              className={`p-3 text-xs border ${
                actionMsg.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-600 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/80 border-red-600 text-red-800 dark:text-red-200'
              }`}
            >
              [{actionMsg.type.toUpperCase()}]: {actionMsg.text}
            </div>
          )}

          {/* Configuration Card */}
          <SquareCard title="1. Select Progression Source & Target Parameters">
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {/* Source Class */}
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300 mb-1">
                    Source Class
                  </label>
                  <select
                    value={sourceClassId}
                    onChange={handleSourceClassChange}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                  >
                    <option value="">-- Select Source Class --</option>
                    {classList.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Source Section */}
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300 mb-1">
                    Source Section (Optional)
                  </label>
                  <select
                    value={sourceSectionId}
                    onChange={handleSourceSectionChange}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                  >
                    <option value="">All Sections</option>
                    {currentSourceClass?.sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        Section {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Progression Mode */}
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300 mb-1">
                    Progression Destination
                  </label>
                  <select
                    value={targetType}
                    onChange={(e) => setTargetType(e.target.value as 'CLASS' | 'GRADUATION')}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                  >
                    <option value="CLASS">Advance to Next Class</option>
                    <option value="GRADUATION">Graduation / Alumni Archive</option>
                  </select>
                </div>

                {/* Target Academic Year */}
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300 mb-1">
                    Target Academic Session
                  </label>
                  <select
                    value={targetAcademicYearId}
                    onChange={(e) => setTargetAcademicYearId(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                  >
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name} {y.isActive ? '(Active)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {targetType === 'CLASS' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-200 dark:border-slate-800 pt-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300 mb-1">
                      Destination Class
                    </label>
                    <select
                      value={targetClassId}
                      onChange={handleTargetClassChange}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                    >
                      <option value="">-- Select Destination Class --</option>
                      {classList.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300 mb-1">
                      Destination Section
                    </label>
                    <select
                      value={targetSectionId}
                      onChange={(e) => setTargetSectionId(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                    >
                      {currentTargetClass?.sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          Section {s.name}
                        </option>
                      )) || <option value="">Default Section A</option>}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                <SquareButton
                  variant="primary"
                  size="md"
                  onClick={handleExecutePromotion}
                  disabled={promoting || selectedIds.size === 0}
                >
                  {promoting
                    ? '[ PROMOTING... ]'
                    : `EXECUTE BULK PROMOTION (${selectedIds.size} SELECTED)`}
                </SquareButton>
              </div>
            </div>
          </SquareCard>

          {/* Roster Controls */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pt-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                {currentSourceClass ? currentSourceClass.name : 'Selected Class'} Students ({students.length} Total, {selectedIds.size} Selected)
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <SquareButton variant="outline" size="sm" onClick={handleSelectOnlyPassed}>
                ✓ Select Passed Students (≥33%)
              </SquareButton>
              <SquareButton variant="outline" size="sm" onClick={handleSelectAll}>
                Select All
              </SquareButton>
              <SquareButton variant="outline" size="sm" onClick={handleDeselectAll}>
                Deselect All
              </SquareButton>
            </div>
          </div>

          {/* Table */}
          <SquareTable
            columns={columns}
            data={students}
            keyExtractor={(item) => item.id}
            isLoading={loading}
            emptyMessage={
              classList.length === 0
                ? 'No classes found in school. Register or import students first.'
                : `No active students found in ${currentSourceClass?.name || 'this class'}.`
            }
          />
        </div>
        <ConfirmDialog
          open={pendingPromotion !== null}
          variant="warning"
          loading={promoting}
          title="Confirm Bulk Student Promotion?"
          description={
            pendingPromotion
              ? `Promote ${pendingPromotion.count} selected student(s) from "${pendingPromotion.sourceLabel}" to "${pendingPromotion.targetLabel}"?`
              : ''
          }
          consequence="This updates enrollment records for all selected students in a single batch."
          confirmLabel={`Promote ${pendingPromotion?.count ?? 0} Student(s)`}
          onCancel={() => {
            if (!promoting) setPendingPromotion(null);
          }}
          onConfirm={executeConfirmedPromotion}
        />
      </SquareLayout>
    );
  }
