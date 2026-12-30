'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { SquareLayout } from '@/components/ui/SquareLayout';
import { UserSession } from '@/components/ui/SquareHeader';
import { SquareCard, SquareButton, SquareBadge, SquareInput, SquareSelect } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface StaffMember {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  isActive: boolean;
  mustChangePassword?: boolean;
  classTeacherOf?: { sectionId: string; className: string; sectionName: string } | null;
  subjectAssignments?: Array<{ id: string; className: string; subjectName: string }>;
  joinedAt: string;
}

interface CredentialsPayload {
  email: string;
  temporaryPassword: string | null;
  existingAccount?: boolean;
  loginUrl: string;
  emailSent: boolean;
  emailReason?: string;
}

function generateSecureTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let out = 'Nvx@';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

const ROLE_OPTIONS = [
  { label: 'TEACHER (Roll-Call & Homework)', value: 'TEACHER' },
  { label: 'CLASS_TEACHER (Class Master & Attendance)', value: 'CLASS_TEACHER' },
  { label: 'PRINCIPAL (Executive Academic Oversight)', value: 'PRINCIPAL' },
  { label: 'VICE_PRINCIPAL (Operational Discipline)', value: 'VICE_PRINCIPAL' },
  { label: 'SCHOOL_ADMIN (Admissions & Master Data)', value: 'SCHOOL_ADMIN' },
  { label: 'ACCOUNTANT (Cashier & Fee Billing)', value: 'ACCOUNTANT' },
  { label: 'ACADEMIC_COORDINATOR (Curriculum)', value: 'ACADEMIC_COORDINATOR' },
  { label: 'EXAM_CONTROLLER (Grading Schemes)', value: 'EXAM_CONTROLLER' },
  { label: 'ADMISSION_OFFICER (Student Onboarding)', value: 'ADMISSION_OFFICER' },
];

