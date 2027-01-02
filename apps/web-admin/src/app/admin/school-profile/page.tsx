'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareInput, SquareSelect } from '@/components/ui/SquarePrimitives';
import { SchoolEmailConfigCard } from '@/components/SchoolEmailConfigCard';

interface SchoolProfileData {
  id: string;
  code: string;
  name: string;
  legalName?: string | null;
  shortName?: string | null;
  schoolType?: string | null;
  affiliationBoard?: string | null;
  affiliationNumber?: string | null;
  recognitionNumber?: string | null;
  udiseCode?: string | null;
  establishmentYear?: number | null;
  email?: string | null;
  phone?: string | null;
  alternatePhone?: string | null;
  website?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pincode?: string | null;
  logoUrl?: string | null;
  primaryColor?: string | null;
}

async function compressLogoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, 320 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unsupported'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function SchoolProfilePage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [form, setForm] = useState({
    name: '',
    legalName: '',
    shortName: '',
    schoolType: 'PRIVATE',
    affiliationBoard: '',
    affiliationNumber: '',
    recognitionNumber: '',
    udiseCode: '',
    establishmentYear: '',
    email: '',
    phone: '',
    website: '',
    addressLine1: '',
    city: '',
    state: '',
    pincode: '',
    logoUrl: '',
    primaryColor: '#1d4ed8',
  });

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

        const res = await fetchWithAuth<{ school: SchoolProfileData }>('/v1/school/profile');
        const s = res.school;
        if (s) {
          setForm({
            name: s.name || '',
            legalName: s.legalName || '',
            shortName: s.shortName || '',
            schoolType: s.schoolType || 'PRIVATE',
            affiliationBoard: s.affiliationBoard || '',
            affiliationNumber: s.affiliationNumber || '',
            recognitionNumber: s.recognitionNumber || '',
            udiseCode: s.udiseCode || '',
            establishmentYear: s.establishmentYear ? String(s.establishmentYear) : '',
            email: s.email || '',
            phone: s.phone || '',
            website: s.website || '',
            addressLine1: s.addressLine1 || '',
            city: s.city || '',
            state: s.state || '',
            pincode: s.pincode || '',
            logoUrl: s.logoUrl || '',
            primaryColor: s.primaryColor || '#1d4ed8',
          });
        }
      } catch {
        router.push('/login');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [router]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressLogoToDataUrl(file);
      setForm((prev) => ({ ...prev, logoUrl: dataUrl }));
      setMsg(null);
    } catch (err: unknown) {
      setMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to process logo',
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await fetchWithAuth('/v1/school/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          ...form,
          establishmentYear: form.establishmentYear ? Number(form.establishmentYear) : null,
        }),
      });
      window.dispatchEvent(new Event('school-branding-updated'));
      setMsg({
        type: 'success',
        text: 'School profile & print branding saved. Header, Sidebar, Receipts, Report Cards & ID Cards now use these details.',
      });
    } catch (err: unknown) {
      setMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save school profile',
      });
    } finally {
      setSaving(false);
    }
  };

  const fullAddress = [form.addressLine1, form.city, form.state, form.pincode].filter(Boolean).join(', ');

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
      <div className="space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h1 className="text-base font-bold uppercase tracking-wider text-slate-900 dark:text-white">
              School Profile & Official Print Branding
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure school logo, affiliation details, and address used on Fee Receipts, Report Cards & ID Cards
            </p>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">Loading school profile...</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <SquareCard title="Institution Identity, Affiliation & Contact">
                <form onSubmit={handleSave} className="space-y-4 pt-2">
                  {msg && (
                    <div
                      className={`p-3 rounded-xl text-xs border ${
                        msg.type === 'success'
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                          : 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      {msg.text}
                    </div>
                  )}

                  {/* Logo Upload */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pb-3 border-b border-slate-100 dark:border-slate-800">
                    {form.logoUrl ? (
                      <img
                        src={form.logoUrl}
                        alt="School Logo"
                        className="w-16 h-16 rounded-2xl object-contain bg-white border border-slate-200 p-1"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs font-extrabold text-slate-500">
                        NO LOGO
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Upload School Logo (PNG / JPEG / WebP)
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleLogoUpload}
                          className="text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
                        />
                        {form.logoUrl && (
                          <button
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, logoUrl: '' }))}
                            className="text-xs font-semibold text-rose-600 hover:text-rose-700 dark:text-rose-400"
                          >
                            Remove Logo
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Official School Name *
                      </label>
                      <SquareInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Legal / Trust Name
                      </label>
                      <SquareInput value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} placeholder="e.g. Vidya Bharati Trust" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Board</label>
                      <SquareSelect
                        value={form.affiliationBoard}
                        onChange={(e) => setForm({ ...form, affiliationBoard: e.target.value })}
                        options={[
                          { label: 'Select Board', value: '' },
                          { label: 'CBSE', value: 'CBSE' },
                          { label: 'ICSE / ISC', value: 'ICSE' },
                          { label: 'State Board', value: 'STATE_BOARD' },
                          { label: 'IB / Cambridge', value: 'IB' },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Affiliation No.</label>
                      <SquareInput value={form.affiliationNumber} onChange={(e) => setForm({ ...form, affiliationNumber: e.target.value })} placeholder="e.g. 1030456" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">UDISE+ Code</label>
                      <SquareInput value={form.udiseCode} onChange={(e) => setForm({ ...form, udiseCode: e.target.value })} placeholder="11-digit UDISE" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Est. Year</label>
                      <SquareInput type="number" value={form.establishmentYear} onChange={(e) => setForm({ ...form, establishmentYear: e.target.value })} placeholder="e.g. 1998" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Official Phone</label>
                      <SquareInput value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="e.g. +91-755-2400100" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Official Email</label>
                      <SquareInput type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="info@school.edu.in" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Website</label>
                      <SquareInput value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://school.edu.in" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Street / Campus Address</label>
                      <SquareInput value={form.addressLine1} onChange={(e) => setForm({ ...form, addressLine1: e.target.value })} placeholder="e.g. Civil Lines, Sector 4" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">City</label>
                        <SquareInput value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">State</label>
                        <SquareInput value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Pincode</label>
                        <SquareInput value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                    <SquareButton type="submit" variant="primary" size="sm" disabled={saving}>
                      {saving ? 'Saving...' : 'Save School Profile & Branding'}
                    </SquareButton>
                  </div>
                </form>
              </SquareCard>
            </div>

            {/* Right Col: Live Official Print Letterhead Preview */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Live Official Print Header Preview
              </h3>
              <div className="rounded-2xl bg-white text-slate-900 border border-slate-300 p-5 shadow-sm space-y-3">
                <div className="flex items-center gap-3 border-b-2 border-slate-900 pb-3">
                  {form.logoUrl ? (
                    <img src={form.logoUrl} alt="Logo" className="w-12 h-12 object-contain shrink-0" />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-300 flex items-center justify-center font-bold text-xs text-slate-500 shrink-0">
                      LOGO
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold uppercase tracking-tight leading-tight">
                      {form.name || 'School Name'}
                    </div>
                    {fullAddress && <div className="text-[11px] text-slate-600 mt-0.5">{fullAddress}</div>}
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      {[
                        form.affiliationBoard ? `${form.affiliationBoard} Affiliated` : '',
                        form.affiliationNumber ? `Aff No: ${form.affiliationNumber}` : '',
                        form.udiseCode ? `UDISE: ${form.udiseCode}` : '',
                      ]
                        .filter(Boolean)
                        .join(' | ') || 'Affiliation & UDISE details appear here'}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 text-center italic">
                  This letterhead automatically prints on Fee Receipts, CBSE Report Cards, Transfer Certificates, and ID Cards.
                </div>
              </div>
            </div>
          </div>
        )}

        {session?.schoolId && session.isSaasAdmin && (
          <SchoolEmailConfigCard
            schoolId={session.schoolId}
            schoolName={form.name || session.schoolName}
            defaultEmail={form.email || null}
          />
        )}
      </div>
    </SquareLayout>
  );
}
