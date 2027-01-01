'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail, Send, XCircle } from 'lucide-react';
import { fetchWithAuth } from '@/lib/api';

interface SchoolEmailConfigCardProps {
  schoolId: string;
  schoolName?: string;
  defaultEmail?: string | null;
}

const SMTP_PRESETS: Record<string, { label: string; host: string; port: number }> = {
  gmail: { label: 'Gmail / Google Workspace (Free App Password)', host: 'smtp.gmail.com', port: 587 },
  brevo: { label: 'Brevo (Free 300/day)', host: 'smtp-relay.brevo.com', port: 587 },
  zoho: { label: 'Zoho Mail', host: 'smtp.zoho.in', port: 587 },
  custom: { label: 'Custom SMTP', host: '', port: 587 },
};

export function SchoolEmailConfigCard({ schoolId, schoolName, defaultEmail }: SchoolEmailConfigCardProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [encryptionReady, setEncryptionReady] = useState(true);
  const [hasPassword, setHasPassword] = useState(false);

  const [enabled, setEnabled] = useState(false);
  const [preset, setPreset] = useState('gmail');
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUser, setSmtpUser] = useState(defaultEmail || '');
  const [smtpPass, setSmtpPass] = useState('');
  const [fromName, setFromName] = useState(schoolName || '');
  const [fromEmail, setFromEmail] = useState(defaultEmail || '');
  const [replyToEmail, setReplyToEmail] = useState(defaultEmail || '');
  const [notifyPasswordReset, setNotifyPasswordReset] = useState(true);
  const [notifyFeeReceipt, setNotifyFeeReceipt] = useState(true);
  const [notifyAbsentAlert, setNotifyAbsentAlert] = useState(false);
  const [testRecipient, setTestRecipient] = useState(defaultEmail || '');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setFeedback(null);
      try {
        const res = await fetchWithAuth<{
          encryptionReady: boolean;
          config: {
            enabled: boolean;
            smtpHost: string;
            smtpPort: number;
            smtpUser: string;
            hasPassword: boolean;
            fromName: string;
            fromEmail: string;
            replyToEmail: string | null;
            notifyPasswordReset: boolean;
            notifyFeeReceipt: boolean;
            notifyAbsentAlert: boolean;
          } | null;
          school: { name: string; email: string | null };
        }>(`/v1/admin/schools/${schoolId}/email-config`);
        if (!active) return;
        setEncryptionReady(res.encryptionReady);
        if (res.config) {
          setEnabled(res.config.enabled);
          setSmtpHost(res.config.smtpHost);
          setSmtpPort(res.config.smtpPort);
          setSmtpUser(res.config.smtpUser);
          setHasPassword(res.config.hasPassword);
          setFromName(res.config.fromName);
          setFromEmail(res.config.fromEmail);
          setReplyToEmail(res.config.replyToEmail || '');
          setNotifyPasswordReset(res.config.notifyPasswordReset);
          setNotifyFeeReceipt(res.config.notifyFeeReceipt);
          setNotifyAbsentAlert(res.config.notifyAbsentAlert);
          setTestRecipient(res.config.fromEmail);
        } else {
          setFromName(res.school.name || schoolName || '');
          setFromEmail(res.school.email || defaultEmail || '');
          setSmtpUser(res.school.email || defaultEmail || '');
          setReplyToEmail(res.school.email || defaultEmail || '');
          setTestRecipient(res.school.email || defaultEmail || '');
        }
      } catch (err) {
        if (active) setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Failed to load email settings.' });
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [schoolId, schoolName, defaultEmail]);

  const handlePresetChange = (key: string) => {
    setPreset(key);
    if (SMTP_PRESETS[key] && key !== 'custom') {
      setSmtpHost(SMTP_PRESETS[key].host);
      setSmtpPort(SMTP_PRESETS[key].port);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await fetchWithAuth(`/v1/admin/schools/${schoolId}/email-config`, {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          smtpHost,
          smtpPort: Number(smtpPort),
          smtpUser,
          smtpPass: smtpPass || undefined,
          fromName,
          fromEmail,
          replyToEmail: replyToEmail || null,
          notifyPasswordReset,
          notifyFeeReceipt,
          notifyAbsentAlert,
        }),
      });
      setHasPassword(true);
      setSmtpPass('');
      setFeedback({ ok: true, text: 'School email settings saved securely.' });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Failed to save email settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      await fetchWithAuth(`/v1/admin/schools/${schoolId}/email-config/test`, {
        method: 'POST',
        body: JSON.stringify({ to: testRecipient }),
      });
      setFeedback({ ok: true, text: `Test email sent to ${testRecipient}.` });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Test email failed.' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
            <Mail className="h-4 w-4" />
          </span>
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">School Email (Custom SMTP)</h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Use the school&apos;s own Gmail App Password or free Brevo SMTP (₹0/month). Password is encrypted at rest.
            </p>
          </div>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4 rounded" />
          Enabled
        </label>
      </div>

      {!encryptionReady && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Server env <code>EMAIL_CONFIG_ENCRYPTION_KEY</code> is not set yet. Set it on Vercel before saving SMTP credentials.
        </div>
      )}

      {loading ? (
        <div className="text-xs text-slate-500">Loading email settings…</div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block space-y-1 text-xs sm:col-span-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Provider Preset</span>
              <select
                value={preset}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {Object.entries(SMTP_PRESETS).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">SMTP Port</span>
              <input
                type="number"
                value={smtpPort}
                onChange={(e) => setSmtpPort(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">SMTP Host</span>
              <input
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.gmail.com"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">SMTP Username / Email</span>
              <input
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder="school@gmail.com"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                App Password / SMTP Key {hasPassword ? '(saved — leave blank to keep)' : '*'}
              </span>
              <input
                type="password"
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder={hasPassword ? '••••••••••••' : 'Paste App Password'}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">From Name</span>
              <input
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="ABC Public School"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">From Email</span>
              <input
                value={fromEmail}
                onChange={(e) => setFromEmail(e.target.value)}
                placeholder="office@school.edu.in"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Reply-To Email</span>
              <input
                value={replyToEmail}
                onChange={(e) => setReplyToEmail(e.target.value)}
                placeholder="principal@school.edu.in"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={notifyPasswordReset} onChange={(e) => setNotifyPasswordReset(e.target.checked)} />
              Password Reset
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={notifyFeeReceipt} onChange={(e) => setNotifyFeeReceipt(e.target.checked)} />
              Fee Receipt
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={notifyAbsentAlert} onChange={(e) => setNotifyAbsentAlert(e.target.checked)} />
              Absent Alert
            </label>
          </div>

          {feedback && (
            <div className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${feedback.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'}`}>
              {feedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 gap-2">
              <input
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="Test recipient email"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="button"
                disabled={testing || !testRecipient}
                onClick={handleSendTest}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Send className="h-3.5 w-3.5" />
                {testing ? 'Sending…' : 'Send Test'}
              </button>
            </div>
            <button
              type="button"
              disabled={saving || !encryptionReady}
              onClick={handleSave}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-500 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Email Settings'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
