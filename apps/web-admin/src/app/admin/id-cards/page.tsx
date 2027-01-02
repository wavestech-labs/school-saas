'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareButton, SquareInput } from '@/components/ui/SquarePrimitives';
import { IdCardPersonInfo, IdCardSchoolInfo, IdCardTemplate } from '@/components/ui/IdCardTemplate';

interface IdCardsResponse {
  school: IdCardSchoolInfo;
  academicYear: string;
  students: IdCardPersonInfo[];
  staff: IdCardPersonInfo[];
  parents: IdCardPersonInfo[];
}

export default function AdminIdCardsPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [data, setData] = useState<IdCardsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'STUDENT' | 'STAFF' | 'PARENT'>('STUDENT');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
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

        const res = await fetchWithAuth<IdCardsResponse>('/v1/school/id-cards');
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load ID card records.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [router]);

  const rawList =
    activeTab === 'STUDENT'
      ? data?.students || []
      : activeTab === 'STAFF'
      ? data?.staff || []
      : data?.parents || [];

  const filteredList = rawList.filter((item) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.fullName.toLowerCase().includes(q) ||
      item.code.toLowerCase().includes(q) ||
      (item.classSection || '').toLowerCase().includes(q)
    );
  });

  return (
    <>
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
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3 no-print">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Role-Templated Digital & Printable ID Cards
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Generate official ID cards with real School Logo & Role Templates for Students, Faculty, and Guardians
              </p>
            </div>
            <SquareButton variant="primary" size="sm" onClick={() => window.print()}>
              Print Visible Cards ({filteredList.length})
            </SquareButton>
          </div>

          {error && (
            <div role="alert" className="no-print rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'STUDENT', label: `Students (${data?.students.length || 0})` },
                  { id: 'STAFF', label: `Faculty & Staff (${data?.staff.length || 0})` },
                  { id: 'PARENT', label: `Parents / Guardians (${data?.parents.length || 0})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                    activeTab === tab.id
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="w-full sm:w-64">
              <SquareInput
                placeholder="Search name, ID, or class..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">Generating ID cards...</div>
          ) : filteredList.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              No records found for this role category.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 print-id-grid justify-items-center">
              {filteredList.map((person, idx) => (
                <IdCardTemplate
                  key={`${person.code}-${idx}`}
                  school={data?.school || { name: session?.schoolName || 'School ERP' }}
                  academicYear={data?.academicYear || 'Not set'}
                  person={person}
                />
              ))}
            </div>
          )}
        </div>
      </SquareLayout>

      <style jsx global>{`
        @media print {
          body {
            background: white !important;
          }
          .no-print {
            display: none !important;
          }
          .print-id-grid {
            display: flex !important;
            flex-wrap: wrap !important;
            gap: 16px !important;
          }
        }
      `}</style>
    </>
  );
}
