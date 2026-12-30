'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId, getAuthToken } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareInput, SquareSelect, SquareBadge } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';
import { StudentProfileModal } from '@/components/students/StudentProfileModal';

interface StudentItem {
  id: string;
  admissionNo: string;
  fullName: string;
  classSection: string;
  status: string;
  createdAt: string;
}

interface ClassItem {
  id: string;
  name: string;
  numericOrder: number;
  sections: Array<{ id: string; name: string }>;
}

export default function StudentsDirectoryPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [classList, setClassList] = useState<ClassItem[]>([]);
  const [selectedClass, setSelectedClass] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

  // Single Student Admission Form State
  const [showAdmissionForm, setShowAdmissionForm] = useState(false);
  const [admNo, setAdmNo] = useState('');
  const [fullName, setFullName] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [classSection, setClassSection] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('FATHER');
  const [submittingAdmission, setSubmittingAdmission] = useState(false);
  const [admissionError, setAdmissionError] = useState<string | null>(null);

  // Transfer Certificate Modal State
  const [tcStudent, setTcStudent] = useState<StudentItem | null>(null);
  const [tcLeavingReason, setTcLeavingReason] = useState('Parent relocation');
  const [tcConductRemarks, setTcConductRemarks] = useState('GOOD');
  const [tcLastClassPassed, setTcLastClassPassed] = useState('');
  const [issuingTc, setIssuingTc] = useState(false);
  const [tcError, setTcError] = useState<string | null>(null);

  // Quick-Create Class Modal State
  const [showClassModal, setShowClassModal] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassSection, setNewClassSection] = useState('A');
  const [creatingClass, setCreatingClass] = useState(false);
  const [classModalError, setClassModalError] = useState<string | null>(null);

  // Quick-Create Section Modal State
  const [showSectionModal, setShowSectionModal] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [creatingSection, setCreatingSection] = useState(false);
  const [sectionModalError, setSectionModalError] = useState<string | null>(null);

  const fetchNextAdmNo = async () => {
    try {
      if (!getAuthToken()) {
        router.push('/login');
        return;
      }
      const res = await fetchWithAuth<{ nextAdmissionNo: string }>('/v1/school/students/next-admission-no');
      if (res.nextAdmissionNo) {
        setAdmNo(res.nextAdmissionNo);
      }
    } catch (err) {
      console.error('Failed to auto-fetch next admission no', err);
    }
  };

  const loadClasses = async () => {
    try {
      const classRes = await fetchWithAuth<{
        classes: string[];
        classList?: ClassItem[];
      }>('/v1/school/classes');

      setClasses(classRes.classes || []);
      const items = classRes.classList || [];
      setClassList(items);

      if (items.length > 0 && !selectedClassId) {
        setSelectedClassId(items[0].id);
        if (items[0].sections.length > 0) {
          setSelectedSectionId(items[0].sections[0].id);
        }
      }
      return items;
    } catch (err) {
      console.error('Failed to load classes', err);
      setListError(err instanceof Error ? err.message : 'Class setup could not be loaded.');
      return [];
    }
  };

  const handleQuickCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    setCreatingClass(true);
    setClassModalError(null);
    try {
      const res = await fetchWithAuth<{
        schoolClass: ClassItem;
        message: string;
      }>('/v1/school/classes', {
        method: 'POST',
        body: JSON.stringify({
          name: newClassName.trim(),
          defaultSections: [newClassSection.trim().toUpperCase() || 'A'],
        }),
      });

      await loadClasses();
      setSelectedClassId(res.schoolClass.id);
      if (res.schoolClass.sections.length > 0) {
        setSelectedSectionId(res.schoolClass.sections[0].id);
      }
      setShowClassModal(false);
      setNewClassName('');
      setNewClassSection('A');
      setActionMsg(`Class "${res.schoolClass.name}" created and selected.`);
    } catch (err: unknown) {
      setClassModalError(err instanceof Error ? err.message : 'Class creation failed');
    } finally {
      setCreatingClass(false);
    }
  };

  const handleQuickCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSectionName.trim() || !selectedClassId) return;
    setCreatingSection(true);
    setSectionModalError(null);
    try {
      const res = await fetchWithAuth<{
        section: { id: string; name: string };
        message: string;
      }>(`/v1/school/classes/${selectedClassId}/sections`, {
        method: 'POST',
        body: JSON.stringify({
          name: newSectionName.trim().toUpperCase(),
        }),
      });

      await loadClasses();
      setSelectedSectionId(res.section.id);
      setShowSectionModal(false);
      setNewSectionName('');
      setActionMsg(`Section "${res.section.name}" added and selected.`);
    } catch (err: unknown) {
      setSectionModalError(err instanceof Error ? err.message : 'Section creation failed');
    } finally {
      setCreatingSection(false);
    }
  };

  const handleAdmissionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;

    if (!selectedClassId && !classSection.trim()) {
      setAdmissionError('Please select or create a valid Class before submitting admission.');
      return;
    }

    setSubmittingAdmission(true);
    setAdmissionError(null);
    try {
      let allocatedAdmNo = admNo;
      if (!allocatedAdmNo) {
        const nextRes = await fetchWithAuth<{ nextAdmissionNo: string }>('/v1/school/students/next-admission-no');
        allocatedAdmNo = nextRes.nextAdmissionNo;
        setAdmNo(allocatedAdmNo);
      }

      const activeClassObj = classList.find((c) => c.id === selectedClassId);
      const activeSectionObj = activeClassObj?.sections.find((s) => s.id === selectedSectionId);
      const computedClassSection =
        activeClassObj && activeSectionObj
          ? `${activeClassObj.name} - ${activeSectionObj.name}`
          : activeClassObj?.name || classSection.trim();

      await fetchWithAuth('/v1/school/students', {
        method: 'POST',
        body: JSON.stringify({
          admissionNo: allocatedAdmNo,
          fullName: fullName.trim(),
          classId: selectedClassId || undefined,
          sectionId: selectedSectionId || undefined,
          classSection: computedClassSection,
          guardianEmail: guardianEmail.trim() || undefined,
          guardianRelation,
        }),
      });

      setActionMsg(`Student ${fullName} (${allocatedAdmNo}) successfully registered into ${computedClassSection}.`);
      setAdmNo('');
      setFullName('');
      setClassSection('');
      setGuardianEmail('');
      setShowAdmissionForm(false);

      await loadClasses();
      loadStudents(selectedClass, search);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Admission registration failed';
      setAdmissionError(msg);
    } finally {
      setSubmittingAdmission(false);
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

        // Fetch classes & sections
        await loadClasses();

        await loadStudents('ALL', '');
      } catch (err: unknown) {
        console.error(err);
        router.push('/login');
        return;
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router]);

  const loadStudents = async (cls: string, query: string) => {
    setLoading(true);
    setListError(null);
    try {
      const q = new URLSearchParams();
      if (cls && cls !== 'ALL') q.set('classSection', cls);
      if (query && query.trim()) q.set('search', query.trim());

      const res = await fetchWithAuth<{ students: StudentItem[] }>(`/v1/school/students?${q.toString()}`);
      setStudents(res.students || []);
    } catch (err: unknown) {
      setStudents([]);
      setListError(err instanceof Error ? err.message : 'Student list could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadStudents(selectedClass, search);
  };

  const handleClassChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setSelectedClass(val);
    loadStudents(val, search);
  };

  const openTcModal = (student: StudentItem) => {
    setTcStudent(student);
    setTcLastClassPassed(student.classSection || '');
    setTcLeavingReason('Parent relocation');
    setTcConductRemarks('GOOD');
    setTcError(null);
  };

  const handleIssueTCSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tcStudent) return;
    if (!tcLeavingReason.trim() || !tcLastClassPassed.trim()) {
      setTcError('Leaving reason and last class passed are required.');
      return;
    }
    setIssuingTc(true);
    setTcError(null);

    try {
      const res = await fetchWithAuth<{ id: string; tcNumber: string }>(
        `/v1/academics/students/${tcStudent.id}/transfer-certificate`,
        {
          method: 'POST',
          body: JSON.stringify({
            leavingReason: tcLeavingReason.trim(),
            conductRemarks: tcConductRemarks.trim() || 'GOOD',
            lastClassPassed: tcLastClassPassed.trim(),
          }),
        }
      );
      setActionMsg(`Transfer Certificate issued for ${tcStudent.fullName}: ${res.tcNumber}`);
      setTcStudent(null);
      loadStudents(selectedClass, search);
    } catch (err: unknown) {
      setTcError(err instanceof Error ? err.message : 'Failed to issue TC');
    } finally {
      setIssuingTc(false);
    }
  };

  const columns: Column<StudentItem>[] = [
    {
      header: 'Admission No',
      accessorKey: 'admissionNo',
      className: 'w-32 font-bold text-blue-700 dark:text-blue-400',
    },
    {
      header: 'Student Name',
      accessorKey: 'fullName',
      className: 'w-64 font-bold text-slate-900 dark:text-white',
    },
    {
      header: 'Class-Section',
      accessorKey: 'classSection',
      className: 'w-32',
    },
    {
      header: 'Status',
      cell: (row) => (
        <SquareBadge
          status={row.status}
          variant={row.status === 'ACTIVE' ? 'active' : 'danger'}
        />
      ),
      className: 'w-28',
    },
    {
      header: 'Actions',
      cell: (row) => (
        <div className="flex gap-2 justify-end">
          <SquareButton
            variant="outline"
            size="sm"
            onClick={() => setProfileStudentId(row.id)}
          >
            Profile
          </SquareButton>
          {row.status === 'ACTIVE' && (
            <SquareButton
              variant="outline"
              size="sm"
              onClick={() => openTcModal(row)}
            >
              Issue TC
            </SquareButton>
          )}
        </div>
      ),
      className: 'w-44 text-right',
    },
  ];

  const currentClassObj = classList.find((c) => c.id === selectedClassId);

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
                Student Directory & Enrolment
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">Searchable Master Roster // {students.length} students found</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <SquareButton
                variant="outline"
                size="sm"
                onClick={() =>
                  downloadCsv(
                    'students-roster.csv',
                    ['Admission No', 'Full Name', 'Class-Section', 'Status'],
                    students.map((s) => [s.admissionNo, s.fullName, s.classSection, s.status])
                  )
                }
                disabled={students.length === 0}
              >
                Export CSV
              </SquareButton>
              <SquareButton
                variant={showAdmissionForm ? 'outline' : 'primary'}
                size="sm"
                onClick={async () => {
                  const nextState = !showAdmissionForm;
                  setShowAdmissionForm(nextState);
                  if (nextState && !admNo) {
                    await fetchNextAdmNo();
                  }
                }}
              >
                {showAdmissionForm ? '✕ Close Admission Form' : '+ Single Student Admission'}
              </SquareButton>
              <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/students/import')}>
                Bulk CSV Import
              </SquareButton>
              <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/students/promote')}>
                Class Promotion
              </SquareButton>
            </div>
          </div>

          {actionMsg && (
            <div className="bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-600 p-2.5 text-xs text-emerald-900 dark:text-emerald-200 flex justify-between">
              <span>{actionMsg}</span>
              <button onClick={() => setActionMsg(null)} className="text-slate-500 dark:text-slate-400 hover:text-white">✕</button>
            </div>
          )}

          {listError && (
            <div role="alert" className="border border-red-600 bg-red-50 p-3 text-xs text-red-900 dark:bg-red-950/80 dark:text-red-200">
              Student and class data failed to load: {listError}
            </div>
          )}

          {/* Single Student Admission Form */}
          {showAdmissionForm && (
            <SquareCard title="Direct Student Admission & Enrollment Form">
              <form onSubmit={handleAdmissionSubmit} className="space-y-4 pt-1">
                {admissionError && (
                  <div className="bg-red-50 dark:bg-red-950/80 border border-red-600 p-2.5 text-xs text-red-800 dark:text-red-200">
                    [ADMISSION ERROR]: {admissionError}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-slate-700 dark:text-slate-300 font-bold uppercase tracking-wider">
                        Admission No (System Unique ID)
                      </label>
                      <span className="text-[9px] bg-cyan-50 dark:bg-cyan-950 border border-cyan-800 text-cyan-800 dark:text-cyan-300 px-1.5 py-0.5 font-mono">
                        IMMUTABLE // VIEW ONLY
                      </span>
                    </div>
                    <div className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-mono text-cyan-700 dark:text-cyan-400 font-bold flex items-center justify-between select-all">
                      <span>{admNo || 'ALLOCATING SEQUENTIAL ID...'}</span>
                      <span className="text-[10px] text-slate-500">🔒 AUTO-GENERATED</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      System-assigned unique identifier. Automatically allocated and non-changeable by any user.
                    </p>
                  </div>

                  <div>
                    <div className="mb-1">
                      <label className="text-xs text-slate-700 dark:text-slate-300 font-bold uppercase tracking-wider">
                        Student Full Name
                      </label>
                    </div>
                    <SquareInput
                      placeholder="e.g. Aarav Sharma"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>

                  {classList.length === 0 ? (
                    <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-600/80 p-3 flex flex-col justify-between">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          [PREREQUISITE]: No Classes Available
                        </div>
                        <p className="text-[10px] text-amber-200/80 mt-0.5">
                          A student must be admitted into a designated school class.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowClassModal(true)}
                        className="mt-2 text-xs font-bold text-slate-900 dark:text-white bg-amber-600 hover:bg-amber-500 py-1.5 px-3 uppercase tracking-wider font-mono text-center"
                      >
                        + Quick Create Class
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs text-slate-700 dark:text-slate-300 font-bold uppercase tracking-wider">
                            Class
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowClassModal(true)}
                            className="text-[10px] text-cyan-700 dark:text-cyan-400 hover:text-cyan-800 dark:text-cyan-300 underline font-mono"
                          >
                            [+ Add Class]
                          </button>
                        </div>
                        <select
                          value={selectedClassId}
                          onChange={(e) => {
                            const cid = e.target.value;
                            setSelectedClassId(cid);
                            const nextCls = classList.find((c) => c.id === cid);
                            setSelectedSectionId(nextCls?.sections[0]?.id || '');
                          }}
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

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs text-slate-700 dark:text-slate-300 font-bold uppercase tracking-wider">
                            Section
                          </label>
                          {selectedClassId && (
                            <button
                              type="button"
                              onClick={() => setShowSectionModal(true)}
                              className="text-[10px] text-cyan-700 dark:text-cyan-400 hover:text-cyan-800 dark:text-cyan-300 underline font-mono"
                            >
                              [+ Add Sec]
                            </button>
                          )}
                        </div>
                        {currentClassObj && currentClassObj.sections.length > 0 ? (
                          <select
                            value={selectedSectionId}
                            onChange={(e) => setSelectedSectionId(e.target.value)}
                            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-mono"
                            required
                          >
                            {currentClassObj.sections.map((s) => (
                              <option key={s.id} value={s.id}>
                                Section {s.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowSectionModal(true)}
                            className="w-full bg-white dark:bg-slate-900 border border-dashed border-amber-600/80 p-2 text-[10px] text-amber-800 dark:text-amber-300 hover:bg-slate-800 text-left font-mono"
                          >
                            + Add Section to {currentClassObj?.name || 'Class'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-200 dark:border-slate-800 pt-3">
                  <SquareInput
                    label="Guardian Official Email (Optional - Parent Portal Access)"
                    type="email"
                    placeholder="guardian@example.com"
                    value={guardianEmail}
                    onChange={(e) => setGuardianEmail(e.target.value)}
                  />

                  <SquareSelect
                    label="Guardian Relation"
                    value={guardianRelation}
                    onChange={(e) => setGuardianRelation(e.target.value)}
                    options={[
                      { label: 'FATHER', value: 'FATHER' },
                      { label: 'MOTHER', value: 'MOTHER' },
                      { label: 'LEGAL GUARDIAN', value: 'GUARDIAN' },
                    ]}
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <SquareButton
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowAdmissionForm(false)}
                  >
                    Cancel
                  </SquareButton>
                  <SquareButton
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={submittingAdmission}
                  >
                    {submittingAdmission ? '[ PROCESSING ADMISSION... ]' : 'COMPLETE STUDENT ADMISSION'}
                  </SquareButton>
                </div>
              </form>
            </SquareCard>
          )}

          {/* Search & Filter Toolbar */}
          <SquareCard>
            <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3 items-end">
              <div className="flex-1">
                <SquareInput
                  label="Search Student (Name or Admission No)"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="e.g. A001 or Student Name..."
                />
              </div>

              <div className="w-48">
                <SquareSelect
                  label="Class-Section Filter"
                  value={selectedClass}
                  onChange={handleClassChange}
                  options={[
                    { label: 'ALL CLASSES', value: 'ALL' },
                    ...classes.map((c) => ({ label: `Class ${c}`, value: c })),
                  ]}
                />
              </div>

              <SquareButton type="submit" variant="primary" size="md">
                Search
              </SquareButton>
            </form>
          </SquareCard>

          {/* Tabular Grid */}
          <SquareTable
            columns={columns}
            data={students}
            keyExtractor={(item) => item.id}
            isLoading={loading}
            emptyMessage="No students match the selected class or search filter."
          />

          {/* Quick-Create Class Modal */}
          {showClassModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 font-mono">
              <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                    + QUICK CREATE SCHOOL CLASS
                  </span>
                  <button
                    onClick={() => setShowClassModal(false)}
                    className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-white"
                  >
                    ✕
                  </button>
                </div>

                {classModalError && (
                  <div className="bg-red-50 dark:bg-red-950/80 border border-red-600 p-2 text-xs text-red-800 dark:text-red-200">
                    {classModalError}
                  </div>
                )}

                <form onSubmit={handleQuickCreateClass} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Class Name (e.g. Class 10, Grade 1)
                    </label>
                    <SquareInput
                      placeholder="e.g. Class 10"
                      value={newClassName}
                      onChange={(e) => setNewClassName(e.target.value)}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Initial Section Letter / Name
                    </label>
                    <SquareInput
                      placeholder="e.g. A"
                      value={newClassSection}
                      onChange={(e) => setNewClassSection(e.target.value)}
                      required
                    />
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      Automatically creates Section {newClassSection || 'A'} for this class.
                    </p>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <SquareButton
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowClassModal(false)}
                    >
                      Cancel
                    </SquareButton>
                    <SquareButton
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={creatingClass}
                    >
                      {creatingClass ? 'Saving Class...' : '+ Save Class & Select'}
                    </SquareButton>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Quick-Create Section Modal */}
          {showSectionModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 font-mono">
              <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                    + ADD SECTION TO {currentClassObj?.name || 'CLASS'}
                  </span>
                  <button
                    onClick={() => setShowSectionModal(false)}
                    className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-white"
                  >
                    ✕
                  </button>
                </div>

                {sectionModalError && (
                  <div className="bg-red-50 dark:bg-red-950/80 border border-red-600 p-2 text-xs text-red-800 dark:text-red-200">
                    {sectionModalError}
                  </div>
                )}

                <form onSubmit={handleQuickCreateSection} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Section Identifier (e.g. B, C, Rose)
                    </label>
                    <SquareInput
                      placeholder="e.g. B"
                      value={newSectionName}
                      onChange={(e) => setNewSectionName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <SquareButton
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowSectionModal(false)}
                    >
                      Cancel
                    </SquareButton>
                    <SquareButton
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={creatingSection}
                    >
                      {creatingSection ? 'Adding Section...' : '+ Add Section & Select'}
                    </SquareButton>
                  </div>
                </form>
              </div>
            </div>
          )}
          {tcStudent && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 w-full max-w-md shadow-2xl rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    Issue Transfer Certificate ({tcStudent.admissionNo})
                  </span>
                  <button
                    type="button"
                    onClick={() => setTcStudent(null)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white font-bold text-sm"
                  >
                    ✕
                  </button>
                </div>

                {tcError && (
                  <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 p-2.5 text-xs text-rose-700 dark:text-rose-200 rounded-lg">
                    {tcError}
                  </div>
                )}

                <form onSubmit={handleIssueTCSubmit} className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Issuing TC will mark <strong>{tcStudent.fullName}</strong> as <strong>TRANSFERRED</strong>.
                  </p>
                  <SquareInput
                    label="Last Class Passed / Studied"
                    required
                    value={tcLastClassPassed}
                    onChange={(e) => setTcLastClassPassed(e.target.value)}
                    placeholder="e.g. Grade 10 - A"
                  />
                  <SquareInput
                    label="Leaving Reason"
                    required
                    value={tcLeavingReason}
                    onChange={(e) => setTcLeavingReason(e.target.value)}
                    placeholder="e.g. Parent relocation"
                  />
                  <SquareInput
                    label="Conduct Remarks"
                    required
                    value={tcConductRemarks}
                    onChange={(e) => setTcConductRemarks(e.target.value)}
                    placeholder="e.g. GOOD"
                  />
                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <SquareButton type="button" variant="outline" size="sm" onClick={() => setTcStudent(null)}>
                      Cancel
                    </SquareButton>
                    <SquareButton type="submit" variant="primary" size="sm" disabled={issuingTc}>
                      {issuingTc ? 'Issuing TC...' : 'Confirm & Issue TC'}
                    </SquareButton>
                  </div>
                </form>
              </div>
            </div>
          )}

          {profileStudentId && (
            <StudentProfileModal
              studentId={profileStudentId}
              onClose={() => setProfileStudentId(null)}
              onUpdated={() => loadStudents(selectedClass, search)}
            />
          )}
        </div>
      </SquareLayout>
    );
  }