export default function StaffDirectoryPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [onlyFreeTeachers, setOnlyFreeTeachers] = useState(false);

  // Onboard form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState(() => generateSecureTempPassword());
  const [newRole, setNewRole] = useState('TEACHER');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [sharedCredentials, setSharedCredentials] = useState<CredentialsPayload | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [confirmSensitiveEdit, setConfirmSensitiveEdit] = useState<{
    deactivating: boolean;
    resettingPassword: boolean;
  } | null>(null);

  // Edit / Reset Password modal state
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState('TEACHER');
  const [editActive, setEditActive] = useState(true);
  const [editResetPassword, setEditResetPassword] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadStaff = async () => {
    setLoading(true);
    try {
      const res = await fetchWithAuth<{ staff: StaffMember[] }>('/v1/school/staff');
      setStaff(res.staff || []);
    } catch (err: unknown) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;

    setSubmitting(true);
    setMsg(null);
    try {
      const res = await fetchWithAuth<{ credentials?: CredentialsPayload }>('/v1/school/staff', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim() || undefined,
          email: newEmail.trim(),
          phone: newPhone.trim() || undefined,
          password: newPassword,
          role: newRole,
        }),
      });

      setMsg({ type: 'success', text: `Staff member ${newEmail} onboarded as ${newRole}.` });
      if (res.credentials) {
        setCopiedCreds(false);
        setSharedCredentials(res.credentials);
      }
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword(generateSecureTempPassword());
      loadStaff();
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Onboarding failed';
      setMsg({ type: 'error', text: errorMsg });
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (member: StaffMember) => {
    setEditingStaff(member);
    setEditName(member.name || '');
    setEditPhone(member.phone || '');
    setEditRole(member.role);
    setEditActive(member.isActive);
    setEditResetPassword('');
  };

  const performSaveEdit = async () => {
    if (!editingStaff) return;
    setSavingEdit(true);
    setMsg(null);
    try {
      const res = await fetchWithAuth<{ credentials?: CredentialsPayload | null }>(`/v1/school/staff/${editingStaff.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          phone: editPhone.trim() || null,
          role: editRole,
          isActive: editActive,
          newPassword: editResetPassword.trim() || undefined,
        }),
      });
      setMsg({
        type: 'success',
        text: `Updated ${editingStaff.email}${editResetPassword.trim() ? ' (password reset & active sessions revoked)' : ''}.`,
      });
      if (res.credentials) {
        setCopiedCreds(false);
        setSharedCredentials(res.credentials);
      }
      setConfirmSensitiveEdit(null);
      setEditingStaff(null);
      await loadStaff();
    } catch (err: unknown) {
      setConfirmSensitiveEdit(null);
      setMsg({ type: 'error', text: err instanceof Error ? err.message : 'Unable to update staff member. Please try again.' });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    const deactivating = editingStaff.isActive && !editActive;
    const resettingPassword = editResetPassword.trim().length > 0;
    if (deactivating || resettingPassword) {
      setConfirmSensitiveEdit({ deactivating, resettingPassword });
      return;
    }
    await performSaveEdit();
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

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'SCHOOL_ADMIN';
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        });

        await loadStaff();
      } catch (err: unknown) {
        console.error(err);
        router.push('/login');
      }
    }
    init();
  }, [router]);

  const filteredStaff = staff.filter((s) => {
    if (roleFilter !== 'ALL' && s.role !== roleFilter) return false;
    if (onlyFreeTeachers) {
      const isTeacherRole = s.role === 'TEACHER' || s.role === 'CLASS_TEACHER';
      const isFree = !s.classTeacherOf && (s.subjectAssignments?.length || 0) === 0;
      if (!isTeacherRole || !isFree) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const columns: Column<StaffMember>[] = [
    {
      header: 'Staff Member',
      cell: (row) => (
        <div>
          <div className="font-bold text-slate-900 dark:text-white">{row.name}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.email}</div>
        </div>
      ),
    },
    {
      header: 'Phone',
      cell: (row) => <span className="text-xs font-mono text-slate-600 dark:text-slate-300">{row.phone || '—'}</span>,
      className: 'w-32',
    },
    {
      header: 'Assigned Role',
      cell: (row) => <SquareBadge status={row.role} variant="info" />,
      className: 'w-40',
    },
    {
      header: 'Class / Subject Load',
      cell: (row) => {
        const subCount = row.subjectAssignments?.length || 0;
        if (!row.classTeacherOf && subCount === 0) {
          return <SquareBadge status="FREE / AVAILABLE" variant="active" />;
        }
        return (
          <div className="space-y-0.5 text-[11px]">
            {row.classTeacherOf && (
              <div className="font-bold text-blue-700 dark:text-blue-400">
                Class Teacher: {row.classTeacherOf.className} - {row.classTeacherOf.sectionName}
              </div>
            )}
            {subCount > 0 && (
              <div className="text-slate-600 dark:text-slate-300">
                {subCount} subject{subCount > 1 ? 's' : ''} assigned
              </div>
            )}
          </div>
        );
      },
      className: 'w-48',
    },
    {
      header: 'Status',
      cell: (row) => (
        <SquareBadge
          status={row.isActive ? 'ACTIVE' : 'DEACTIVATED'}
          variant={row.isActive ? 'active' : 'danger'}
        />
      ),
      className: 'w-28',
    },
    {
      header: 'Actions',
      cell: (row) => (
        <SquareButton variant="outline" size="sm" onClick={() => openEditModal(row)}>
          Edit / Manage
        </SquareButton>
      ),
      className: 'w-28 text-right',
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
                Faculty & Staff Administration
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Authorized Personnel Roster // {staff.length} staff members registered
              </p>
            </div>
            <div className="flex gap-2">
              <SquareButton
                variant="outline"
                size="sm"
                onClick={() =>
                  downloadCsv(
                    'staff-roster.csv',
                    ['Name', 'Email', 'Phone', 'Role', 'Status', 'Joined Date'],
                    filteredStaff.map((s) => [
                      s.name,
                      s.email,
                      s.phone || '',
                      s.role,
                      s.isActive ? 'ACTIVE' : 'DEACTIVATED',
                      s.joinedAt.split('T')[0],
                    ])
                  )
                }
                disabled={filteredStaff.length === 0}
              >
                Export CSV
              </SquareButton>
              <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/staff/import')}>
                + Bulk CSV Staff Onboarding
              </SquareButton>
              <SquareButton variant="outline" size="sm" onClick={() => router.push('/admin/staff/mapping')}>
                Faculty Subject Mapping →
              </SquareButton>
            </div>
          </div>

          {msg && (
            <div
              className={`p-3 text-xs border flex justify-between items-center ${
                msg.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-600 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/80 border-red-600 text-red-800 dark:text-red-200'
              }`}
            >
              <span>{msg.text}</span>
              <button onClick={() => setMsg(null)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white">✕</button>
            </div>
          )}

          {/* Onboard Form */}
          <SquareCard title="Onboard New Faculty / Personnel Member">
            <form onSubmit={handleOnboard} className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3 items-end pt-2">
              <SquareInput
                label="Full Name"
                type="text"
                placeholder="e.g. Rajesh Kumar"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />

              <SquareInput
                label="Official Email"
                type="email"
                placeholder="teacher@school.org"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                required
              />

              <SquareInput
                label="Phone"
                type="tel"
                placeholder="+91 9876543210"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
              />

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Temp Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateSecureTempPassword())}
                    className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Auto-Generate
                  </button>
                </div>
                <SquareInput
                  type="text"
                  placeholder="••••••••••••"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>

              <SquareSelect
                label="Operational Role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                options={ROLE_OPTIONS}
              />

              <SquareButton type="submit" variant="primary" size="md" disabled={submitting}>
                {submitting ? 'ONBOARDING...' : '+ ONBOARD STAFF'}
              </SquareButton>
            </form>
          </SquareCard>

          {/* Search & Role Filter */}
          <div className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="w-full sm:w-72">
              <SquareInput
                label="Search Staff"
                placeholder="Name, email, or phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="w-full sm:w-64">
              <SquareSelect
                label="Filter by Role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                options={[{ label: 'ALL ROLES', value: 'ALL' }, ...ROLE_OPTIONS]}
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyFreeTeachers}
                onChange={(e) => setOnlyFreeTeachers(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              Show Only Free / Unassigned Teachers
            </label>
          </div>

          <SquareTable
            columns={columns}
            data={filteredStaff}
            keyExtractor={(item) => item.id}
            isLoading={loading}
            emptyMessage="No staff members match the current filter."
          />

          {editingStaff && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 w-full max-w-md shadow-2xl rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    Manage Staff Member
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingStaff(null)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white font-bold text-sm"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleSaveEdit} className="space-y-3">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {editingStaff.email}
                  </div>
                  <SquareInput
                    label="Full Name"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                  <SquareInput
                    label="Phone"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+91 ..."
                  />
                  <SquareSelect
                    label="Operational Role"
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    options={ROLE_OPTIONS}
                  />
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                        Reset Password (Optional, min 8 chars)
                      </label>
                      <button
                        type="button"
                        onClick={() => setEditResetPassword(generateSecureTempPassword())}
                        className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Auto-Generate
                      </button>
                    </div>
                    <SquareInput
                      type="text"
                      value={editResetPassword}
                      onChange={(e) => setEditResetPassword(e.target.value)}
                      placeholder="Leave blank to keep existing password"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editActive}
                      onChange={(e) => setEditActive(e.target.checked)}
                      className="w-4 h-4 accent-blue-600"
                    />
                    Account Active (uncheck to suspend & revoke sessions)
                  </label>
                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <SquareButton type="button" variant="outline" size="sm" onClick={() => setEditingStaff(null)}>
                      Cancel
                    </SquareButton>
                    <SquareButton type="submit" variant="primary" size="sm" disabled={savingEdit}>
                      {savingEdit ? 'Saving...' : 'Save Changes'}
                    </SquareButton>
                  </div>
                </form>
              </div>
            </div>
          )}

          {sharedCredentials && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 w-full max-w-md shadow-2xl rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Share Staff Login Credentials
                  </span>
                  <button
                    type="button"
                    onClick={() => setSharedCredentials(null)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white font-bold text-sm"
                  >
                    ✕
                  </button>
                </div>

                <div
                  className={`p-2.5 rounded-lg text-xs border ${
                    sharedCredentials.emailSent
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {sharedCredentials.emailSent
                    ? `Welcome/Reset email sent to ${sharedCredentials.email} via SMTP.`
                    : 'SMTP email is not configured on this server — copy or send these credentials directly.'}
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-1.5 text-xs font-mono">
                  <div>
                    <span className="text-slate-500">Login URL:</span>{' '}
                    <strong className="text-slate-900 dark:text-white">{sharedCredentials.loginUrl}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Email:</span>{' '}
                    <strong className="text-slate-900 dark:text-white">{sharedCredentials.email}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Temporary Password:</span>{' '}
                    <strong className="text-blue-700 dark:text-blue-400">
                      {sharedCredentials.temporaryPassword || '(Existing account password retained)'}
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <a
                    href={`mailto:${encodeURIComponent(sharedCredentials.email)}?subject=${encodeURIComponent(
                      'Your School ERP Login Credentials'
                    )}&body=${encodeURIComponent(
                      `Login URL: ${sharedCredentials.loginUrl}\nEmail: ${sharedCredentials.email}\nTemporary Password: ${
                        sharedCredentials.temporaryPassword || '(Your existing password)'
                      }\n\nPlease change your password after signing in.`
                    )}`}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Open Email App
                  </a>
                  <SquareButton
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const text = `School ERP Login\nURL: ${sharedCredentials.loginUrl}\nEmail: ${
                        sharedCredentials.email
                      }\nPassword: ${sharedCredentials.temporaryPassword || '(Existing password)'}`;
                      navigator.clipboard?.writeText(text).catch(() => {});
                      setCopiedCreds(true);
                    }}
                  >
                    {copiedCreds ? 'Copied ✓' : 'Copy Credentials'}
                  </SquareButton>
                </div>
              </div>
            </div>
          )}
        </div>
        <ConfirmDialog
          open={confirmSensitiveEdit !== null && editingStaff !== null}
          variant={confirmSensitiveEdit?.deactivating ? 'danger' : 'warning'}
          loading={savingEdit}
          title={
            confirmSensitiveEdit?.deactivating
              ? 'Deactivate Staff Account?'
              : 'Reset Staff Password?'
          }
          description={
            confirmSensitiveEdit?.deactivating && confirmSensitiveEdit?.resettingPassword
              ? `Save changes for ${editingStaff?.name || editingStaff?.email}, deactivate their account, and reset their password?`
              : confirmSensitiveEdit?.deactivating
                ? `Deactivate ${editingStaff?.name || editingStaff?.email}? They will lose access immediately.`
                : `Reset the password for ${editingStaff?.name || editingStaff?.email}?`
          }
          consequence="All active sessions for this user will be revoked immediately."
          confirmLabel={confirmSensitiveEdit?.deactivating ? 'Deactivate & Save' : 'Reset Password & Save'}
          onCancel={() => {
            if (!savingEdit) setConfirmSensitiveEdit(null);
          }}
          onConfirm={performSaveEdit}
        />
      </SquareLayout>
    );
  }
