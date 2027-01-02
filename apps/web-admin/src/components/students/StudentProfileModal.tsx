'use client';

import React, { useEffect, useState } from 'react';
import { fetchWithAuth } from '@/lib/api';
import { SquareButton, SquareInput, SquareSelect, SquareBadge } from '@/components/ui/SquarePrimitives';

interface GuardianLink {
  id: string;
  relation: string;
  isPrimaryGuardian: boolean;
  isFeeResponsible: boolean;
  guardianInfo?: {
    id: string;
    fullName: string;
    mobileNumber: string;
    email?: string | null;
    occupation?: string | null;
  } | null;
  guardian?: {
    email: string;
    name?: string | null;
    phone?: string | null;
  } | null;
}

interface EnrollmentRecord {
  id: string;
  admissionNo: string;
  enrollmentStatus: string;
  promotionStatus?: string | null;
  rollNumber?: string | null;
  enrollmentDate: string;
  academicYear?: { name: string } | null;
  schoolClass?: { name: string } | null;
  section?: { name: string } | null;
}

interface StudentProfileData {
  id: string;
  admissionNo: string;
  fullName: string;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  bloodGroup?: string | null;
  category?: string | null;
  rollNumber?: string | null;
  apaarId?: string | null;
  penNumber?: string | null;
  previousSchoolName?: string | null;
  previousClass?: string | null;
  addressLine1?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  medicalAlerts?: string | null;
  allergies?: string | null;
  chronicConditions?: string | null;
  emergencyInstructions?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  classSection: string;
  status: string;
  guardians: GuardianLink[];
  enrollments: EnrollmentRecord[];
}

export interface StudentProfileModalProps {
  studentId: string;
  onClose: () => void;
  onUpdated: () => void;
}

type ProfileTab = 'PERSONAL' | 'GUARDIANS' | 'HISTORY' | 'MEDICAL';

