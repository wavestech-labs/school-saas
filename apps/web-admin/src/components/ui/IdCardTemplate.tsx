'use client';

import React from 'react';

export interface IdCardSchoolInfo {
  name: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  affiliationBoard?: string | null;
  affiliationNumber?: string | null;
  udiseCode?: string | null;
  phone?: string | null;
  addressLine1?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
}

export interface IdCardPersonInfo {
  cardType: 'STUDENT' | 'STAFF' | 'PARENT' | 'SAAS_ADMIN';
  fullName: string;
  code: string;
  roleLabel: string;
  photoUrl?: string | null;
  classSection?: string;
  rollNumber?: string;
  bloodGroup?: string;
  dateOfBirth?: string;
  phone?: string;
  email?: string;
  wards?: string[];
}

export function IdCardTemplate({
  school,
  person,
  academicYear = 'Not set',
}: {
  school: IdCardSchoolInfo;
  person: IdCardPersonInfo;
  academicYear?: string;
}) {
  const themeMap = {
    STUDENT: {
      headerBg: 'from-[#0b1e4c] to-[#1d4ed8]',
      badgeBg: 'bg-blue-100 text-blue-800 border-blue-300',
      accentText: 'text-blue-700',
      stripBg: 'bg-blue-700',
      passTitle: 'STUDENT IDENTITY CARD',
    },
    STAFF: {
      headerBg: 'from-[#064e3b] to-[#059669]',
      badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      accentText: 'text-emerald-700',
      stripBg: 'bg-emerald-700',
      passTitle: 'FACULTY & STAFF ID CARD',
    },
    PARENT: {
      headerBg: 'from-[#78350f] to-[#d97706]',
      badgeBg: 'bg-amber-100 text-amber-800 border-amber-300',
      accentText: 'text-amber-700',
      stripBg: 'bg-amber-700',
      passTitle: 'GUARDIAN ESCORT PASS',
    },
    SAAS_ADMIN: {
      headerBg: 'from-[#1e1b4b] to-[#4f46e5]',
      badgeBg: 'bg-indigo-100 text-indigo-800 border-indigo-300',
      accentText: 'text-indigo-700',
      stripBg: 'bg-indigo-700',
      passTitle: 'PLATFORM ADMIN PASS',
    },
  }[person.cardType];

  const initials = person.fullName
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const schoolAddress = [school.addressLine1, school.city, school.state, school.pincode]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="print-id-card w-[280px] rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-md overflow-hidden flex flex-col justify-between font-sans select-none break-inside-avoid">
      {/* Top School Header */}
      <div className={`bg-gradient-to-r ${themeMap.headerBg} text-white px-4 py-3 flex items-center gap-2.5`}>
        {school.logoUrl ? (
          <img
            src={school.logoUrl}
            alt={school.name}
            className="w-10 h-10 rounded-lg object-contain bg-white p-0.5 shrink-0"
          />
        ) : (
          <div className="w-10 h-10 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center font-extrabold text-xs shrink-0">
            {school.name.substring(0, 2).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <div className="text-xs font-extrabold leading-tight truncate">{school.name}</div>
          {(school.affiliationBoard || school.affiliationNumber) && (
            <div className="text-[9px] text-white/80 truncate mt-0.5">
              {[school.affiliationBoard, school.affiliationNumber ? `Aff: ${school.affiliationNumber}` : '']
                .filter(Boolean)
                .join(' • ')}
            </div>
          )}
        </div>
      </div>

      {/* Role Banner */}
      <div className={`${themeMap.stripBg} text-white text-center py-1 text-[9px] font-extrabold tracking-widest uppercase`}>
        {themeMap.passTitle} &bull; {academicYear}
      </div>

      {/* Photo & Primary Identity */}
      <div className="px-4 pt-4 pb-3 flex flex-col items-center text-center">
        {person.photoUrl ? (
          <img
            src={person.photoUrl}
            alt={person.fullName}
            className="w-20 h-20 rounded-2xl object-cover border-2 border-slate-200 shadow-xs"
          />
        ) : (
          <div className="w-20 h-20 rounded-2xl bg-slate-100 border-2 border-slate-200 flex items-center justify-center text-xl font-extrabold text-slate-500">
            {initials || 'ID'}
          </div>
        )}

        <h3 className="text-sm font-extrabold text-slate-900 mt-2.5 leading-tight">
          {person.fullName}
        </h3>
        <span className={`mt-1 inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${themeMap.badgeBg}`}>
          {person.roleLabel}
        </span>
        <div className={`mt-1.5 text-xs font-mono font-extrabold ${themeMap.accentText}`}>
          {person.code}
        </div>
      </div>

      {/* Role-Specific Metadata */}
      <div className="px-4 pb-3 space-y-1 text-[11px] border-t border-slate-100 pt-2.5">
        {person.cardType === 'STUDENT' && (
          <>
            <div className="flex justify-between">
              <span className="text-slate-500">Class & Sec:</span>
              <span className="font-bold text-slate-900">{person.classSection || '-'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Roll No / DOB:</span>
              <span className="font-bold text-slate-900">
                {person.rollNumber || '-'} / {person.dateOfBirth || '-'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Blood Group:</span>
              <span className="font-bold text-rose-700">{person.bloodGroup || '-'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Emergency:</span>
              <span className="font-bold text-slate-900">{person.phone || '-'}</span>
            </div>
          </>
        )}

        {(person.cardType === 'STAFF' || person.cardType === 'SAAS_ADMIN') && (
          <>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 shrink-0">Email:</span>
              <span className="font-semibold text-slate-900 truncate">{person.email || '-'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Contact:</span>
              <span className="font-bold text-slate-900">{person.phone || '-'}</span>
            </div>
          </>
        )}

        {person.cardType === 'PARENT' && (
          <>
            <div className="flex justify-between">
              <span className="text-slate-500">Mobile:</span>
              <span className="font-bold text-slate-900">{person.phone || '-'}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Authorized Ward(s):</span>
              <span className="font-bold text-slate-900 text-[10px] block truncate">
                {person.wards && person.wards.length > 0 ? person.wards.join(', ') : '-'}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Footer Address & Signature */}
      <div className="bg-slate-50 border-t border-slate-200 px-3 py-2 text-center space-y-1">
        <div className="flex items-center justify-between text-[9px] text-slate-500">
          <span>Issued by Authority</span>
          <span className="font-bold text-slate-700 border-t border-slate-400 px-2 pt-0.5">
            Principal
          </span>
        </div>
        {schoolAddress && (
          <div className="text-[8px] text-slate-400 truncate">{schoolAddress}</div>
        )}
      </div>
    </div>
  );
}
