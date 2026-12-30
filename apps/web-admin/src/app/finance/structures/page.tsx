'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareBadge, SquareInput, SquareSelect } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface FeeHeadItem {
  id: string;
  code: string;
  name: string;
  category: string;
  createdAt: string;
  _count?: {
    items: number;
  };
}

interface SchoolClassItem {
  id: string;
  name: string;
  numericOrder: number;
}

interface FeeStructureItem {
  id: string;
  academicYearId: string;
  classId: string;
  className: string;
  feeHeadId: string;
  feeHeadCode: string;
  feeHeadName: string;
  category: string;
  amountRupees: string;
  frequency: string;
  academicYearName: string;
}

export default function FeeStructuresPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [activeTab, setActiveTab] = useState<'SCHEDULES' | 'HEADS' | 'GENERATE'>('SCHEDULES');

  // Master fee heads
  const [feeHeads, setFeeHeads] = useState<FeeHeadItem[]>([]);
  const [classes, setClasses] = useState<SchoolClassItem[]>([]);
  const [structures, setStructures] = useState<FeeStructureItem[]>([]);
  const [academicYears, setAcademicYears] = useState<Array<{ id: string; name: string; isCurrent: boolean }>>([]);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState('');
  const [newYearName, setNewYearName] = useState('');
  const [creatingYear, setCreatingYear] = useState(false);
  const [loading, setLoading] = useState(true);

  // Create Head state
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('TUITION');
  const [submittingHead, setSubmittingHead] = useState(false);

  // Create Structure state
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedFeeHeadId, setSelectedFeeHeadId] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [frequency, setFrequency] = useState('MONTHLY');
  const [submittingStructure, setSubmittingStructure] = useState(false);

  // Generate Invoices state
  const [genClassId, setGenClassId] = useState('');
  const [genDueDate, setGenDueDate] = useState(() => {
    const nextMonth = new Date();
    nextMonth.setDate(nextMonth.getDate() + 30);
    return nextMonth.toISOString().split('T')[0];
  });
  const [generating, setGenerating] = useState(false);

  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'structure'; id: string; label: string }
    | { kind: 'head'; id: string; code: string }
    | null
  >(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [headsRes, classesRes, structRes, yearsRes] = await Promise.all([
        fetchWithAuth<{ feeHeads: FeeHeadItem[] }>('/v1/school/fee-heads'),
        fetchWithAuth<{ classes: string[]; classList: SchoolClassItem[] }>('/v1/school/classes'),
        fetchWithAuth<{ structures: FeeStructureItem[] }>('/v1/school/fee-structures'),
        fetchWithAuth<{ academicYears: Array<{ id: string; name: string; isCurrent: boolean }> }>('/v1/school/academic-years').catch(() => ({ academicYears: [] })),
      ]);

      const availableClasses = classesRes.classList || [];
      setFeeHeads(headsRes.feeHeads || []);
      setClasses(availableClasses);
      setStructures(structRes.structures || []);
      setAcademicYears(yearsRes.academicYears || []);
      const currentYear = yearsRes.academicYears?.find((year) => year.isCurrent) || yearsRes.academicYears?.[0];
      if (currentYear) setSelectedAcademicYearId((prev) => prev || currentYear.id);

      if (availableClasses.length > 0) {
        setSelectedClassId((prev) => prev || availableClasses[0].id);
        setGenClassId((prev) => prev || availableClasses[0].id);
      }
      if (headsRes.feeHeads && headsRes.feeHeads.length > 0) {
        setSelectedFeeHeadId((prev) => prev || headsRes.feeHeads[0].id);
      }
    } catch (err: unknown) {
      console.error('Failed to load fee configuration data:', err);
      setMsg({ type: 'error', text: err instanceof Error ? err.message : 'Fee configuration could not be loaded.' });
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

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'ACCOUNTANT';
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
      }
    }
    init();
  }, [router]);

  const handleCreateHead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSubmittingHead(true);
    setMsg(null);
    try {
      const autoCode = code.trim() || ('FH_' + name.trim().toUpperCase().replace(/[^A-Z0-9]/g, '_').slice(0, 12));
      await fetchWithAuth('/v1/school/fee-heads', {
        method: 'POST',
        body: JSON.stringify({
          code: autoCode,
          name: name.trim(),
          category,
        }),
      });

      setMsg({ type: 'success', text: `Fee Head "${autoCode}" created successfully.` });
      setCode('');
      setName('');
      loadData();
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to create fee head';
      setMsg({ type: 'error', text: errorMsg });
    } finally {
      setSubmittingHead(false);
    }
  };

  const handleSaveStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(amountRupees);
    if (!selectedAcademicYearId) {
      setMsg({ type: 'error', text: 'Create an academic year before mapping fee schedules.' });
      return;
    }
    if (!selectedClassId || !selectedFeeHeadId || !amountRupees || !Number.isFinite(amount) || amount <= 0) {
      setMsg({ type: 'error', text: 'Please fill all required fields with a valid amount.' });
      return;
    }

    setSubmittingStructure(true);
    setMsg(null);
    try {
      await fetchWithAuth('/v1/school/fee-structures', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          feeHeadId: selectedFeeHeadId,
          academicYearId: selectedAcademicYearId || undefined,
          amountRupees: amount,
          frequency,
        }),
      });

      setMsg({ type: 'success', text: 'Class Fee Schedule mapped and committed successfully.' });
      setAmountRupees('');
      loadData();
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to save fee structure';
      setMsg({ type: 'error', text: errorMsg });
    } finally {
      setSubmittingStructure(false);
    }
  };

  const handleDeleteStructure = (id: string, label: string) => {
    setConfirmAction({ kind: 'structure', id, label });
  };

  const handleGenerateInvoices = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAcademicYearId || !genClassId || !genDueDate) {
      setMsg({ type: 'error', text: 'Choose an academic year, class, and due date before generating invoices.' });
      return;
    }

    setGenerating(true);
    setMsg(null);
    try {
      const res = await fetchWithAuth<{
        success: boolean;
        generatedCount: number;
        skippedCount: number;
        message: string;
      }>('/v1/school/invoices/generate', {
        method: 'POST',
        body: JSON.stringify({
          classId: genClassId,
          dueDate: genDueDate,
          academicYearId: selectedAcademicYearId || undefined,
        }),
      });

      setMsg({
        type: 'success',
        text: `✓ ${res.message}`,
      });
    } catch (err: unknown) {
      setMsg({ type: 'error', text: err instanceof Error ? err.message : 'Failed to generate invoices' });
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteHead = (id: string, headCode: string) => {
    setConfirmAction({ kind: 'head', id, code: headCode });
  };

  const executeConfirmedDelete = async () => {
    if (!confirmAction) return;
    setConfirmingDelete(true);
    setMsg(null);
    try {
      if (confirmAction.kind === 'structure') {
        await fetchWithAuth(`/v1/school/fee-structures/${confirmAction.id}`, { method: 'DELETE' });
        setMsg({ type: 'success', text: `Fee schedule for ${confirmAction.label} removed.` });
      } else {
        await fetchWithAuth(`/v1/school/fee-heads/${confirmAction.id}`, { method: 'DELETE' });
        setMsg({ type: 'success', text: `Fee head "${confirmAction.code}" deleted.` });
      }
      setConfirmAction(null);
      loadData();
    } catch (err: unknown) {
      setMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete the selected fee record.',
      });
    } finally {
      setConfirmingDelete(false);
    }
  };

  const headColumns: Column<FeeHeadItem>[] = [
    {
      header: 'Head Code',
      accessorKey: 'code',
      className: 'font-bold text-slate-900 dark:text-white font-mono',
    },
    {
      header: 'Full Description / Name',
      accessorKey: 'name',
      className: 'text-slate-800 dark:text-slate-200',
    },
    {
      header: 'Accounting Category',
      cell: (row) => <SquareBadge status={row.category} variant="info" />,
      className: 'w-40',
    },
    {
      header: 'Usage Count',
      cell: (row) => (
        <span className="text-slate-500 dark:text-slate-400 font-mono text-xs">
          {row._count?.items || 0} invoice items
        </span>
      ),
      className: 'w-36',
    },
    {
      header: 'Action',
      cell: (row) =>
        (row._count?.items || 0) === 0 && session?.role !== 'ACCOUNTANT' ? (
          <SquareButton
            variant="danger"
            size="sm"
            onClick={() => handleDeleteHead(row.id, row.code)}
          >
            Delete
          </SquareButton>
        ) : (
          <span className="text-[10px] text-slate-500 font-mono">
            {(row._count?.items || 0) > 0 ? 'LOCKED (IN USE)' : 'ADMIN ONLY'}
          </span>
        ),
      className: 'w-28 text-right',
    },
  ];

  const structureColumns: Column<FeeStructureItem>[] = [
    {
      header: 'Class / Grade',
      accessorKey: 'className',
      className: 'font-bold text-slate-900 dark:text-white font-mono',
    },
    {
      header: 'Fee Component',
      cell: (row) => (
        <div>
          <span className="font-bold text-amber-800 dark:text-amber-300">{row.feeHeadCode}</span>
          <span className="text-slate-500 dark:text-slate-400 text-xs ml-2">({row.feeHeadName})</span>
        </div>
      ),
    },
    {
      header: 'Cycle',
      cell: (row) => <SquareBadge status={row.frequency} variant="neutral" />,
      className: 'w-32',
    },
    {
      header: 'Standard Amount',
      cell: (row) => <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold">₹{row.amountRupees}</span>,
      className: 'w-36 text-right',
    },
    {
      header: 'Action',
      cell: (row) =>
        session?.role !== 'ACCOUNTANT' ? (
          <SquareButton
            variant="danger"
            size="sm"
            onClick={() => handleDeleteStructure(row.id, `${row.className} - ${row.feeHeadCode}`)}
          >
            Remove
          </SquareButton>
        ) : (
          <span className="text-[10px] text-slate-500 font-mono">ADMIN ONLY</span>
        ),
      className: 'w-24 text-right',
    },
  ];

  const visibleStructures = selectedAcademicYearId
    ? structures.filter((structure) => structure.academicYearId === selectedAcademicYearId)
    : structures;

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
              Fee Schedules & Invoicing Engine
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Class-Specific Fee Schedules // CBSE/ICSE Fee Components // Integer-Paise Invoicing
            </p>
          </div>
          <div className="flex items-center gap-2">
            <SquareButton variant="outline" size="sm" onClick={() => router.push('/finance/cashier')}>
              Cashier Counter →
            </SquareButton>
          </div>
        </div>

        {/* Active Academic Year Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Active Academic Year:
            </span>
            {academicYears.length === 0 ? (
              <span className="text-amber-700 dark:text-amber-400 font-semibold">None configured — create one to unlock fee schedules</span>
            ) : (
              <select
                value={academicYears.find((y) => y.isCurrent)?.id || academicYears[0]?.id || ''}
                onChange={async (e) => {
                  const id = e.target.value;
                  if (!id) return;
                  try {
                    await fetchWithAuth(`/v1/school/academic-years/${id}/activate`, { method: 'PATCH', body: '{}' });
                    await loadData();
                    setMsg({ type: 'success', text: 'Active academic year updated.' });
                  } catch (err) {
                    setMsg({ type: 'error', text: err instanceof Error ? err.message : 'Failed to switch academic year' });
                  }
                }}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900 dark:text-white"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name} {y.isCurrent ? '(Active)' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newYearName.trim()) return;
              setCreatingYear(true);
              try {
                const created = await fetchWithAuth<{ academicYear: { id: string } }>('/v1/school/academic-years', {
                  method: 'POST',
                  body: JSON.stringify({ name: newYearName.trim(), isCurrent: true }),
                });
                setSelectedAcademicYearId(created.academicYear.id);
                setNewYearName('');
                await loadData();
                setMsg({ type: 'success', text: 'New academic year created and activated.' });
              } catch (err) {
                setMsg({ type: 'error', text: err instanceof Error ? err.message : 'Failed to create academic year' });
              } finally {
                setCreatingYear(false);
              }
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={newYearName}
              onChange={(e) => setNewYearName(e.target.value)}
              placeholder="e.g. 2027-2028"
              className="w-32 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-900 dark:text-white"
            />
            <SquareButton type="submit" variant="outline" size="sm" disabled={creatingYear || !newYearName.trim()}>
              {creatingYear ? 'Adding...' : '+ Add & Activate Year'}
            </SquareButton>
          </form>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 gap-2">
          <button
            onClick={() => setActiveTab('SCHEDULES')}
            className={`px-4 py-2 text-xs font-bold uppercase transition-colors border-b-2 ${activeTab === 'SCHEDULES'
                ? 'border-blue-500 text-blue-700 dark:text-white bg-blue-50/70 dark:bg-slate-900/40'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
          >
            Class Fee Schedules ({structures.length})
          </button>
          <button
            onClick={() => setActiveTab('GENERATE')}
            className={`px-4 py-2 text-xs font-bold uppercase transition-colors border-b-2 ${activeTab === 'GENERATE'
                ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400 bg-slate-900/40'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:text-slate-200'
              }`}
          >
            Batch Generate Invoices ⚡
          </button>
          <button
            onClick={() => setActiveTab('HEADS')}
            className={`px-4 py-2 text-xs font-bold uppercase transition-colors border-b-2 ${activeTab === 'HEADS'
                ? 'border-amber-500 text-amber-700 dark:text-amber-400 bg-slate-900/40'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:text-slate-200'
              }`}
          >
            Master Fee Components ({feeHeads.length})
          </button>
        </div>

        {msg && (
          <div
            role={msg.type === 'error' ? 'alert' : 'status'}
            className={`p-3 text-xs border flex justify-between items-center ${msg.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-600 text-emerald-900 dark:text-emerald-200'
                : 'bg-red-50 dark:bg-red-950/80 border-red-600 text-red-800 dark:text-red-200'
              }`}
          >
            <span>{msg.text}</span>
            <button onClick={() => setMsg(null)} className="text-slate-500 dark:text-slate-400 hover:text-white">✕</button>
          </div>
        )}

        {activeTab === 'SCHEDULES' && (
          <div className="space-y-4">
            {/* Form to Map Class Fee Structure */}
            <SquareCard title="Map Class Fee Component Schedule">
              <form onSubmit={handleSaveStructure} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3 items-end pt-2">
                <SquareSelect
                  label="Academic Year"
                  value={selectedAcademicYearId}
                  onChange={(e) => setSelectedAcademicYearId(e.target.value)}
                  options={academicYears.map((year) => ({ label: `${year.name}${year.isCurrent ? ' (Current)' : ''}`, value: year.id }))}
                />

                <SquareSelect
                  label="Target Class / Grade"
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  options={classes.map((c) => ({ label: c.name, value: c.id }))}
                />

                <SquareSelect
                  label="Fee Component"
                  value={selectedFeeHeadId}
                  onChange={(e) => setSelectedFeeHeadId(e.target.value)}
                  options={feeHeads.map((h) => ({
                    label: `${h.code} (${h.name})`,
                    value: h.id,
                  }))}
                />

                <SquareInput
                  label="Standard Amount (₹)"
                  placeholder="e.g. 3500.00"
                  type="number"
                  step="0.01"
                  min="1"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  required
                />

                <SquareSelect
                  label="Billing Cycle"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  options={[
                    { label: 'MONTHLY (Recurring)', value: 'MONTHLY' },
                    { label: 'QUARTERLY (Term-wise)', value: 'QUARTERLY' },
                    { label: 'ANNUALLY (Once per year)', value: 'ANNUALLY' },
                    { label: 'ONE_TIME (Admission / Security)', value: 'ONE_TIME' },
                  ]}
                />

                <SquareButton type="submit" variant="primary" size="md" disabled={submittingStructure}>
                  {submittingStructure ? 'COMMITTING...' : '+ COMMIT SCHEDULE'}
                </SquareButton>
              </form>
            </SquareCard>

            {/* Schedules Table */}
            <SquareTable
              columns={structureColumns}
              data={visibleStructures}
              keyExtractor={(item) => item.id}
              isLoading={loading}
              emptyMessage="No class fee schedules configured yet. Use the form above to map fee components to classes."
            />
          </div>
        )}

        {activeTab === 'GENERATE' && (
          <div className="space-y-4">
            <SquareCard title="Batch Fee Invoice Generator">
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Generates invoices for active students using the selected class fee schedules. Tuition gets a 15% concession for the second child and 25% for third and later children. Re-running the same due date skips existing invoices.
              </p>

              <form onSubmit={handleGenerateInvoices} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <SquareSelect
                  label="Academic Year"
                  value={selectedAcademicYearId}
                  onChange={(e) => setSelectedAcademicYearId(e.target.value)}
                  options={academicYears.map((year) => ({ label: `${year.name}${year.isCurrent ? ' (Current)' : ''}`, value: year.id }))}
                />

                <SquareSelect
                  label="Select Class"
                  value={genClassId}
                  onChange={(e) => setGenClassId(e.target.value)}
                  options={classes.map((c) => ({ label: c.name, value: c.id }))}
                />

                <SquareInput
                  label="Invoice Due Date"
                  type="date"
                  value={genDueDate}
                  onChange={(e) => setGenDueDate(e.target.value)}
                  required
                />

                <SquareButton
                  type="submit"
                  variant="success"
                  size="md"
                  disabled={generating}
                >
                  {generating ? 'GENERATING INVOICES...' : '⚡ GENERATE BATCH INVOICES'}
                </SquareButton>
              </form>
            </SquareCard>
          </div>
        )}

        {activeTab === 'HEADS' && (
          <div className="space-y-4">
            {/* Create New Fee Head Form */}
            <SquareCard title="Create New Fee Component Head">
              <form onSubmit={handleCreateHead} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end pt-2">
                <SquareInput
                  label="Component Full Name"
                  placeholder="e.g. Science Laboratory Fee"
                  value={name}
                  onChange={(e) => {
                    const newName = e.target.value;
                    setName(newName);
                    if (newName.trim()) {
                      setCode('FH_' + newName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '_').slice(0, 12));
                    } else {
                      setCode('');
                    }
                  }}
                  required
                />

                <div>
                  <label className="text-xs text-slate-700 dark:text-slate-300 font-bold uppercase tracking-wider mb-1 block">
                    Component Code (System Unique ID)
                  </label>
                  <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-mono text-amber-700 dark:text-amber-400 font-bold flex items-center justify-between select-all">
                    <span>{code || (name.trim() ? 'FH_' + name.trim().toUpperCase().replace(/[^A-Z0-9]/g, '_').slice(0, 12) : 'FH_AUTO_ALLOCATED')}</span>
                    <span className="text-[9px] bg-amber-50 dark:bg-amber-950 border border-amber-800 text-amber-800 dark:text-amber-300 px-1.5 py-0.5">
                      AUTO // VIEW ONLY
                    </span>
                  </div>
                </div>

                <SquareSelect
                  label="Category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  options={[
                    { label: 'TUITION (Standard Academic)', value: 'TUITION' },
                    { label: 'TRANSPORT (Bus & Logistics)', value: 'TRANSPORT' },
                    { label: 'LAB (Laboratory & Practical)', value: 'LAB' },
                    { label: 'ANNUAL (Annual Registration / Charges)', value: 'ANNUAL' },
                    { label: 'EXAM (Board & Assessment Fees)', value: 'EXAM' },
                  ]}
                />

                <SquareButton type="submit" variant="primary" size="md" disabled={submittingHead}>
                  {submittingHead ? 'RECORDING...' : 'CREATE FEE HEAD'}
                </SquareButton>
              </form>
            </SquareCard>

            {/* Fee Heads Roster */}
            <SquareTable
              columns={headColumns}
              data={feeHeads}
              keyExtractor={(item) => item.id}
              isLoading={loading}
              emptyMessage="No fee heads registered yet. Add a fee component using the form above."
            />
          </div>
        )}
      </div>
      <ConfirmDialog
        open={confirmAction !== null}
        variant="danger"
        loading={confirmingDelete}
        title={confirmAction?.kind === 'head' ? 'Delete Fee Head?' : 'Remove Fee Schedule?'}
        description={
          confirmAction?.kind === 'head'
            ? `Are you sure you want to delete fee head "${confirmAction.code}"?`
            : `Are you sure you want to remove the fee schedule for "${confirmAction?.label}"?`
        }
        consequence="This cannot be undone. Existing issued invoices will not be modified, but future invoice generation will no longer include this item."
        confirmLabel={confirmAction?.kind === 'head' ? 'Delete Fee Head' : 'Remove Schedule'}
        onCancel={() => {
          if (!confirmingDelete) setConfirmAction(null);
        }}
        onConfirm={executeConfirmedDelete}
      />
    </SquareLayout>
  );
}
