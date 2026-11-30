'use client';

import React, { useEffect, useState } from 'react';
import { fetchWithAuth } from '@/lib/api';

interface SchoolPrintProfile {
  name: string;
  logoUrl?: string | null;
  affiliationBoard?: string | null;
  affiliationNumber?: string | null;
  udiseCode?: string | null;
  phone?: string | null;
  email?: string | null;
  addressLine1?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
}

export function SchoolPrintHeader({
  fallbackSchoolName,
  subtitle,
}: {
  fallbackSchoolName?: string;
  subtitle: string;
}) {
  const [school, setSchool] = useState<SchoolPrintProfile | null>(null);

  useEffect(() => {
    fetchWithAuth<{ school: SchoolPrintProfile }>('/v1/school/profile')
      .then((res) => {
        if (res.school) setSchool(res.school);
      })
      .catch(() => {});
  }, []);

  const name = school?.name || fallbackSchoolName || 'SCHOOL MANAGEMENT ERP';
  const address = [school?.addressLine1, school?.city, school?.state, school?.pincode]
    .filter(Boolean)
    .join(', ');
  const meta = [
    school?.affiliationBoard ? `${school.affiliationBoard} Affiliated` : '',
    school?.affiliationNumber ? `Affiliation No: ${school.affiliationNumber}` : '',
    school?.udiseCode ? `UDISE: ${school.udiseCode}` : '',
    school?.phone ? `Ph: ${school.phone}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  return (
    <div className="border-b-2 border-slate-900 pb-4 flex items-center justify-center gap-4 text-center">
      {school?.logoUrl && (
        <img src={school.logoUrl} alt={name} className="w-14 h-14 object-contain shrink-0" />
      )}
      <div>
        <div className="text-xl font-bold tracking-widest uppercase text-slate-900">{name}</div>
        {address && <div className="text-[11px] text-slate-600 mt-0.5">{address}</div>}
        {meta && <div className="text-[10px] text-slate-500 mt-0.5">{meta}</div>}
        <div className="text-xs font-bold text-slate-800 mt-1 uppercase tracking-wider">{subtitle}</div>
      </div>
    </div>
  );
}
