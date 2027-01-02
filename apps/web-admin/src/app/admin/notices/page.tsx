'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Megaphone, Trash2, ExternalLink } from 'lucide-react';
import { clearClientSession, fetchWithAuth, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { buildWhatsAppShareUrl } from '@/lib/whatsapp';

interface NoticeItem {
  id: string;
  title: string;
  body: string;
  audience: 'ALL' | 'PARENTS' | 'STAFF';
  priority: 'HIGH' | 'NORMAL' | 'LOW';
  publishedAt: string;
}

export default function SchoolNoticesPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'ALL' | 'PARENTS' | 'STAFF'>('ALL');
  const [priority, setPriority] = useState<'HIGH' | 'NORMAL' | 'LOW'>('NORMAL');
  const [error, setError] = useState<string | null>(null);

  const loadNotices = useCallback(async () => {
    try {
      const res = await fetchWithAuth<{ notices: NoticeItem[] }>('/v1/school/notices');
      setNotices(res.notices || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notices.');
    }
  }, []);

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
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role: getActiveRole() || verifyRes.memberships[0]?.role || 'SCHOOL_ADMIN',
          memberships: verifyRes.memberships,
        });
        await loadNotices();
      } catch {
        router.push('/login');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router, loadNotices]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await fetchWithAuth('/v1/school/notices', {
        method: 'POST',
        body: JSON.stringify({ title, body, audience, priority }),
      });
      setTitle('');
      setBody('');
      await loadNotices();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish notice.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await fetchWithAuth(`/v1/school/notices/${id}`, { method: 'DELETE' });
      setNotices((prev) => prev.filter((n) => n.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete notice.');
    }
  };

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
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
            <Megaphone className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Notice Board & Circulars</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Publish school announcements and share them directly to WhatsApp groups at ₹0 cost.
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handlePublish} className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Notice title (e.g. Winter Vacation Schedule)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write the announcement details…"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as 'ALL' | 'PARENTS' | 'STAFF')}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="ALL">All (Parents & Staff)</option>
                <option value="PARENTS">Parents Only</option>
                <option value="STAFF">Staff Only</option>
              </select>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'HIGH' | 'NORMAL' | 'LOW')}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="NORMAL">Normal Priority</option>
                <option value="HIGH">High Priority</option>
                <option value="LOW">Low Priority</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={saving || !title.trim() || !body.trim()}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {saving ? 'Publishing…' : 'Publish Notice'}
            </button>
          </div>
        </form>

        <div className="space-y-3">
          {loading ? (
            <div className="text-xs text-slate-500">Loading notices…</div>
          ) : notices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
              No notices published yet.
            </div>
          ) : (
            notices.map((n) => {
              const waText = `*${session?.schoolName || 'School Notice'}*\n*${n.title}*\n\n${n.body}`;
              return (
                <div key={n.id} className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</h3>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {n.audience}
                        </span>
                        {n.priority === 'HIGH' && (
                          <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                            HIGH
                          </span>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
                      <span className="mt-1 block text-[10px] text-slate-400">
                        {new Date(n.publishedAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <a
                        href={buildWhatsAppShareUrl(waText)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      >
                        <ExternalLink className="h-3 w-3" /> WA Share
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDelete(n.id)}
                        className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
                        title="Delete notice"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </SquareLayout>
  );
}
