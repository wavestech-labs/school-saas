'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, setActiveSchoolId, getActiveRole } from '@/lib/api';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareInput } from '@/components/ui/SquarePrimitives';
import { IdCardSchoolInfo, IdCardTemplate } from '@/components/ui/IdCardTemplate';

interface ProfileData {
  id: string;
  email: string;
  name: string;
  phone: string;
  avatarUrl: string;
  isSaasAdmin: boolean;
  mustChangePassword?: boolean;
  role: string;
  memberCode: string;
  currentAcademicYear: string;
  linkedChildren: Array<{ fullName: string; admissionNo: string; classSection: string }>;
  school: IdCardSchoolInfo | null;
}

async function compressImageToDataUrl(file: File, maxDim = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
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

export default function PersonalProfilePage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Password Change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [passMsg, setPassMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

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

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'USER';
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        });

        const res = await fetchWithAuth<{ profile: ProfileData }>('/v1/profile');
        setProfile(res.profile);
        setName(res.profile.name || '');
        setPhone(res.profile.phone || '');
        setAvatarUrl(res.profile.avatarUrl || '');
      } catch {
        router.push('/login');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [router]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 320);
      setAvatarUrl(dataUrl);
      setProfileMsg(null);
    } catch (err: unknown) {
      setProfileMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to process image',
      });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      await fetchWithAuth('/v1/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, phone, avatarUrl: avatarUrl || null }),
      });
      setProfile((prev) => (prev ? { ...prev, name, phone, avatarUrl } : prev));
      window.dispatchEvent(new Event('school-branding-updated'));
      setProfileMsg({ type: 'success', text: 'Personal profile and photo saved.' });
    } catch (err: unknown) {
      setProfileMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update profile',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    if (newPassword.length < 12 || !/[a-z]/.test(newPassword) || !/[A-Z]/.test(newPassword) || !/\d/.test(newPassword) || !/[^A-Za-z0-9]/.test(newPassword)) {
      setPassMsg({ type: 'error', text: 'Use at least 12 characters, including uppercase, lowercase, a number, and a symbol.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassMsg({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    setChangingPass(true);
    try {
      const res = await fetchWithAuth<{ message: string }>('/v1/profile/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setPassMsg({
        type: 'success',
        text: `${res.message || 'Password updated.'} Redirecting to login for security...`,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        clearClientSession();
        router.push('/login');
      }, 1500);
    } catch (err: unknown) {
      setPassMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to change password',
      });
    } finally {
      setChangingPass(false);
    }
  };

  const cardType = profile?.isSaasAdmin
    ? 'SAAS_ADMIN'
    : profile?.role === 'PARENT'
    ? 'PARENT'
    : profile?.role === 'STUDENT'
    ? 'STUDENT'
    : 'STAFF';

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
        <div className="space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 no-print">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                My Personal Profile & Digital ID Card
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Manage your photo, contact details, password, and printable role ID card
              </p>
            </div>
          </div>

          {profile?.mustChangePassword && (
            <div className="bg-amber-50 dark:bg-amber-950/60 border border-amber-400 dark:border-amber-700 rounded-xl p-3 text-xs text-amber-900 dark:text-amber-200 font-medium no-print">
              Security Notice: You signed in with an administrator-issued temporary password. Please set your own permanent password below.
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">Loading profile...</div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left 2 Cols: Personal Info & Password */}
              <div className="lg:col-span-2 space-y-6 no-print">
                <SquareCard title="Personal Details & Profile Photo">
                  <form onSubmit={handleSaveProfile} className="space-y-4 pt-2">
                    {profileMsg && (
                      <div
                        className={`p-3 rounded-xl text-xs border ${
                          profileMsg.type === 'success'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                            : 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        {profileMsg.text}
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pb-2 border-b border-slate-100 dark:border-slate-800">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt="Profile Avatar"
                          className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-extrabold text-lg">
                          {(name || profile?.email || 'US').substring(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                          Upload Profile Photo (PNG / JPEG / WebP)
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleAvatarUpload}
                            className="text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
                          />
                          {avatarUrl && (
                            <button
                              type="button"
                              onClick={() => setAvatarUrl('')}
                              className="text-xs font-semibold text-rose-600 hover:text-rose-700 dark:text-rose-400"
                            >
                              Remove Photo
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Display Name
                        </label>
                        <SquareInput value={name} onChange={(e) => setName(e.target.value)} required />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Phone Number
                        </label>
                        <SquareInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 9876543210" />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                        <span className="text-[10px] font-bold text-slate-400 block uppercase">Email (Immutable)</span>
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate block">
                          {profile?.email}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                        <span className="text-[10px] font-bold text-slate-400 block uppercase">Assigned Role</span>
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                          {profile?.role.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                        <span className="text-[10px] font-bold text-slate-400 block uppercase">System ID</span>
                        <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400 block">
                          {profile?.memberCode}
                        </span>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <SquareButton type="submit" variant="primary" size="sm" disabled={savingProfile}>
                        {savingProfile ? 'Saving...' : 'Save Personal Profile'}
                      </SquareButton>
                    </div>
                  </form>
                </SquareCard>

                <SquareCard title="Security & Change Password">
                  <form onSubmit={handleChangePassword} className="space-y-4 pt-2">
                    {passMsg && (
                      <div
                        className={`p-3 rounded-xl text-xs border ${
                          passMsg.type === 'success'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                            : 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        {passMsg.text}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Current Password
                        </label>
                        <SquareInput
                          type="password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          New Password (min 8 chars)
                        </label>
                        <SquareInput
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Confirm New Password
                        </label>
                        <SquareInput
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <SquareButton type="submit" variant="outline" size="sm" disabled={changingPass}>
                        {changingPass ? 'Updating...' : 'Update Password'}
                      </SquareButton>
                    </div>
                  </form>
                </SquareCard>
              </div>

              {/* Right Col: Role-Templated Digital ID Card */}
              <div className="space-y-4 flex flex-col items-center">
                <div className="w-full flex items-center justify-between no-print">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    My Role ID Card
                  </span>
                  <SquareButton variant="primary" size="sm" onClick={() => window.print()}>
                    Print ID Card
                  </SquareButton>
                </div>

                {profile && (
                  <div className="print-id-card-wrapper">
                    <IdCardTemplate
                      school={
                        profile.school || {
                          name: 'Nivexa School ERP',
                        }
                      }
                      academicYear={profile.currentAcademicYear}
                      person={{
                        cardType,
                        fullName: name || profile.name,
                        code: profile.memberCode,
                        roleLabel: profile.role.replace(/_/g, ' '),
                        photoUrl: avatarUrl || profile.avatarUrl,
                        email: profile.email,
                        phone: phone || profile.phone || '-',
                        wards: profile.linkedChildren.map((c) => `${c.fullName} (${c.classSection})`),
                      }}
                    />
                  </div>
                )}
              </div>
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
          .print-id-card-wrapper {
            margin: 20px auto !important;
          }
        }
      `}</style>
    </>
  );
}
