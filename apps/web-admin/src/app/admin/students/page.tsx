'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareHeader, UserSession } from '@/components/ui/SquareHeader';
import { SquareSidebar } from '@/components/ui/SquareSidebar';
import { SquareCard, SquareButton, SquareInput, SquareSelect, SquareBadge } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';

interface StudentItem {
  id: string;
  admissionNo: string;
  fullName: string;
  classSection: string;
  status: string;
  createdAt: string;
}

export default function StudentsDirectoryPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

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

        // Fetch distinct classes
        const classRes = await fetchWithAuth<{ classes: string[] }>('/v1/school/classes');
        setClasses(classRes.classes || []);

        await loadStudents('ALL', '');
      } catch (err: unknown) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router]);

  const loadStudents = async (cls: string, query: string) => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (cls && cls !== 'ALL') q.set('classSection', cls);
      if (query && query.trim()) q.set('search', query.trim());

      const res = await fetchWithAuth<{ students: StudentItem[] }>(`/v1/school/students?${q.toString()}`);
      setStudents(res.students || []);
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

  const handleIssueTC = async (studentId: string, admissionNo: string) => {
    if (!confirm(`Are you sure you want to issue a Transfer Certificate for student ${admissionNo}? This will mark the student as TRANSFERRED.`)) {
      return;
    }

    try {
      const res = await fetchWithAuth<{ id: string; certificateNumber: string }>(
        `/v1/academics/students/${studentId}/transfer-certificate`,
        {
          method: 'POST',
          body: JSON.stringify({
            leavingDate: new Date().toISOString().split('T')[0],
            reasonForLeaving: 'Parent relocation',
            conduct: 'GOOD',
          }),
        }
      );
      setActionMsg(`Transfer Certificate issued: ${res.certificateNumber}`);
      loadStudents(selectedClass, search);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to issue TC';
      alert(`Error issuing TC: ${msg}`);
    }
  };

  const columns: Column<StudentItem>[] = [
    {
      header: 'Admission No',
      accessorKey: 'admissionNo',
      className: 'w-32 font-bold text-blue-400',
    },
    {
      header: 'Student Name',
      accessorKey: 'fullName',
      className: 'w-64 font-bold text-white',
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
        <div className="flex gap-2">
          {row.status === 'ACTIVE' && (
            <SquareButton
              variant="outline"
              size="sm"
              onClick={() => handleIssueTC(row.id, row.admissionNo)}
            >
              Issue TC
            </SquareButton>
          )}
        </div>
      ),
      className: 'w-32 text-right',
    },
  ];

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
                Student Directory & Enrolment
              </h1>
              <p className="text-xs text-slate-400">Searchable Master Roster // {students.length} students found</p>
            </div>
            <div className="flex gap-2">
              <SquareButton variant="primary" size="sm" onClick={() => router.push('/admin/students/import')}>
                Bulk CSV Import
              </SquareButton>
            </div>
          </div>

          {actionMsg && (
            <div className="bg-emerald-950/80 border border-emerald-600 p-2.5 text-xs text-emerald-200 flex justify-between">
              <span>{actionMsg}</span>
              <button onClick={() => setActionMsg(null)} className="text-slate-400 hover:text-white">✕</button>
            </div>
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
        </main>
      </div>
    </div>
  );
}
