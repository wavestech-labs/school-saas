'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareHeader, UserSession } from '@/components/ui/SquareHeader';
import { SquareSidebar } from '@/components/ui/SquareSidebar';
import { SquareCard, SquareButton, SquareBadge } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';

interface ParsedStudent {
  admissionNo: string;
  fullName: string;
  classSection: string;
}

export default function StudentCsvImportPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [csvText, setCsvText] = useState(
    'admissionNo,fullName,classSection\n' +
      'A101,Rahul Sharma,10-A\n' +
      'A102,Pooja Patel,10-A\n' +
      'A103,Amit Verma,10-B\n' +
      'A104,Sneha Rao,10-B\n' +
      'A105,Vikram Singh,11-A'
  );
  const [previewList, setPreviewList] = useState<ParsedStudent[]>([]);
  const [loading, setLoading] = useState(false);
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

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'SCHOOL_ADMIN';
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        });

        parseCsv(csvText);
      } catch (err: unknown) {
        console.error(err);
      }
    }
    init();
  }, [router]);

  const parseCsv = (raw: string) => {
    const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      setPreviewList([]);
      return;
    }

    const rows: ParsedStudent[] = [];
    // Skip header line
    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(',').map((p) => p.trim());
      if (parts.length >= 3 && parts[0] && parts[1] && parts[2]) {
        rows.push({
          admissionNo: parts[0],
          fullName: parts[1],
          classSection: parts[2],
        });
      }
    }
    setPreviewList(rows);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (text) {
        setCsvText(text);
        parseCsv(text);
      }
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = async () => {
    if (previewList.length === 0) {
      setResultMsg({ type: 'error', text: 'No valid student records found to import.' });
      return;
    }

    setLoading(true);
    setResultMsg(null);
    try {
      const res = await fetchWithAuth<{ count: number; message: string }>('/v1/school/students/bulk', {
        method: 'POST',
        body: JSON.stringify({ students: previewList }),
      });

      setResultMsg({
        type: 'success',
        text: `Success: ${res.count} student records processed and saved into PostgreSQL tenant database.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Import failed';
      setResultMsg({ type: 'error', text: msg });
    } finally {
      setLoading(false);
    }
  };

  const columns: Column<ParsedStudent>[] = [
    {
      header: 'Admission No',
      accessorKey: 'admissionNo',
      className: 'font-bold text-blue-400 w-32',
    },
    {
      header: 'Student Name',
      accessorKey: 'fullName',
      className: 'font-bold text-white',
    },
    {
      header: 'Class-Section',
      accessorKey: 'classSection',
      className: 'w-32',
    },
    {
      header: 'Pre-Validation',
      cell: () => <SquareBadge status="VALIDATED" variant="active" />,
      className: 'w-32',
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
                Bulk CSV Student Onboarding
              </h1>
              <p className="text-xs text-slate-400">
                Upload or paste student roster CSV for fast multi-tenant provisioning
              </p>
            </div>
            <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/students')}>
              Back to Directory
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

          {/* CSV Input Panel */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SquareCard title="1. CSV Roster Source (Paste or Upload)">
              <div className="space-y-3 pt-2">
                <div>
                  <label className="block text-[11px] text-slate-400 uppercase mb-1">
                    Upload .CSV File
                  </label>
                  <input
                    type="file"
                    accept=".csv,.txt"
                    onChange={handleFileUpload}
                    className="block w-full text-xs text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:border file:border-slate-700 file:text-xs file:font-mono file:bg-slate-800 file:text-white file:rounded-none cursor-pointer"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 uppercase mb-1">
                    Or Edit CSV Raw Text Directly (Header: admissionNo,fullName,classSection)
                  </label>
                  <textarea
                    rows={7}
                    value={csvText}
                    onChange={(e) => {
                      setCsvText(e.target.value);
                      parseCsv(e.target.value);
                    }}
                    className="w-full bg-slate-950 border border-slate-700 p-2.5 text-xs text-white font-mono focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="flex justify-between items-center pt-2">
                  <span className="text-[11px] text-slate-400">
                    Detected valid rows: <strong className="text-white">{previewList.length}</strong>
                  </span>
                  <SquareButton
                    variant="primary"
                    size="md"
                    onClick={handleImportSubmit}
                    disabled={loading || previewList.length === 0}
                  >
                    {loading ? '[ IMPORTING... ]' : `EXECUTE IMPORT (${previewList.length} ROWS)`}
                  </SquareButton>
                </div>
              </div>
            </SquareCard>

            <SquareCard title="2. Parser Specification & Schema Rules">
              <div className="space-y-2 text-xs pt-2">
                <div className="p-2.5 bg-slate-950 border border-slate-800 text-slate-300">
                  <div className="text-[11px] text-blue-400 font-bold mb-1">REQUIRED CSV HEADERS:</div>
                  <code>admissionNo,fullName,classSection</code>
                </div>

                <ul className="list-disc list-inside space-y-1.5 text-slate-400 text-[11px]">
                  <li><strong>admissionNo:</strong> Unique identifier within tenant (e.g. A101, DPS-2026-01).</li>
                  <li><strong>fullName:</strong> Student complete official name.</li>
                  <li><strong>classSection:</strong> Target grade/section (e.g. 10-A, 10-B, 11-A).</li>
                  <li>Duplicate admission numbers will safely update existing records without errors.</li>
                  <li>All writes strictly execute inside <code>withTenantContext(schoolId)</code>.</li>
                </ul>
              </div>
            </SquareCard>
          </div>

          {/* Client-Side Validation Preview Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Pre-Execution Validation Preview ({previewList.length} Rows)
              </span>
            </div>
            <SquareTable
              columns={columns}
              data={previewList}
              keyExtractor={(item) => item.admissionNo}
              emptyMessage="No rows parsed yet. Upload a CSV file or paste rows above."
            />
          </div>
        </main>
      </div>
    </div>
  );
}
