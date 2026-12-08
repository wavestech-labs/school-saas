'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, setAuthToken, setActiveSchoolId, setActiveRole } from '@/lib/api';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { PricingCalculator } from '@/components/saas/PricingCalculator';

interface School {
  id: string;
  code: string;
  name: string;
  domains?: Array<{ hostname: string }>;
  plan: string;
  status: 'ACTIVE' | 'SUSPENDED';
  trialEndsAt: string | null;
  subscriptionEndsAt: string | null;
  minAppVersion: string;
  _count?: {
    students: number;
    memberships: number;
  };
}

export default function SaasAdminDashboard() {
  const router = useRouter();
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New school form state
  const [newCode, setNewCode] = useState('');
  const [domainSlug, setDomainSlug] = useState('');
  const [domainCheck, setDomainCheck] = useState<{ available: boolean; hostname: string; suggestions?: string[]; message?: string } | null>(null);
  const [checkingDomain, setCheckingDomain] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPlan, setNewPlan] = useState('STANDARD');
  const [newTrialDays, setNewTrialDays] = useState(15);
  const [paidThroughDates, setPaidThroughDates] = useState<Record<string, string>>({});
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [provisioningSuccess, setProvisioningSuccess] = useState<{
    schoolName: string;
    schoolCode: string;
    schoolDomain: string;
    ownerEmail: string;
    initialPassword: string;
  } | null>(null);

  const loadSchools = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchWithAuth<{ schools: School[] }>('/v1/admin/schools');
      setSchools(data.schools);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load schools';
      setError(msg);
      if (msg.includes('401') || msg.includes('UNAUTHORIZED') || msg.includes('TOKEN_REVOKED')) {
        router.push('/login');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSchools();
  }, []);

  const handleEnterSchool = (school: School) => {
    setActiveSchoolId(school.id);
    setActiveRole('SCHOOL_ADMIN');
    router.push('/admin/dashboard');
  };

  const handleToggleStatus = async (school: School) => {
    const nextStatus = school.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await fetchWithAuth(`/v1/admin/schools/${school.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setSchools((prev) =>
        prev.map((s) => (s.id === school.id ? { ...s, status: nextStatus } : s))
      );
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Status update failed');
    }
  };

  const handlePlanChange = async (school: School, plan: string) => {
    try {
      await fetchWithAuth(`/v1/admin/schools/${school.id}/plan`, {
        method: 'PATCH',
        body: JSON.stringify({ plan }),
      });
      setSchools((previous) => previous.map((item) => item.id === school.id ? { ...item, plan } : item));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Plan change failed');
      await loadSchools();
    }
  };

  const handleSetPaidThrough = async (school: School) => {
    const paidThrough = paidThroughDates[school.id];
    if (!paidThrough) {
      alert('Choose the date the school has paid through.');
      return;
    }
    try {
      const result = await fetchWithAuth<{ school: School }>(`/v1/admin/schools/${school.id}/subscription`, {
        method: 'PATCH',
        body: JSON.stringify({ paidThrough }),
      });
      setSchools((previous) => previous.map((item) => item.id === school.id ? result.school : item));
      setPaidThroughDates((previous) => ({ ...previous, [school.id]: '' }));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Subscription update failed');
    }
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainCheck?.available || domainCheck.hostname !== `${domainSlug}.vercel.app`) {
      alert('Check that the school address is available before creating the school.');
      return;
    }
    setCreating(true);
    try {
      const res = await fetchWithAuth<{
        school: { id: string; name: string; code: string };
        owner: { email: string; initialPassword: string };
        domain: { hostname: string; url: string };
        message: string;
      }>('/v1/admin/schools', {
        method: 'POST',
        body: JSON.stringify({
          code: newCode,
          domainSlug,
          name: newName,
          plan: newPlan,
          trialDays: newTrialDays,
          ownerEmail: ownerEmail.trim() || undefined,
          ownerPassword: ownerPassword.trim() || undefined,
        }),
      });
      setProvisioningSuccess({
        schoolName: res.school.name,
        schoolCode: res.school.code,
        schoolDomain: res.domain.hostname,
        ownerEmail: res.owner.email,
        initialPassword: res.owner.initialPassword,
      });
      setNewCode('');
      setDomainSlug('');
      setDomainCheck(null);
      setNewName('');
      setOwnerEmail('');
      setOwnerPassword('');
      loadSchools();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'School creation failed');
    } finally {
      setCreating(false);
    }
  };

  const checkSchoolAddress = async () => {
    const slug = domainSlug.trim().toLowerCase();
    if (!slug) return;
    setCheckingDomain(true);
    setDomainCheck(null);
    try {
      const result = await fetchWithAuth<{ available: boolean; hostname: string; suggestions?: string[]; message?: string }>(
        `/v1/admin/school-domains/check?slug=${encodeURIComponent(slug)}`,
      );
      setDomainCheck(result);
    } catch (err) {
      setDomainCheck({ available: false, hostname: `${slug}.vercel.app`, message: err instanceof Error ? err.message : 'Could not check address.' });
    } finally {
      setCheckingDomain(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetchWithAuth('/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      setAuthToken(null);
      router.push('/login');
    }
  };

  const activeCount = schools.filter((s) => s.status === 'ACTIVE').length;
  const suspendedCount = schools.filter((s) => s.status === 'SUSPENDED').length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-6 md:p-10 transition-colors">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-900/60 text-blue-700 dark:text-blue-400 border border-blue-700/50">
                Control Plane
              </span>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Central SaaS Admin Dashboard</h1>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Multi-School Tenant Provisioning, Subscription Gates & Global Enforcement
            </p>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <button
              onClick={loadSchools}
              className="rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium border transition"
            >
              Refresh
            </button>
            <button
              onClick={handleLogout}
              className="rounded-lg bg-red-100 dark:bg-red-950/80 hover:bg-red-200 dark:hover:bg-red-900 border border-red-300 dark:border-red-800/80 text-red-700 dark:text-red-200 px-4 py-2 text-sm font-medium transition"
            >
              Sign Out (Kill All Sessions)
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 dark:bg-red-950/70 border border-red-800 p-4 text-sm text-red-800 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Stats Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Total Managed Schools
            </div>
            <div className="text-3xl font-extrabold text-slate-900 dark:text-white mt-2">{schools.length}</div>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Active Schools
            </div>
            <div className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-2">{activeCount}</div>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Suspended Schools
            </div>
            <div className="text-3xl font-extrabold text-rose-600 dark:text-rose-400 mt-2">{suspendedCount}</div>
          </div>
        </div>

        <PricingCalculator />

        {/* Provisioning Success Notification Card */}
        {provisioningSuccess && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-600 p-6 space-y-3 font-mono">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-900/60 px-2.5 py-1 border border-emerald-700">
                TENANT & OWNER PROVISIONED SUCCESSFULLY
              </span>
              <button
                onClick={() => setProvisioningSuccess(null)}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-white"
              >
                ✕ Close
              </button>
            </div>
            <p className="text-sm text-emerald-900 dark:text-emerald-200">
              School <strong>{provisioningSuccess.schoolName}</strong> ({provisioningSuccess.schoolCode}) has been
              registered and initialized with an active academic year and standard fee heads.
            </p>
            <p className="text-sm"><a className="text-blue-700 dark:text-blue-300 underline" href={`https://${provisioningSuccess.schoolDomain}`} target="_blank" rel="noreferrer">https://{provisioningSuccess.schoolDomain}</a></p>
            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 rounded-lg space-y-2 text-xs">
              <div className="text-slate-500 dark:text-slate-400 uppercase font-bold text-[11px] border-b border-slate-200 dark:border-slate-800 pb-1">
                School Owner Initial Credentials (Share Securely):
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">Owner Login Identity:</span>
                <span className="text-slate-900 dark:text-white font-bold">{provisioningSuccess.ownerEmail}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">Initial Password:</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-bold bg-white dark:bg-slate-900 px-2 py-0.5 border border-slate-300 dark:border-slate-700">
                  {provisioningSuccess.initialPassword}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* School Register Form */}
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Onboard New School Tenant & Provision Owner</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Coordinated atomic provisioning: creates tenant, owner user account, academic session, and master fee heads in a single transaction.
          </p>
          <form onSubmit={handleCreateSchool} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">School Full Official Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => {
                    const name = e.target.value;
                    setNewName(name);
                    if (name.trim()) {
                      const slug = name.trim().toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
                      setNewCode(slug);
                      setDomainSlug(slug);
                      setDomainCheck(null);
                    } else {
                      setNewCode('');
                      setDomainSlug('');
                      setDomainCheck(null);
                    }
                  }}
                  placeholder="e.g. Greenwood International Academy"
                  className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">School Code (System Unique Tenant ID)</label>
                <div className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm font-mono text-cyan-700 dark:text-cyan-400 font-bold flex items-center justify-between select-all">
                  <span>{newCode || 'TENANT_AUTO_SLUG'}</span>
                  <span className="text-[9px] bg-cyan-50 dark:bg-cyan-950 border border-cyan-800 text-cyan-800 dark:text-cyan-300 px-1.5 py-0.5">
                    AUTO // VIEW ONLY
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">Subscription Plan</label>
                <select
                  value={newPlan}
                  onChange={(e) => setNewPlan(e.target.value)}
                  className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 font-mono"
                >
                  <option value="STANDARD">STANDARD (Base SchoolOS)</option>
                  <option value="PREMIUM">PREMIUM (CBSE/ICSE Compliance)</option>
                  <option value="ENTERPRISE">ENTERPRISE (Multi-Branch)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 border-t border-slate-200 dark:border-slate-800 pt-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">School Website Address</label>
                <div className="flex">
                  <input
                    type="text"
                    required
                    pattern="[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
                    value={domainSlug}
                    onChange={(e) => { setDomainSlug(e.target.value.toLowerCase()); setDomainCheck(null); }}
                    placeholder="greenwood-school"
                    className="min-w-0 flex-1 rounded-l-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-white font-mono"
                  />
                  <span className="rounded-r-lg border border-l-0 border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-500">.vercel.app</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">One shared Waves website project serves all schools.</p>
                {domainCheck && (
                  <div className={`mt-2 text-xs ${domainCheck.available ? 'text-emerald-600' : 'text-amber-700 dark:text-amber-300'}`}>
                    {domainCheck.available ? `Available: https://${domainCheck.hostname}` : domainCheck.message}
                    {!!domainCheck.suggestions?.length && (
                      <div className="mt-1 flex flex-wrap gap-2">
                        {domainCheck.suggestions.map((candidate) => (
                          <button key={candidate} type="button" className="underline" onClick={() => { setDomainSlug(candidate.replace(/\.vercel\.app$/, '')); setDomainCheck({ available: true, hostname: candidate }); }}>
                            Use {candidate}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-end">
                <button type="button" onClick={checkSchoolAddress} disabled={checkingDomain || !domainSlug.trim()} className="rounded-lg border border-blue-600 px-4 py-2 text-sm font-medium text-blue-700 dark:text-blue-300 disabled:opacity-50">
                  {checkingDomain ? 'Checking...' : 'Check address'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-200 dark:border-slate-800 pt-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  School Owner / Principal Email
                </label>
                <input
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder={newCode ? `admin@${newCode}.edu` : 'owner@school.edu'}
                  className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 font-mono"
                />
                <p className="text-[10px] text-slate-500 mt-1">If blank, defaults to admin@{newCode || 'school'}.edu</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Free Trial (Days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={newTrialDays}
                  onChange={(event) => setNewTrialDays(Math.max(0, Math.min(365, Number(event.target.value) || 0)))}
                  className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Initial Temporary Password (Optional)
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Leave empty for auto-generated secure password"
                  className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 font-mono"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={creating}
                  className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 px-4 text-sm font-semibold text-slate-900 dark:text-white transition disabled:opacity-50"
                >
                  {creating ? 'Creating school...' : '+ Onboard School & Provision Owner'}
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Schools Table */}
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Registered School Tenants</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase bg-slate-50 dark:bg-slate-950/50">
                  <th className="py-3 px-6">Code</th>
                  <th className="py-3 px-6">Name</th>
                  <th className="py-3 px-6">Website</th>
                  <th className="py-3 px-6">Plan</th>
                  <th className="py-3 px-6">Min App Version</th>
                  <th className="py-3 px-6">Status</th>
                  <th className="py-3 px-6">Access through</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      Loading school tenants...
                    </td>
                  </tr>
                ) : schools.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      No schools registered yet.
                    </td>
                  </tr>
                ) : (
                  schools.map((school) => {
                    const isActive = school.status === 'ACTIVE';
                    return (
                      <tr key={school.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-4 px-6 font-mono text-xs text-blue-700 dark:text-blue-400 font-semibold">
                          {school.code}
                        </td>
                        <td className="py-4 px-6 font-medium text-slate-900 dark:text-white">{school.name}</td>
                        <td className="py-4 px-6 text-xs">
                          {school.domains?.[0]?.hostname ? <a className="text-blue-700 dark:text-blue-300 underline" href={`https://${school.domains[0].hostname}`} target="_blank" rel="noreferrer">{school.domains[0].hostname}</a> : <span className="text-slate-400">No address</span>}
                        </td>
                        <td className="py-4 px-6 text-xs text-slate-700 dark:text-slate-300">
                          <select
                            aria-label={`Subscription plan for ${school.name}`}
                            value={school.plan}
                            onChange={(event) => void handlePlanChange(school, event.target.value)}
                            className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          >
                            <option value="STANDARD">STANDARD</option>
                            <option value="PREMIUM">PREMIUM</option>
                            <option value="ENTERPRISE">ENTERPRISE</option>
                          </select>
                        </td>
                        <td className="py-4 px-6 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {school.minAppVersion}
                        </td>
                        <td className="py-4 px-6">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              isActive
                                ? 'bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 border border-emerald-800/70'
                                : 'bg-rose-50 dark:bg-rose-950/80 text-rose-700 dark:text-rose-400 border border-rose-800/70'
                            }`}
                          >
                            {school.status}
                          </span>
                        </td>
                        <td className="py-4 px-6 min-w-56">
                          <div className="mb-2 text-xs text-slate-600 dark:text-slate-300">
                            {school.subscriptionEndsAt
                              ? `Paid through ${new Date(school.subscriptionEndsAt).toLocaleDateString()}`
                              : school.trialEndsAt
                                ? `Trial ends ${new Date(school.trialEndsAt).toLocaleDateString()}`
                                : 'No expiry set'}
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              aria-label={`Paid through date for ${school.name}`}
                              type="date"
                              value={paidThroughDates[school.id] || ''}
                              onChange={(event) => setPaidThroughDates((previous) => ({ ...previous, [school.id]: event.target.value }))}
                              className="min-w-0 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSetPaidThrough(school)}
                              className="shrink-0 rounded bg-blue-700 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-600"
                            >
                              Set paid date
                            </button>
                          </div>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <div className="flex justify-end items-center gap-2">
                            <button
                              onClick={() => handleEnterSchool(school)}
                              className="rounded bg-blue-600 hover:bg-blue-500 border border-blue-400 text-white px-3 py-1 text-xs font-semibold font-mono transition shadow"
                            >
                              Manage School ERP →
                            </button>
                            <button
                              onClick={() => handleToggleStatus(school)}
                              className={`rounded px-3 py-1 text-xs font-semibold transition border ${
                                isActive
                                  ? 'bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-900 border-rose-800 text-rose-800 dark:text-rose-300'
                                  : 'bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-900 border-emerald-800 text-emerald-800 dark:text-emerald-300'
                              }`}
                            >
                              {isActive ? 'Suspend' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
