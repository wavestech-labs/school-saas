'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  UserCircle,
  X,
} from 'lucide-react';
import { fetchWithAuth, setAuthToken, setActiveSchoolId, setActiveRole } from '@/lib/api';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { PricingCalculator } from '@/components/saas/PricingCalculator';
import { SchoolEmailConfigCard } from '@/components/SchoolEmailConfigCard';

interface School {
  id: string;
  code: string;
  name: string;
  domains?: Array<{ hostname: string }>;
  plan: string;
  status: 'ACTIVE' | 'SUSPENDED';
  trialEndsAt: string | null;
  subscriptionEndsAt: string | null;
  subscriptionPeriod: 'MONTHLY' | 'YEARLY' | null;
  minAppVersion: string;
  _count?: {
    students: number;
    memberships: number;
  };
}

type PlanPriceSettings = {
  monthlyPerStudentPaise: number | null;
  yearlyDiscountPercent: number;
  setupFeePaise: number | null;
};

type SubscriptionSettings = {
  defaultTrialDays: number;
  gracePeriodDays: number;
  planCatalog: Record<'STANDARD' | 'PREMIUM' | 'ENTERPRISE', PlanPriceSettings>;
  supportEmail: string | null;
  supportPhone: string | null;
};

type TabId = 'overview' | 'schools' | 'onboard' | 'pricing' | 'billing';
type StatusFilter = 'ALL' | 'ACTIVE' | 'SUSPENDED' | 'TRIAL' | 'PAID';

type HistoryEntry = {
  action: string;
  createdAt: string;
  actor: { email: string };
  details: Record<string, unknown> | null;
};

const emptyPlanSettings = (): SubscriptionSettings => ({
  defaultTrialDays: 15,
  gracePeriodDays: 0,
  planCatalog: {
    STANDARD: { monthlyPerStudentPaise: null, yearlyDiscountPercent: 0, setupFeePaise: null },
    PREMIUM: { monthlyPerStudentPaise: null, yearlyDiscountPercent: 0, setupFeePaise: null },
    ENTERPRISE: { monthlyPerStudentPaise: null, yearlyDiscountPercent: 0, setupFeePaise: null },
  },
  supportEmail: null,
  supportPhone: null,
});

const formatPaise = (value: number | null) =>
  value === null ? '' : (value / 100).toFixed(2).replace(/\.00$/, '');
const parseRupeesToPaise = (raw: string) =>
  raw.trim() === '' ? null : Math.round(Number(raw) * 100);

const VALID_TABS: TabId[] = ['overview', 'schools', 'onboard', 'pricing', 'billing'];

const TAB_META: Record<TabId, { title: string; subtitle: string }> = {
  overview: {
    title: 'Control Plane Overview',
    subtitle: 'Monitor school tenants, subscription state, and jump directly into any workspace.',
  },
  schools: {
    title: 'School Tenants',
    subtitle: 'Search, filter, manage plans, access dates, suspension state, and audit history.',
  },
  onboard: {
    title: 'Onboard New School',
    subtitle: 'Atomically provision a school tenant, route slug, academic year, fee heads, and owner login.',
  },
  pricing: {
    title: 'Price Calculator',
    subtitle: 'Build a quote with live totals and prepare a WhatsApp or email draft for a school.',
  },
  billing: {
    title: 'Plans & Billing Defaults',
    subtitle: 'Configure draft plan pricing, default trial length, grace period, and support contacts.',
  },
};