export function StudentProfileModal({ studentId, onClose, onUpdated }: StudentProfileModalProps) {
  const [activeTab, setActiveTab] = useState<ProfileTab>('PERSONAL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [profile, setProfile] = useState<StudentProfileData | null>(null);

  // Form states
  const [form, setForm] = useState<Record<string, string>>({});

  // Add guardian form state
  const [newGuardianName, setNewGuardianName] = useState('');
  const [newGuardianRelation, setNewGuardianRelation] = useState('FATHER');
  const [newGuardianMobile, setNewGuardianMobile] = useState('');
  const [newGuardianEmail, setNewGuardianEmail] = useState('');
  const [newGuardianOccupation, setNewGuardianOccupation] = useState('');
  const [addingGuardian, setAddingGuardian] = useState(false);

  const loadProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWithAuth<{ student: StudentProfileData }>(
        `/v1/school/students/${studentId}/profile`
      );
      const s = res.student;
      setProfile(s);
      setForm({
        firstName: s.firstName || '',
        middleName: s.middleName || '',
        lastName: s.lastName || '',
        dateOfBirth: s.dateOfBirth ? s.dateOfBirth.split('T')[0] : '',
        gender: s.gender || '',
        bloodGroup: s.bloodGroup || '',
        category: s.category || '',
        rollNumber: s.rollNumber || '',
        apaarId: s.apaarId || '',
        penNumber: s.penNumber || '',
        previousSchoolName: s.previousSchoolName || '',
        previousClass: s.previousClass || '',
        addressLine1: s.addressLine1 || '',
        city: s.city || '',
        state: s.state || '',
        pincode: s.pincode || '',
        medicalAlerts: s.medicalAlerts || '',
        allergies: s.allergies || '',
        chronicConditions: s.chronicConditions || '',
        emergencyInstructions: s.emergencyInstructions || '',
        emergencyContactName: s.emergencyContactName || '',
        emergencyContactPhone: s.emergencyContactPhone || '',
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load student profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [studentId]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await fetchWithAuth(`/v1/school/students/${studentId}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...form,
          dateOfBirth: form.dateOfBirth || null,
        }),
      });
      setSuccessMsg('Student profile updated and recorded in audit ledger.');
      await loadProfile();
      onUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save student profile');
    } finally {
      setSaving(false);
    }
  };

  const handleAddGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingGuardian(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await fetchWithAuth(`/v1/school/students/${studentId}/guardians`, {
        method: 'POST',
        body: JSON.stringify({
          fullName: newGuardianName,
          relation: newGuardianRelation,
          mobileNumber: newGuardianMobile,
          email: newGuardianEmail || undefined,
          occupation: newGuardianOccupation || undefined,
          isPrimaryGuardian: true,
        }),
      });
      setNewGuardianName('');
      setNewGuardianMobile('');
      setNewGuardianEmail('');
      setNewGuardianOccupation('');
      setSuccessMsg('Guardian linked successfully.');
      await loadProfile();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add guardian');
    } finally {
      setAddingGuardian(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-6 font-sans">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/40 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                {profile?.fullName || 'Student 360° Profile'}
              </h2>
              {profile && (
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                  {profile.admissionNo}
                </span>
              )}
              {profile && (
                <SquareBadge status={profile.status} variant={profile.status === 'ACTIVE' ? 'active' : 'danger'} />
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Class: {profile?.classSection || '...'} &bull; Restricted & Compliance Record
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition"
            aria-label="Close profile"
          >
            ✕
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex gap-2 overflow-x-auto shrink-0 bg-white dark:bg-slate-900">
          {(
            [
              { id: 'PERSONAL', label: 'Personal & Compliance' },
              { id: 'GUARDIANS', label: 'Family & Guardians' },
              { id: 'HISTORY', label: 'Enrollment History' },
              { id: 'MEDICAL', label: 'Medical & Emergency' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-2 text-xs font-bold border-b-2 whitespace-nowrap transition ${
                activeTab === tab.id
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-200">
              {successMsg}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">Loading student dossier...</div>
          ) : (
            <>
              {activeTab === 'PERSONAL' && (
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">First Name</label>
                      <SquareInput value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} required />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Middle Name</label>
                      <SquareInput value={form.middleName} onChange={(e) => setForm({ ...form, middleName: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Last Name</label>
                      <SquareInput value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Date of Birth</label>
                      <SquareInput type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Gender</label>
                      <SquareSelect
                        value={form.gender}
                        onChange={(e) => setForm({ ...form, gender: e.target.value })}
                        options={[
                          { label: 'Select', value: '' },
                          { label: 'Male', value: 'MALE' },
                          { label: 'Female', value: 'FEMALE' },
                          { label: 'Other', value: 'OTHER' },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Blood Group</label>
                      <SquareSelect
                        value={form.bloodGroup}
                        onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                        options={[
                          { label: 'Select', value: '' },
                          ...['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => ({ label: bg, value: bg })),
                        ]}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Category</label>
                      <SquareSelect
                        value={form.category}
                        onChange={(e) => setForm({ ...form, category: e.target.value })}
                        options={[
                          { label: 'Select', value: '' },
                          ...['GENERAL', 'OBC', 'SC', 'ST', 'EWS'].map((cat) => ({ label: cat, value: cat })),
                        ]}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Roll Number</label>
                      <SquareInput value={form.rollNumber} onChange={(e) => setForm({ ...form, rollNumber: e.target.value })} placeholder="e.g. 14" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">APAAR / ABC ID (12-digit)</label>
                      <SquareInput value={form.apaarId} onChange={(e) => setForm({ ...form, apaarId: e.target.value })} placeholder="12-digit APAAR ID" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">UDISE PEN Number</label>
                      <SquareInput value={form.penNumber} onChange={(e) => setForm({ ...form, penNumber: e.target.value })} placeholder="Permanent Education No." />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Address Line 1</label>
                      <SquareInput value={form.addressLine1} onChange={(e) => setForm({ ...form, addressLine1: e.target.value })} />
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
                      {saving ? 'Saving...' : 'Save Personal & Compliance Details'}
                    </SquareButton>
                  </div>
                </form>
              )}

              {activeTab === 'GUARDIANS' && (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Linked Family & Guardians ({profile?.guardians.length || 0})
                    </h3>
                    {profile?.guardians.length === 0 ? (
                      <p className="text-xs text-slate-500">No guardians recorded yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {profile?.guardians.map((g) => (
                          <div key={g.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-xs space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {g.guardianInfo?.fullName || g.guardian?.name || g.guardian?.email || 'Guardian'}
                              </span>
                              <SquareBadge status={g.relation} variant="info" />
                            </div>
                            <div className="text-slate-600 dark:text-slate-400">
                              Mobile: {g.guardianInfo?.mobileNumber || g.guardian?.phone || 'N/A'}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400">
                              Portal Email: {g.guardianInfo?.email || g.guardian?.email || 'No portal login'}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <form onSubmit={handleAddGuardian} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      + Add Parent / Guardian (Portal Email Optional)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <SquareInput placeholder="Full Name *" value={newGuardianName} onChange={(e) => setNewGuardianName(e.target.value)} required />
                      <SquareSelect
                        value={newGuardianRelation}
                        onChange={(e) => setNewGuardianRelation(e.target.value)}
                        options={[
                          { label: 'Father', value: 'FATHER' },
                          { label: 'Mother', value: 'MOTHER' },
                          { label: 'Legal Guardian', value: 'GUARDIAN' },
                        ]}
                      />
                      <SquareInput placeholder="Mobile Number *" value={newGuardianMobile} onChange={(e) => setNewGuardianMobile(e.target.value)} required />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <SquareInput type="email" placeholder="Portal Email (Optional — enables login)" value={newGuardianEmail} onChange={(e) => setNewGuardianEmail(e.target.value)} />
                      <SquareInput placeholder="Occupation (Optional)" value={newGuardianOccupation} onChange={(e) => setNewGuardianOccupation(e.target.value)} />
                    </div>
                    <div className="flex justify-end">
                      <SquareButton type="submit" variant="primary" size="sm" disabled={addingGuardian}>
                        {addingGuardian ? 'Linking...' : '+ Link Guardian'}
                      </SquareButton>
                    </div>
                  </form>
                </div>
              )}

              {activeTab === 'HISTORY' && (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Academic Enrollment History ({profile?.enrollments.length || 0})
                  </h3>
                  {profile?.enrollments.length === 0 ? (
                    <p className="text-xs text-slate-500">No historical enrollments recorded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {profile?.enrollments.map((en) => (
                        <div key={en.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {en.academicYear?.name || 'Academic Session'}
                            </span>
                            <span className="text-slate-500 ml-2">
                              &bull; {en.schoolClass?.name || ''} {en.section?.name ? `- ${en.section.name}` : ''}
                            </span>
                          </div>
                          <SquareBadge status={en.enrollmentStatus} variant={en.enrollmentStatus === 'ACTIVE' ? 'active' : 'info'} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'MEDICAL' && (
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200">
                    Restricted Medical & Safety Information — excluded from general roster exports.
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Medical Alerts</label>
                      <SquareInput value={form.medicalAlerts} onChange={(e) => setForm({ ...form, medicalAlerts: e.target.value })} placeholder="e.g. Inhaler required" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Known Allergies</label>
                      <SquareInput value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="e.g. Peanuts, Penicillin" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Emergency Contact Name</label>
                      <SquareInput value={form.emergencyContactName} onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Emergency Contact Phone</label>
                      <SquareInput value={form.emergencyContactPhone} onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })} />
                    </div>
                  </div>
                  <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                    <SquareButton type="submit" variant="primary" size="sm" disabled={saving}>
                      {saving ? 'Saving...' : 'Save Medical & Emergency Info'}
                    </SquareButton>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
