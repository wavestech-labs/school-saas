'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareBadge } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';

interface ParsedStaff {
  name: string;
  email: string;
  phone: string;
  role: string;
}

interface VerificationRow {
  rowNumber: number;
  name: string;
  email: string;
  phone?: string;
  role: string;
  isValid: boolean;
  errors: string[];
  status: 'VALID' | 'DUPLICATE_IN_DB' | 'DUPLICATE_IN_FILE' | 'MISSING_FIELD' | 'INVALID_ROLE';
}

interface VerificationSummary {
  total: number;
  validCount: number;
  errorCount: number;
}

interface ProvisionedStaff {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  initialPassword: string;
}

export default function BulkStaffImportPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [csvText, setCsvText] = useState('');
  const [previewList, setPreviewList] = useState<ParsedStaff[]>([]);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verificationResult, setVerificationResult] = useState<{
    summary: VerificationSummary;
    rows: VerificationRow[];
  } | null>(null);
  const [provisionedStaff, setProvisionedStaff] = useState<ProvisionedStaff[] | null>(null);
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
      } catch (err: unknown) {
        console.error(err);
        router.push('/login');
      }
    }
    init();
  }, [router]);

  // Clean Blank Excel Template (.xlsx) with Zero Dummy Records
  const handleDownloadExcelTemplate = () => {
    const wb = XLSX.utils.book_new();
    const wsData = [
      ['name', 'email', 'phone', 'role'], // Pure header row only
    ];
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    XLSX.utils.book_append_sheet(wb, ws, 'Staff_Roster');
    XLSX.writeFile(wb, 'staff_onboarding_template.xlsx');
  };

  // Clean Blank CSV Template (.csv) with Zero Dummy Records
  const handleDownloadCsvTemplate = () => {
    const csvContent = 'name,email,phone,role\n';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'staff_onboarding_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const parseRowsFromData = (rows: Array<Record<string, any>>) => {
    setVerificationResult(null);
    setProvisionedStaff(null);
    const parsed: ParsedStaff[] = [];

    rows.forEach((row) => {
      let name = '';
      let email = '';
      let phone = '';
      let role = '';

      for (const [key, val] of Object.entries(row)) {
        const k = key.toLowerCase().replace(/[^a-z]/g, '');
        const v = String(val ?? '').trim();
        if (k.includes('email') || k.includes('mail')) {
          if (!email) email = v;
        } else if (k.includes('name') || k.includes('faculty') || k.includes('staff')) {
          if (!name) name = v;
        } else if (k.includes('phone') || k.includes('mobile') || k.includes('contact')) {
          if (!phone) phone = v;
        } else if (k.includes('role') || k.includes('designation') || k.includes('type')) {
          if (!role) role = v.toUpperCase();
        }
      }

      if (name || email) {
        parsed.push({
          name,
          email,
          phone,
          role: role || 'TEACHER',
        });
      }
    });

    setPreviewList(parsed);
  };

  const parseCsvText = (raw: string) => {
    if (!raw.trim()) {
      setPreviewList([]);
      return;
    }
    try {
      const workbook = XLSX.read(raw, { type: 'string' });
      const firstSheet = workbook.SheetNames[0];
      if (firstSheet) {
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(workbook.Sheets[firstSheet], { defval: '' });
        parseRowsFromData(rows);
      }
    } catch {
      const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) {
        setPreviewList([]);
        return;
      }
      const rows: ParsedStaff[] = [];
      for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].split(',').map((p) => p.trim());
        if (parts.length >= 2) {
          rows.push({
            name: parts[0] || '',
            email: parts[1] || '',
            phone: parts[2] || '',
            role: parts[3] ? parts[3].toUpperCase() : 'TEACHER',
          });
        }
      }
      setPreviewList(rows);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls');

    if (isExcel) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const arrayBuffer = event.target?.result as ArrayBuffer;
        if (arrayBuffer) {
          const workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' });
          const firstSheet = workbook.SheetNames[0];
          if (firstSheet) {
            const rows = XLSX.utils.sheet_to_json<Record<string, any>>(workbook.Sheets[firstSheet], { defval: '' });
            parseRowsFromData(rows);
            const csvOutput = XLSX.utils.sheet_to_csv(workbook.Sheets[firstSheet]);
            setCsvText(csvOutput);
          }
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result as string;
        if (text) {
          setCsvText(text);
          parseCsvText(text);
        }
      };
      reader.readAsText(file);
    }
  };

  const handlePreVerify = async () => {
    if (previewList.length === 0) {
      setResultMsg({ type: 'error', text: 'Please upload or paste at least one staff row before verification.' });
      return;
    }

    setVerifying(true);
    setResultMsg(null);
    try {
      const res = await fetchWithAuth<{
        summary: VerificationSummary;
        rows: VerificationRow[];
      }>('/v1/school/staff/verify-import', {
        method: 'POST',
        body: JSON.stringify({ staff: previewList }),
      });

      setVerificationResult(res);

      if (res.summary.errorCount > 0) {
        setResultMsg({
          type: 'error',
          text: `Pre-Audit complete: ${res.summary.errorCount} duplicate(s) or validation error(s) detected. Review the audit table below before committing.`,
        });
      } else {
        setResultMsg({
          type: 'success',
          text: `Pre-Audit passed: All ${res.summary.validCount} staff records are clean and verified for atomic user provisioning.`,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Verification failed';
      setResultMsg({ type: 'error', text: msg });
    } finally {
      setVerifying(false);
    }
  };

  const handleCommitVerified = async () => {
    if (!verificationResult) return;

    const validStaff = verificationResult.rows
      .filter((r) => r.isValid)
      .map((r) => ({
        name: r.name,
        email: r.email,
        phone: r.phone,
        role: r.role,
      }));

    if (validStaff.length === 0) {
      setResultMsg({ type: 'error', text: 'Zero valid records to provision. Please resolve errors in upload.' });
      return;
    }

    setLoading(true);
    setResultMsg(null);
    try {
      const res = await fetchWithAuth<{ count: number; staff: ProvisionedStaff[]; message: string }>('/v1/school/staff/bulk', {
        method: 'POST',
        body: JSON.stringify({ staff: validStaff }),
      });

      setResultMsg({
        type: 'success',
        text: `Success: ${res.count} faculty and staff accounts provisioned with temporary access credentials.`,
      });
      setProvisionedStaff(res.staff);
      setVerificationResult(null);
      setPreviewList([]);
      setCsvText('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Provisioning failed';
      setResultMsg({ type: 'error', text: msg });
    } finally {
      setLoading(false);
    }
  };

  const verificationColumns: Column<VerificationRow>[] = [
    {
      header: 'Row #',
      accessorKey: 'rowNumber',
      className: 'w-16 font-mono text-slate-500 dark:text-slate-400',
    },
    {
      header: 'Staff Full Name',
      accessorKey: 'name',
      className: 'font-bold text-slate-900 dark:text-white',
    },
    {
      header: 'Official Email',
      accessorKey: 'email',
      className: 'font-bold text-cyan-700 dark:text-cyan-400 font-mono w-48',
    },
    {
      header: 'Role Assignment',
      accessorKey: 'role',
      cell: (row) => <SquareBadge status={row.role} variant="info" />,
      className: 'w-36',
    },
    {
      header: 'Pre-Audit Status',
      cell: (row) => {
        if (row.status === 'VALID') return <SquareBadge status="VERIFIED CLEAN" variant="active" />;
        if (row.status === 'DUPLICATE_IN_DB') return <SquareBadge status="DUPLICATE IN DB" variant="danger" />;
        if (row.status === 'DUPLICATE_IN_FILE') return <SquareBadge status="DUPLICATE IN FILE" variant="pending" />;
        if (row.status === 'INVALID_ROLE') return <SquareBadge status="INVALID ROLE" variant="danger" />;
        return <SquareBadge status="MISSING FIELD" variant="danger" />;
      },
      className: 'w-44',
    },
    {
      header: 'Audit Diagnostic / Reason',
      cell: (row) =>
        row.errors.length > 0 ? (
          <span className="text-[11px] text-red-800 dark:text-red-300 font-mono">{row.errors.join('; ')}</span>
        ) : (
          <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono">Passed database uniqueness constraint.</span>
        ),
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
                Bulk Faculty & Staff Onboarding Engine
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Official Excel (.xlsx) / CSV Template Roster // Pre-Import Uniqueness Barrier // Atomic User Provisioning
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <SquareButton variant="primary" size="sm" onClick={handleDownloadExcelTemplate}>
                ⬇ Blank Excel Template (.xlsx)
              </SquareButton>
              <SquareButton variant="outline" size="sm" onClick={handleDownloadCsvTemplate}>
                ⬇ Blank CSV Template (.csv)
              </SquareButton>
              <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/staff')}>
                Back to Staff Directory
              </SquareButton>
            </div>
          </div>

          {resultMsg && (
            <div
              className={`p-3 text-xs border ${
                resultMsg.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-600 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/80 border-red-600 text-red-800 dark:text-red-200'
              }`}
            >
              [{resultMsg.type.toUpperCase()}]: {resultMsg.text}
            </div>
          )}

          {/* Credentials Delivery Card on Successful Provisioning */}
          {provisionedStaff && provisionedStaff.length > 0 && (
            <div className="bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-600 p-4 space-y-3 font-mono">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-900/60 px-2 py-0.5 border border-emerald-700">
                  STAFF ACCOUNTS PROVISIONED ({provisionedStaff.length} TOTAL)
                </span>
                <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/staff')}>
                  View in Staff Directory →
                </SquareButton>
              </div>
              <p className="text-xs text-emerald-900 dark:text-emerald-200">
                Temporary login passwords generated. Distribute these credentials securely to onboarded personnel:
              </p>
              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 max-h-48 overflow-y-auto space-y-1.5 text-xs">
                {provisionedStaff.map((s) => (
                  <div key={s.id} className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800/60 py-1">
                    <div>
                      <span className="text-slate-900 dark:text-white font-bold">{s.name}</span>{' '}
                      <span className="text-slate-500 dark:text-slate-400">({s.email})</span>
                      <span className="ml-2 text-[10px] text-cyan-700 dark:text-cyan-400 font-mono">[{s.role}]</span>
                    </div>
                    <div className="text-emerald-700 dark:text-emerald-400 font-mono font-bold bg-white dark:bg-slate-900 px-2 py-0.5 border border-slate-200 dark:border-slate-800">
                      {s.initialPassword}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Verification Summary Banner */}
          {verificationResult && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">Total Rows Inspected</div>
                <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{verificationResult.summary.total}</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-[10px] text-emerald-700 dark:text-emerald-400 uppercase">Verified Clean (Ready)</div>
                <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">{verificationResult.summary.validCount}</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-[10px] text-rose-700 dark:text-rose-400 uppercase">Errors & Duplicates Blocked</div>
                <div className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1">{verificationResult.summary.errorCount}</div>
              </div>
            </div>
          )}

          {/* Input Panel */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SquareCard title="1. Upload Spreadsheet File or Paste Staff Roster">
              <div className="space-y-3 pt-2">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Upload Excel (.xlsx, .xls) or CSV File
                  </label>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,.txt"
                    onChange={handleFileUpload}
                    className="block w-full text-xs text-slate-500 dark:text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:border file:border-slate-300 dark:border-slate-700 file:text-xs file:font-mono file:bg-slate-800 file:text-white file:rounded-none cursor-pointer"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Accepts genuine Microsoft Excel workbooks (.xlsx) as well as CSV spreadsheets.
                  </p>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 uppercase">
                      Or Review / Edit Staff CSV Text Directly
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const sample = 'name,email,phone,role\nFaculty Full Name,faculty@school.edu,+919876543210,TEACHER\n';
                        setCsvText(sample);
                        parseCsvText(sample);
                      }}
                      className="text-[10px] text-cyan-700 dark:text-cyan-400 hover:text-cyan-800 dark:text-cyan-300 font-mono underline"
                    >
                      [ Insert Header Sample ]
                    </button>
                  </div>
                  <textarea
                    rows={7}
                    value={csvText}
                    placeholder="name,email,phone,role&#10;Faculty Name,faculty@school.edu,+919876543210,TEACHER"
                    onChange={(e) => {
                      setCsvText(e.target.value);
                      parseCsvText(e.target.value);
                    }}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 p-2.5 text-xs text-slate-900 dark:text-white font-mono focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap gap-2 justify-between items-center pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Parsed Rows: <strong className="text-slate-900 dark:text-white">{previewList.length}</strong>
                  </span>
                  <div className="flex gap-2">
                    <SquareButton
                      variant="outline"
                      size="md"
                      onClick={handlePreVerify}
                      disabled={verifying || previewList.length === 0}
                    >
                      {verifying ? '[ VERIFYING... ]' : '1. RUN PRE-VERIFICATION AUDIT'}
                    </SquareButton>

                    <SquareButton
                      variant="primary"
                      size="md"
                      onClick={handleCommitVerified}
                      disabled={loading || !verificationResult || verificationResult.summary.validCount === 0}
                    >
                      {loading
                        ? '[ PROVISIONING... ]'
                        : `2. PROVISION (${verificationResult?.summary.validCount || 0} CLEAN)`}
                    </SquareButton>
                  </div>
                </div>
              </div>
            </SquareCard>

            <SquareCard title="2. Parser Specification & Allowed Roles">
              <div className="space-y-2 text-xs pt-2">
                <div className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                  <div className="text-[11px] text-cyan-700 dark:text-cyan-400 font-bold mb-1">MANDATORY EXCEL / CSV HEADERS:</div>
                  <code>name, email, phone, role</code>
                </div>

                <ul className="list-disc list-inside space-y-1.5 text-slate-500 dark:text-slate-400 text-[11px]">
                  <li>
                    <strong>Clean Blank Template:</strong> Downloaded templates have headers only with zero pre-filled dummy staff to prevent accidental duplicate accounts.
                  </li>
                  <li>
                    <strong>True Excel Support:</strong> Upload native <code>.xlsx</code> or <code>.xls</code> spreadsheets directly. The engine parses cells with zero comma-splitting issues.
                  </li>
                  <li>
                    <strong>Allowed Staff Roles:</strong> <code>TEACHER</code>, <code>CLASS_TEACHER</code>, <code>ACCOUNTANT</code>, <code>ADMISSION_OFFICER</code>, <code>PRINCIPAL</code>, <code>SCHOOL_ADMIN</code>.
                  </li>
                  <li>
                    <strong>Duplicate Detection:</strong> Checks for email conflicts within the uploaded file AND against the active school membership database.
                  </li>
                </ul>
              </div>
            </SquareCard>
          </div>

          {/* Verification Audit Table */}
          {verificationResult && (
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Detailed Pre-Audit Inspection Grid ({verificationResult.rows.length} Inspected Rows)
                </span>
                <span className="text-[11px] text-slate-500">
                  Green rows will be provisioned. Red / Amber rows will be safely excluded.
                </span>
              </div>
              <SquareTable
                columns={verificationColumns}
                data={verificationResult.rows}
                keyExtractor={(item) => `${item.rowNumber}-${item.email}`}
                emptyMessage="No verification records."
              />
            </div>
          )}
        </div>
      </SquareLayout>
    );
  }