function getAccessBadge(school: School): { label: string; className: string } {
  const now = new Date();
  if (school.subscriptionEndsAt) {
    const end = new Date(school.subscriptionEndsAt);
    const expired = end <= now;
    return expired
      ? {
          label: `Paid ended ${end.toLocaleDateString()}`,
          className: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
        }
      : {
          label: `Paid till ${end.toLocaleDateString()}`,
          className: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
        };
  }
  if (school.trialEndsAt) {
    const end = new Date(school.trialEndsAt);
    const expired = end <= now;
    return expired
      ? {
          label: `Trial ended ${end.toLocaleDateString()}`,
          className: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
        }
      : {
          label: `Trial till ${end.toLocaleDateString()}`,
          className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
        };
  }
  return {
    label: 'No expiry set',
    className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white transition';
const labelClass = 'mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300';

export default function SaasAdminDashboard() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [billingSettings, setBillingSettings] = useState<SubscriptionSettings>(emptyPlanSettings);
  const [savingBillingSettings, setSavingBillingSettings] = useState(false);

  // Search / filter state for Schools tab
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  // Slide-over drawer for managing a single school's subscription, history, & status
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);
  const [confirmSuspendId, setConfirmSuspendId] = useState<string | null>(null);
  const [paidThroughDates, setPaidThroughDates] = useState<Record<string, string>>({});
  const [billingPeriods, setBillingPeriods] = useState<Record<string, 'MONTHLY' | 'YEARLY'>>({});
  const [trialEndDates, setTrialEndDates] = useState<Record<string, string>>({});
  const [subscriptionHistory, setSubscriptionHistory] = useState<Record<string, HistoryEntry[]>>({});
  const [loadingHistoryId, setLoadingHistoryId] = useState<string | null>(null);
  const [busySchoolId, setBusySchoolId] = useState<string | null>(null);

  // New school form state
  const [newCode, setNewCode] = useState('');
  const [domainSlug, setDomainSlug] = useState('');
  const [domainCheck, setDomainCheck] = useState<{
    available: boolean;
    hostname: string;
    suggestions?: string[];
    message?: string;
  } | null>(null);
  const [checkingDomain, setCheckingDomain] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPlan, setNewPlan] = useState('STANDARD');
  const [newTrialDays, setNewTrialDays] = useState(15);
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [provisioningSuccess, setProvisioningSuccess] = useState<{
    schoolName: string;
    schoolCode: string;
    schoolDomain: string;
    schoolUrl: string;
    ownerEmail: string;
    initialPassword: string | null;
  } | null>(null);

  const selectedSchool = useMemo(
    () => schools.find((s) => s.id === selectedSchoolId) || null,
    [schools, selectedSchoolId],
  );

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
  };

  // Sync active tab from URL hash for bookmarkable navigation without Suspense
  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash.replace('#', '') as TabId;
      if (VALID_TABS.includes(hash)) {
        setActiveTab(hash);
      }
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const navigateTab = (tab: TabId) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${tab}`);
    }
  };

  const loadSchools = async () => {
    try {
      setLoading(true);
      setError(null);
      const [data, billing] = await Promise.all([
        fetchWithAuth<{ schools: School[] }>('/v1/admin/schools'),
        fetchWithAuth<{ settings: SubscriptionSettings }>('/v1/admin/billing/settings'),
      ]);
      setSchools(data.schools);
      setBillingSettings({ ...emptyPlanSettings(), ...billing.settings });
      setNewTrialDays(billing.settings.defaultTrialDays);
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

  const loadSubscriptionHistory = async (school: School) => {
    setLoadingHistoryId(school.id);
    try {
      const result = await fetchWithAuth<{ history: HistoryEntry[] }>(
        `/v1/admin/schools/${school.id}/subscription/history`,
      );
      setSubscriptionHistory((previous) => ({ ...previous, [school.id]: result.history }));
    } catch (err: unknown) {
      showNotice('error', err instanceof Error ? err.message : 'Could not load subscription history.');
    } finally {
      setLoadingHistoryId(null);
    }
  };

  const openSchoolDrawer = (school: School) => {
    setSelectedSchoolId(school.id);
    setConfirmSuspendId(null);
    if (!subscriptionHistory[school.id]) {
      void loadSubscriptionHistory(school);
    }
  };

  const handleSaveBillingSettings = async () => {
    setSavingBillingSettings(true);
    setNotice(null);
    try {
      const payload = {
        ...billingSettings,
        planCatalog: Object.fromEntries(
          Object.entries(billingSettings.planCatalog).map(([plan, details]) => [
            plan,
            {
              ...details,
              monthlyPerStudentPaise: details.monthlyPerStudentPaise,
              setupFeePaise: details.setupFeePaise,
            },
          ]),
        ),
        supportEmail: billingSettings.supportEmail || null,
        supportPhone: billingSettings.supportPhone || null,
      };
      const response = await fetchWithAuth<{ settings: SubscriptionSettings }>(
        '/v1/admin/billing/settings',
        { method: 'PATCH', body: JSON.stringify(payload) },
      );
      setBillingSettings(response.settings);
      setNewTrialDays(response.settings.defaultTrialDays);
      showNotice('success', 'Subscription defaults saved. Draft prices do not start automatic billing.');
    } catch (err: unknown) {
      showNotice('error', err instanceof Error ? err.message : 'Could not save subscription settings.');
    } finally {
      setSavingBillingSettings(false);
    }
  };

  const handleEnterSchool = (school: School) => {
    setActiveSchoolId(school.id);
    setActiveRole('SCHOOL_ADMIN');
    router.push('/admin/dashboard');
  };

  const handleToggleStatus = async (school: School) => {
    const nextStatus = school.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBusySchoolId(school.id);
    try {
      await fetchWithAuth(`/v1/admin/schools/${school.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setSchools((prev) =>
        prev.map((s) => (s.id === school.id ? { ...s, status: nextStatus } : s)),
      );
      setConfirmSuspendId(null);
      showNotice(
        'success',
        `${school.name} is now ${nextStatus === 'ACTIVE' ? 'active' : 'suspended'}.`,
      );
    } catch (err: unknown) {
      showNotice('error', err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusySchoolId(null);
    }
  };

  const handlePlanChange = async (school: School, plan: string) => {
    setBusySchoolId(school.id);
    try {
      await fetchWithAuth(`/v1/admin/schools/${school.id}/plan`, {
        method: 'PATCH',
        body: JSON.stringify({ plan }),
      });
      setSchools((previous) =>
        previous.map((item) => (item.id === school.id ? { ...item, plan } : item)),
      );
      showNotice('success', `${school.name} moved to ${plan}.`);
    } catch (err: unknown) {
      showNotice('error', err instanceof Error ? err.message : 'Plan change failed.');
      await loadSchools();
    } finally {
      setBusySchoolId(null);
    }
  };

  const handleSetPaidThrough = async (school: School) => {
    const paidThrough = paidThroughDates[school.id];
    if (!paidThrough) {
      showNotice('error', 'Choose the date the school has paid through.');
      return;
    }
    setBusySchoolId(school.id);
    try {
      const result = await fetchWithAuth<{ school: School }>(
        `/v1/admin/schools/${school.id}/subscription`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            paidThrough,
            billingPeriod: billingPeriods[school.id] || school.subscriptionPeriod || 'MONTHLY',
          }),
        },
      );
      setSchools((previous) => previous.map((item) => (item.id === school.id ? result.school : item)));
      setPaidThroughDates((previous) => ({ ...previous, [school.id]: '' }));
      void loadSubscriptionHistory(result.school);
      showNotice('success', `Paid-through date updated for ${school.name}.`);
    } catch (err: unknown) {
      showNotice('error', err instanceof Error ? err.message : 'Subscription update failed.');
    } finally {
      setBusySchoolId(null);
    }
  };

  const handleExtendTrial = async (school: School) => {
    const trialEndsAt = trialEndDates[school.id];
    if (!trialEndsAt) {
      showNotice('error', 'Choose the new trial end date.');
      return;
    }
    setBusySchoolId(school.id);
    try {
      const result = await fetchWithAuth<{ school: School }>(
        `/v1/admin/schools/${school.id}/trial`,
        { method: 'PATCH', body: JSON.stringify({ trialEndsAt }) },
      );
      setSchools((previous) => previous.map((item) => (item.id === school.id ? result.school : item)));
      setTrialEndDates((previous) => ({ ...previous, [school.id]: '' }));
      void loadSubscriptionHistory(result.school);
      showNotice('success', `Trial extended for ${school.name}.`);
    } catch (err: unknown) {
      showNotice('error', err instanceof Error ? err.message : 'Trial extension failed.');
    } finally {
      setBusySchoolId(null);
    }
  };

  const checkSchoolAddress = async () => {
    const slug = domainSlug.trim().toLowerCase();
    if (!slug) return;
    setCheckingDomain(true);
    setDomainCheck(null);
    try {
      const result = await fetchWithAuth<{
        available: boolean;
        hostname: string;
        suggestions?: string[];
        message?: string;
      }>(`/v1/admin/school-domains/check?slug=${encodeURIComponent(slug)}`);
      setDomainCheck(result);
    } catch (err) {
      setDomainCheck({
        available: false,
        hostname: slug,
        message: err instanceof Error ? err.message : 'Could not check address.',
      });
    } finally {
      setCheckingDomain(false);
    }
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = domainSlug.trim().toLowerCase();
    if (!slug || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)) {
      showNotice('error', 'Enter a valid school URL using 2–63 lowercase letters, numbers, or hyphens (cannot start or end with a hyphen).');
      return;
    }

    setCreating(true);
    setNotice(null);
    try {
      // Auto-check route availability if the user has not checked this slug yet.
      let verifiedCheck = domainCheck;
      if (!verifiedCheck || verifiedCheck.hostname !== slug) {
        setCheckingDomain(true);
        try {
          verifiedCheck = await fetchWithAuth<{
            available: boolean;
            hostname: string;
            suggestions?: string[];
            message?: string;
          }>(`/v1/admin/school-domains/check?slug=${encodeURIComponent(slug)}`);
          setDomainCheck(verifiedCheck);
        } finally {
          setCheckingDomain(false);
        }
      }

      if (!verifiedCheck?.available) {
        showNotice(
          'error',
          verifiedCheck?.message
            ? `${verifiedCheck.message} Please choose a different school URL.`
            : `The school URL /school/${slug} is already in use. Please choose a different school URL.`,
        );
        return;
      }

      const res = await fetchWithAuth<{
        school: { id: string; name: string; code: string };
        owner: { email: string; initialPassword: string | null };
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
        schoolUrl: res.domain.url,
        ownerEmail: res.owner.email,
        initialPassword: res.owner.initialPassword,
      });
      setNewCode('');
      setDomainSlug('');
      setDomainCheck(null);
      setNewName('');
      setOwnerEmail('');
      setOwnerPassword('');
      showNotice('success', `${res.school.name} provisioned successfully.`);
      await loadSchools();
    } catch (err: unknown) {
      showNotice('error', err instanceof Error ? err.message : 'School creation failed.');
    } finally {
      setCreating(false);
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      showNotice('error', 'Browser blocked clipboard copy. Select and copy manually.');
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

  const stats = useMemo(() => {
    const active = schools.filter((s) => s.status === 'ACTIVE').length;
    const suspended = schools.filter((s) => s.status === 'SUSPENDED').length;
    const paid = schools.filter((s) => Boolean(s.subscriptionEndsAt)).length;
    const trial = schools.filter((s) => !s.subscriptionEndsAt && Boolean(s.trialEndsAt)).length;
    return { total: schools.length, active, suspended, paid, trial };
  }, [schools]);

  const filteredSchools = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return schools.filter((school) => {
      if (statusFilter === 'ACTIVE' && school.status !== 'ACTIVE') return false;
      if (statusFilter === 'SUSPENDED' && school.status !== 'SUSPENDED') return false;
      if (statusFilter === 'PAID' && !school.subscriptionEndsAt) return false;
      if (statusFilter === 'TRIAL' && (school.subscriptionEndsAt || !school.trialEndsAt)) return false;
      if (!query) return true;
      const slug = school.domains?.[0]?.hostname ?? '';
      return (
        school.name.toLowerCase().includes(query) ||
        school.code.toLowerCase().includes(query) ||
        slug.toLowerCase().includes(query) ||
        school.plan.toLowerCase().includes(query)
      );
    });
  }, [schools, searchQuery, statusFilter]);

  const navGroups: Array<{
    title: string;
    items: Array<{ id: TabId; label: string; icon: React.ReactNode; badge?: string | number }>;
  }> = [
    {
      title: 'Control Plane',
      items: [
        { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
        {
          id: 'schools',
          label: 'Schools',
          icon: <Building2 className="h-4 w-4 shrink-0" />,
          badge: stats.total,
        },
        { id: 'onboard', label: 'Onboard School', icon: <Plus className="h-4 w-4 shrink-0" /> },
      ],
    },
    {
      title: 'Commercial',
      items: [
        { id: 'pricing', label: 'Price Calculator', icon: <Calculator className="h-4 w-4 shrink-0" /> },
        { id: 'billing', label: 'Plans & Defaults', icon: <Settings2 className="h-4 w-4 shrink-0" /> },
      ],
    },
  ];

  const meta = TAB_META[activeTab];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#f4f7fc] text-slate-900 dark:bg-[#070e1e] dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Control Plane Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-full w-64 shrink-0 flex-col border-r border-blue-950/60 bg-gradient-to-b from-[#0b1e4c] via-[#08173d] to-[#050f28] text-white shadow-xl transition-transform duration-200 lg:static lg:z-20 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3 overflow-hidden">
            <img
              src="/wavesedu-logo.png"
              alt="WavesEdu"
              className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-md shadow-blue-500/20"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight text-white">WavesEdu</p>
              <p className="truncate text-[10px] font-medium uppercase tracking-wider text-blue-200/75">
                Main Admin Console
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label="Main Admin Navigation">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1.5">
              <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400/80">
                {group.title}
              </p>
              {group.items.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTab(item.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                      active
                        ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/25'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {item.icon}
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.badge !== undefined && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-white/10 text-blue-200'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}

          <div className="space-y-1.5 border-t border-white/10 pt-5">
            <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400/80">
              Account
            </p>
            <Link
              href="/profile"
              className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <UserCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1 truncate">My Profile</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold text-rose-300 transition hover:bg-rose-500/15 hover:text-rose-200"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span className="flex-1 truncate">Sign Out (Kill Sessions)</span>
            </button>
          </div>
        </nav>

        <div className="border-t border-white/10 bg-[#040d24]/70 px-4 py-3.5">
          <div className="flex items-center gap-2 text-[11px] text-emerald-300">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span className="truncate font-semibold">Platform Super Admin</span>
          </div>
          <p className="mt-0.5 truncate text-[10px] text-slate-400">by Waves Technology</p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Sticky Top Bar */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                  {meta.title}
                </h1>
                <span className="hidden rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 sm:inline-flex">
                  Control Plane
                </span>
              </div>
              <p className="hidden truncate text-xs text-slate-500 dark:text-slate-400 sm:block">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void loadSchools()}
              disabled={loading}
              aria-label="Refresh schools"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {activeTab !== 'onboard' && (
              <button
                type="button"
                onClick={() => navigateTab('onboard')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Onboard School</span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          <div className="mx-auto max-w-7xl space-y-6">
            {error && (
              <div className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="rounded-lg p-1 text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/50"
                  aria-label="Dismiss error"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {notice && (
              <div
                role="status"
                className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
                  notice.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {notice.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{notice.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="rounded-lg p-1 opacity-70 hover:opacity-100"
                  aria-label="Dismiss notice"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Real KPI Row */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Total Schools
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300">
                        <Building2 className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                      {loading ? '—' : stats.total}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('ALL');
                        navigateTab('schools');
                      }}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      View directory <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Active Tenants
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300">
                        <Activity className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400">
                      {loading ? '—' : stats.active}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('ACTIVE');
                        navigateTab('schools');
                      }}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Filter active <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        On Trial
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300">
                        <Clock className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-3xl font-extrabold tracking-tight text-amber-600 dark:text-amber-400">
                      {loading ? '—' : stats.trial}
                    </p>
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      Default trial: {billingSettings.defaultTrialDays} days
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Suspended
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300">
                        <AlertTriangle className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-3 text-3xl font-extrabold tracking-tight text-rose-600 dark:text-rose-400">
                      {loading ? '—' : stats.suspended}
                    </p>
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      Paid active records: {stats.paid}
                    </p>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => navigateTab('onboard')}
                    className="group flex items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition group-hover:bg-blue-600 group-hover:text-white dark:bg-blue-950 dark:text-blue-300">
                      <Plus className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">Onboard a school</p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Create tenant, route path, academic year, and owner account.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('pricing')}
                    className="group flex items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm transition hover:border-emerald-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition group-hover:bg-emerald-600 group-hover:text-white dark:bg-emerald-950 dark:text-emerald-300">
                      <Calculator className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">Prepare a quote</p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Calculate pricing and generate a WhatsApp or email draft.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('billing')}
                    className="group flex items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm transition hover:border-purple-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-purple-700"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-600 transition group-hover:bg-purple-600 group-hover:text-white dark:bg-purple-950 dark:text-purple-300">
                      <CreditCard className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">Plan & trial defaults</p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Update draft rates, trial days, grace period, and support info.
                      </p>
                    </div>
                  </button>
                </div>

                {/* Schools Snapshot */}
                <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        Registered School Tenants
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Live data from production database
                      </p>
                    </div>
                    {schools.length > 0 && (
                      <button
                        type="button"
                        onClick={() => navigateTab('schools')}
                        className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Manage all ({schools.length}) →
                      </button>
                    )}
                  </div>

                  {loading ? (
                    <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                      Loading school tenants...
                    </div>
                  ) : schools.length === 0 ? (
                    <div className="flex flex-col items-center px-6 py-14 text-center">
                      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300">
                        <Building2 className="h-6 w-6" />
                      </span>
                      <h3 className="mt-4 text-sm font-bold text-slate-900 dark:text-white">
                        No schools registered yet
                      </h3>
                      <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                        Onboard your first school to provision its dedicated workspace, route path, and principal login.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigateTab('onboard')}
                        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-500"
                      >
                        <Plus className="h-4 w-4" /> Onboard your first school
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                            <th className="px-5 py-3">School</th>
                            <th className="px-5 py-3">Route</th>
                            <th className="px-5 py-3">Plan</th>
                            <th className="px-5 py-3">Status</th>
                            <th className="px-5 py-3">Access</th>
                            <th className="px-5 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {schools.slice(0, 6).map((school) => {
                            const access = getAccessBadge(school);
                            return (
                              <tr key={school.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                <td className="px-5 py-3.5">
                                  <p className="font-semibold text-slate-900 dark:text-white">{school.name}</p>
                                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{school.code}</p>
                                </td>
                                <td className="px-5 py-3.5 font-mono text-xs text-blue-700 dark:text-blue-300">
                                  {school.domains?.[0]?.hostname ? `/school/${school.domains[0].hostname}` : '—'}
                                </td>
                                <td className="px-5 py-3.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                  {school.plan}
                                </td>
                                <td className="px-5 py-3.5">
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                      school.status === 'ACTIVE'
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                        : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                    }`}
                                  >
                                    {school.status}
                                  </span>
                                </td>
                                <td className="px-5 py-3.5">
                                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${access.className}`}>
                                    {access.label}
                                  </span>
                                </td>
                                <td className="px-5 py-3.5 text-right">
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => openSchoolDrawer(school)}
                                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      Manage
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleEnterSchool(school)}
                                      className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                                    >
                                      Open ERP →
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* SCHOOLS DIRECTORY TAB */}
            {activeTab === 'schools' && (
              <div className="space-y-4">
                <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 md:flex-row md:items-center md:justify-between">
                  <div className="relative flex-1 md:max-w-md">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by school name, code, route, or plan..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['ALL', 'ACTIVE', 'SUSPENDED', 'TRIAL', 'PAID'] as StatusFilter[]).map((pill) => (
                      <button
                        key={pill}
                        type="button"
                        onClick={() => setStatusFilter(pill)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          statusFilter === pill
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {pill === 'ALL' ? `All (${stats.total})` : pill}
                      </button>
                    ))}
                  </div>
                </div>

                <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                          <th className="px-5 py-3.5">School</th>
                          <th className="px-5 py-3.5">Route</th>
                          <th className="px-5 py-3.5">Plan</th>
                          <th className="px-5 py-3.5">Status</th>
                          <th className="px-5 py-3.5">Access</th>
                          <th className="px-5 py-3.5">Min App</th>
                          <th className="px-5 py-3.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {loading ? (
                          <tr>
                            <td colSpan={7} className="px-5 py-12 text-center text-slate-500 dark:text-slate-400">
                              Loading school tenants...
                            </td>
                          </tr>
                        ) : filteredSchools.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-5 py-12 text-center text-slate-500 dark:text-slate-400">
                              {schools.length === 0
                                ? 'No schools registered yet. Use Onboard School to add one.'
                                : 'No schools match your current search or filter.'}
                            </td>
                          </tr>
                        ) : (
                          filteredSchools.map((school) => {
                            const access = getAccessBadge(school);
                            return (
                              <tr key={school.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                <td className="px-5 py-4">
                                  <p className="font-semibold text-slate-900 dark:text-white">{school.name}</p>
                                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {school.code}
                                    {school._count
                                      ? ` · ${school._count.students} students · ${school._count.memberships} staff`
                                      : ''}
                                  </p>
                                </td>
                                <td className="px-5 py-4 font-mono text-xs text-blue-700 dark:text-blue-300">
                                  {school.domains?.[0]?.hostname ? `/school/${school.domains[0].hostname}` : '—'}
                                </td>
                                <td className="px-5 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                  {school.plan}
                                </td>
                                <td className="px-5 py-4">
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                      school.status === 'ACTIVE'
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                        : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                    }`}
                                  >
                                    {school.status}
                                  </span>
                                </td>
                                <td className="px-5 py-4">
                                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${access.className}`}>
                                    {access.label}
                                  </span>
                                </td>
                                <td className="px-5 py-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                                  {school.minAppVersion}
                                </td>
                                <td className="px-5 py-4 text-right">
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => openSchoolDrawer(school)}
                                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      Subscription
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleEnterSchool(school)}
                                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-500"
                                    >
                                      Manage School ERP →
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
                </section>
              </div>
            )}

            {/* ONBOARD SCHOOL TAB */}
            {activeTab === 'onboard' && (
              <div className="space-y-6">
                {provisioningSuccess && (
                  <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-6 dark:border-emerald-700 dark:bg-emerald-950/60">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                          <CheckCircle2 className="h-3.5 w-3.5" /> School Provisioned
                        </span>
                        <h3 className="mt-2 text-lg font-bold text-emerald-950 dark:text-emerald-100">
                          {provisioningSuccess.schoolName} ({provisioningSuccess.schoolCode})
                        </h3>
                        <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-200">
                          Tenant, owner login, active academic year, and standard fee heads are ready. Share the temporary credentials securely.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setProvisioningSuccess(null)}
                        className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900"
                        aria-label="Close receipt"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-4 grid gap-3 rounded-xl border border-emerald-200 bg-white p-4 text-xs dark:border-emerald-800 dark:bg-slate-950 sm:grid-cols-3">
                      <div>
                        <span className="block text-[11px] font-semibold text-slate-500">School URL</span>
                        <a
                          href={provisioningSuccess.schoolUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 font-mono font-semibold text-blue-600 underline dark:text-blue-400"
                        >
                          {provisioningSuccess.schoolUrl}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <div>
                        <span className="block text-[11px] font-semibold text-slate-500">Owner Email</span>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {provisioningSuccess.ownerEmail}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyText('email', provisioningSuccess.ownerEmail)}
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            aria-label="Copy owner email"
                          >
                            {copiedField === 'email' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <span className="block text-[11px] font-semibold text-slate-500">Temporary Password</span>
                        <div className="mt-1 flex items-center gap-2">
                          {provisioningSuccess.initialPassword ? (
                            <>
                              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono font-bold text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300">
                                {provisioningSuccess.initialPassword}
                              </span>
                              <button
                                type="button"
                                onClick={() => void copyText('pass', provisioningSuccess.initialPassword!)}
                                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                aria-label="Copy temporary password"
                              >
                                {copiedField === 'pass' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                              </button>
                            </>
                          ) : (
                            <span className="text-xs italic text-slate-500 dark:text-slate-400">
                              Existing account password retained
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <form
                  onSubmit={handleCreateSchool}
                  className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]"
                >
                  <section className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        School Identity & Route
                      </h2>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        All schools share the same HTTPS host; the route slug identifies each tenant.
                      </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label htmlFor="school-name-input" className={labelClass}>
                          School Full Official Name
                        </label>
                        <input
                          id="school-name-input"
                          type="text"
                          required
                          value={newName}
                          onChange={(e) => {
                            const name = e.target.value;
                            setNewName(name);
                            if (name.trim()) {
                              const slug = name
                                .trim()
                                .toLowerCase()
                                .replace(/[^a-z0-9]/g, '-')
                                .replace(/-+/g, '-')
                                .replace(/^-|-$/g, '');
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
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className={labelClass}>Tenant Code (auto-generated)</label>
                        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs font-bold text-blue-700 dark:border-slate-700 dark:bg-slate-950 dark:text-blue-300">
                          <span className="truncate">{newCode || 'AUTO_GENERATED'}</span>
                          <span className="ml-2 shrink-0 rounded bg-blue-100 px-1.5 py-0.5 text-[9px] text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                            AUTO
                          </span>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="school-plan-select" className={labelClass}>
                          Subscription Plan
                        </label>
                        <select
                          id="school-plan-select"
                          value={newPlan}
                          onChange={(e) => setNewPlan(e.target.value)}
                          className={inputClass}
                        >
                          <option value="STANDARD">STANDARD (Base SchoolOS)</option>
                          <option value="PREMIUM">PREMIUM (CBSE / ICSE)</option>
                          <option value="ENTERPRISE">ENTERPRISE (Multi-Branch)</option>
                        </select>
                      </div>
                    </div>

                    <div className="border-t border-slate-100 pt-5 dark:border-slate-800">
                      <label htmlFor="school-slug-input" className={labelClass}>
                        School Route Path
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <div className="flex min-w-0 flex-1 items-stretch">
                          <span className="flex items-center rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400">
                            /school/
                          </span>
                          <input
                            id="school-slug-input"
                            type="text"
                            required
                            pattern="[a-z0-9](?:[a-z0-9\-]{0,61}[a-z0-9])?"
                            value={domainSlug}
                            onChange={(e) => {
                              setDomainSlug(e.target.value.toLowerCase());
                              setDomainCheck(null);
                            }}
                            placeholder="greenwood-school"
                            className="min-w-0 flex-1 rounded-r-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void checkSchoolAddress()}
                          disabled={checkingDomain || !domainSlug.trim()}
                          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-blue-600 px-4 py-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 disabled:opacity-50 dark:text-blue-300 dark:hover:bg-blue-950/60"
                        >
                          <Globe className="h-3.5 w-3.5" />
                          {checkingDomain ? 'Checking...' : 'Check address'}
                        </button>
                      </div>
                      {domainCheck && (
                        <div
                          className={`mt-2.5 rounded-xl border px-3 py-2 text-xs ${
                            domainCheck.available
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                          }`}
                        >
                          <p className="font-semibold">
                            {domainCheck.available
                              ? `Available: /school/${domainCheck.hostname}`
                              : domainCheck.message}
                          </p>
                          {!!domainCheck.suggestions?.length && (
                            <div className="mt-1.5 flex flex-wrap gap-2">
                              {domainCheck.suggestions.map((candidate) => (
                                <button
                                  key={candidate}
                                  type="button"
                                  className="font-mono underline"
                                  onClick={() => {
                                    setDomainSlug(candidate);
                                    setDomainCheck({ available: true, hostname: candidate });
                                  }}
                                >
                                  Use {candidate}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </section>

                  <section className="flex flex-col justify-between space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div className="space-y-4">
                      <div>
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                          Owner Account & Trial
                        </h2>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Temporary credentials force a password change on first login.
                        </p>
                      </div>

                      <div>
                        <label htmlFor="owner-email-input" className={labelClass}>
                          School Owner / Principal Email
                        </label>
                        <input
                          id="owner-email-input"
                          type="email"
                          value={ownerEmail}
                          onChange={(e) => setOwnerEmail(e.target.value)}
                          placeholder={newCode ? `admin@${newCode}.edu` : 'owner@school.edu'}
                          className={inputClass}
                        />
                        <p className="mt-1 text-[11px] text-slate-400">
                          Defaults to admin@{newCode || 'school'}.edu if left blank.
                        </p>
                      </div>

                      <div>
                        <label htmlFor="trial-days-input" className={labelClass}>
                          Free Trial (Days)
                        </label>
                        <input
                          id="trial-days-input"
                          type="number"
                          min={0}
                          max={365}
                          value={newTrialDays}
                          onChange={(event) =>
                            setNewTrialDays(Math.max(0, Math.min(365, Number(event.target.value) || 0)))
                          }
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label htmlFor="owner-password-input" className={labelClass}>
                          Initial Temporary Password (Optional)
                        </label>
                        <input
                          id="owner-password-input"
                          type="password"
                          autoComplete="new-password"
                          value={ownerPassword}
                          onChange={(e) => setOwnerPassword(e.target.value)}
                          placeholder="Leave empty to auto-generate"
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={creating}
                      className="w-full rounded-xl bg-blue-600 px-4 py-3 text-xs font-bold text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-500 disabled:opacity-50"
                    >
                      {creating ? 'Creating school...' : '+ Onboard School & Provision Owner'}
                    </button>
                  </section>
                </form>
              </div>
            )}

            {/* PRICING CALCULATOR TAB */}
            {activeTab === 'pricing' && (
              <PricingCalculator
                defaultPricePerStudent={
                  (billingSettings.planCatalog.STANDARD.monthlyPerStudentPaise ?? 0) / 100
                }
                defaultSetupFee={(billingSettings.planCatalog.STANDARD.setupFeePaise ?? 0) / 100}
                defaultTrialDays={billingSettings.defaultTrialDays}
              />
            )}

            {/* PLANS & BILLING DEFAULTS TAB */}
            {activeTab === 'billing' && (
              <div className="space-y-6">
                <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-5">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Trial, Grace & Support Defaults
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      These settings apply to newly onboarded schools and expiry messages. Automatic billing is not enabled.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label htmlFor="default-trial-days" className={labelClass}>Default trial (days)</label>
                      <input
                        id="default-trial-days"
                        type="number"
                        min="0"
                        max="365"
                        step="1"
                        value={billingSettings.defaultTrialDays}
                        onChange={(event) =>
                          setBillingSettings((current) => ({
                            ...current,
                            defaultTrialDays: Number(event.target.value),
                          }))
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="grace-period-days" className={labelClass}>Grace after expiry (days)</label>
                      <input
                        id="grace-period-days"
                        type="number"
                        min="0"
                        max="60"
                        step="1"
                        value={billingSettings.gracePeriodDays}
                        onChange={(event) =>
                          setBillingSettings((current) => ({
                            ...current,
                            gracePeriodDays: Number(event.target.value),
                          }))
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="support-email" className={labelClass}>Support email</label>
                      <input
                        id="support-email"
                        type="email"
                        value={billingSettings.supportEmail ?? ''}
                        onChange={(event) =>
                          setBillingSettings((current) => ({
                            ...current,
                            supportEmail: event.target.value || null,
                          }))
                        }
                        placeholder="support@example.com"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="support-phone" className={labelClass}>Support phone</label>
                      <input
                        id="support-phone"
                        type="tel"
                        value={billingSettings.supportPhone ?? ''}
                        onChange={(event) =>
                          setBillingSettings((current) => ({
                            ...current,
                            supportPhone: event.target.value || null,
                          }))
                        }
                        placeholder="+91 ..."
                        className={inputClass}
                      />
                    </div>
                  </div>
                </section>

                <section className="grid gap-4 md:grid-cols-3">
                  {(['STANDARD', 'PREMIUM', 'ENTERPRISE'] as const).map((plan) => (
                    <div
                      key={plan}
                      className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{plan}</h3>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          DRAFT
                        </span>
                      </div>
                      <div className="space-y-3">
                        <div>
                          <label htmlFor={`plan-rate-${plan}`} className={labelClass}>
                            ₹ per student / month
                          </label>
                          <input
                            id={`plan-rate-${plan}`}
                            type="number"
                            min="0"
                            step="0.01"
                            value={formatPaise(billingSettings.planCatalog[plan]?.monthlyPerStudentPaise ?? null)}
                            onChange={(event) =>
                              setBillingSettings((current) => ({
                                ...current,
                                planCatalog: {
                                  ...current.planCatalog,
                                  [plan]: {
                                    ...current.planCatalog[plan],
                                    monthlyPerStudentPaise: parseRupeesToPaise(event.target.value),
                                  },
                                },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor={`plan-discount-${plan}`} className={labelClass}>
                            Yearly discount (%)
                          </label>
                          <input
                            id={`plan-discount-${plan}`}
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            value={billingSettings.planCatalog[plan]?.yearlyDiscountPercent ?? 0}
                            onChange={(event) =>
                              setBillingSettings((current) => ({
                                ...current,
                                planCatalog: {
                                  ...current.planCatalog,
                                  [plan]: {
                                    ...current.planCatalog[plan],
                                    yearlyDiscountPercent: Number(event.target.value),
                                  },
                                },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor={`plan-setup-${plan}`} className={labelClass}>
                            One-time setup fee (₹)
                          </label>
                          <input
                            id={`plan-setup-${plan}`}
                            type="number"
                            min="0"
                            step="0.01"
                            value={formatPaise(billingSettings.planCatalog[plan]?.setupFeePaise ?? null)}
                            onChange={(event) =>
                              setBillingSettings((current) => ({
                                ...current,
                                planCatalog: {
                                  ...current.planCatalog,
                                  [plan]: {
                                    ...current.planCatalog[plan],
                                    setupFeePaise: parseRupeesToPaise(event.target.value),
                                  },
                                },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </section>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Prices are drafts only. No automatic payments or billing emails are triggered.
                  </p>
                  <button
                    type="button"
                    disabled={savingBillingSettings}
                    onClick={() => void handleSaveBillingSettings()}
                    className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-500 disabled:opacity-50"
                  >
                    {savingBillingSettings ? 'Saving…' : 'Save subscription settings'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* SLIDE-OVER SCHOOL SUBSCRIPTION & HISTORY DRAWER */}
      {selectedSchool && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setSelectedSchoolId(null)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                  {selectedSchool.code}
                </p>
                <h2 className="truncate text-base font-bold text-slate-900 dark:text-white">
                  {selectedSchool.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSchoolId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label="Close drawer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {/* Quick ERP Access */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div>
                  <span className="text-[11px] font-semibold text-slate-500">Current status</span>
                  <div className="mt-1 flex items-center gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        selectedSchool.status === 'ACTIVE'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {selectedSchool.status}
                    </span>
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      {getAccessBadge(selectedSchool).label}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleEnterSchool(selectedSchool)}
                  className="shrink-0 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-500"
                >
                  Open ERP →
                </button>
              </div>

              {/* Plan Picker */}
              <div>
                <label htmlFor="drawer-plan" className={labelClass}>Subscription Plan</label>
                <select
                  id="drawer-plan"
                  disabled={busySchoolId === selectedSchool.id}
                  value={selectedSchool.plan}
                  onChange={(e) => void handlePlanChange(selectedSchool, e.target.value)}
                  className={inputClass}
                >
                  <option value="STANDARD">STANDARD</option>
                  <option value="PREMIUM">PREMIUM</option>
                  <option value="ENTERPRISE">ENTERPRISE</option>
                </select>
              </div>

              {/* Set Paid-Through Date */}
              <div className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Record Paid Access
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    aria-label="Billing period"
                    value={billingPeriods[selectedSchool.id] || selectedSchool.subscriptionPeriod || 'MONTHLY'}
                    onChange={(event) =>
                      setBillingPeriods((previous) => ({
                        ...previous,
                        [selectedSchool.id]: event.target.value as 'MONTHLY' | 'YEARLY',
                      }))
                    }
                    className={inputClass}
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="YEARLY">Yearly</option>
                  </select>
                  <input
                    aria-label="Paid through date"
                    type="date"
                    value={paidThroughDates[selectedSchool.id] || ''}
                    onChange={(event) =>
                      setPaidThroughDates((previous) => ({
                        ...previous,
                        [selectedSchool.id]: event.target.value,
                      }))
                    }
                    className={inputClass}
                  />
                </div>
                <button
                  type="button"
                  disabled={busySchoolId === selectedSchool.id}
                  onClick={() => void handleSetPaidThrough(selectedSchool)}
                  className="w-full rounded-xl bg-blue-600 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  Set paid date
                </button>
              </div>

              {/* Extend Trial */}
              {!(
                selectedSchool.subscriptionEndsAt &&
                new Date(selectedSchool.subscriptionEndsAt) > new Date()
              ) && (
                <div className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Extend Free Trial
                  </h3>
                  <input
                    aria-label="Trial end date"
                    type="date"
                    value={trialEndDates[selectedSchool.id] || ''}
                    onChange={(event) =>
                      setTrialEndDates((previous) => ({
                        ...previous,
                        [selectedSchool.id]: event.target.value,
                      }))
                    }
                    className={inputClass}
                  />
                  <button
                    type="button"
                    disabled={busySchoolId === selectedSchool.id}
                    onClick={() => void handleExtendTrial(selectedSchool)}
                    className="w-full rounded-xl border border-slate-300 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Extend trial
                  </button>
                </div>
              )}

              {/* Subscription History */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <History className="h-3.5 w-3.5" /> Subscription History
                  </h3>
                  <button
                    type="button"
                    onClick={() => void loadSubscriptionHistory(selectedSchool)}
                    className="text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Refresh
                  </button>
                </div>
                {loadingHistoryId === selectedSchool.id ? (
                  <p className="text-xs text-slate-500">Loading history...</p>
                ) : (subscriptionHistory[selectedSchool.id] ?? []).length === 0 ? (
                  <p className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    No subscription changes recorded yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {subscriptionHistory[selectedSchool.id].map((item, index) => (
                      <li
                        key={`${item.action}-${item.createdAt}-${index}`}
                        className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                      >
                        <p className="font-semibold capitalize text-slate-800 dark:text-slate-200">
                          {item.action.replaceAll('_', ' ').toLowerCase()}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {new Date(item.createdAt).toLocaleString()} · {item.actor.email}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Per-School Email / SMTP */}
              <SchoolEmailConfigCard
                schoolId={selectedSchool.id}
                schoolName={selectedSchool.name}
              />

              {/* Suspend / Activate */}
              <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 dark:border-rose-900 dark:bg-rose-950/30">
                <h3 className="text-xs font-bold text-rose-800 dark:text-rose-300">
                  {selectedSchool.status === 'ACTIVE' ? 'Suspend School Access' : 'Restore School Access'}
                </h3>
                <p className="mt-1 text-[11px] text-rose-700/80 dark:text-rose-300/80">
                  {selectedSchool.status === 'ACTIVE'
                    ? 'Suspending immediately blocks sign-in and active API heartbeats for this school.'
                    : 'Activating restores access for authorized users in this school.'}
                </p>
                <button
                  type="button"
                  disabled={busySchoolId === selectedSchool.id}
                  onClick={() => setConfirmSuspendId(selectedSchool.id)}
                  className={`mt-3 w-full rounded-xl border py-2 text-xs font-bold transition disabled:opacity-50 ${
                    selectedSchool.status === 'ACTIVE'
                      ? 'border-rose-300 bg-white text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300'
                      : 'border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300'
                  }`}
                >
                  {selectedSchool.status === 'ACTIVE' ? 'Suspend school' : 'Activate school'}
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      <ConfirmDialog
        open={confirmSuspendId !== null && selectedSchool !== null}
        variant={selectedSchool?.status === 'ACTIVE' ? 'danger' : 'warning'}
        loading={selectedSchool !== null && busySchoolId === selectedSchool.id}
        title={selectedSchool?.status === 'ACTIVE' ? 'Suspend School?' : 'Activate School?'}
        description={
          selectedSchool
            ? selectedSchool.status === 'ACTIVE'
              ? `Are you sure you want to suspend "${selectedSchool.name}"?`
              : `Are you sure you want to restore access for "${selectedSchool.name}"?`
            : ''
        }
        consequence={
          selectedSchool?.status === 'ACTIVE'
            ? 'All users in this school will be blocked from signing in and active sessions will stop working until reactivated.'
            : 'Authorized staff, teachers, and parents will regain access according to the school subscription dates.'
        }
        confirmLabel={selectedSchool?.status === 'ACTIVE' ? 'Suspend School' : 'Activate School'}
        onCancel={() => {
          if (busySchoolId === null) setConfirmSuspendId(null);
        }}
        onConfirm={() => {
          if (selectedSchool) return handleToggleStatus(selectedSchool);
        }}
      />
    </div>
  );
}
