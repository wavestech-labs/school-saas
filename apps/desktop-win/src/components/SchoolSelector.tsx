import React from 'react';

interface SchoolMembership {
  schoolId: string;
  schoolName: string;
  role: string;
}

interface SchoolSelectorProps {
  memberships: SchoolMembership[];
  onSelectSchool: (schoolId: string) => void;
}

export function SchoolSelector({ memberships, onSelectSchool }: SchoolSelectorProps) {
  return (
    <div className="flex h-screen w-screen items-center justify-center p-6 bg-slate-950 select-none">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 p-8 shadow-2xl">
        <h2 className="text-2xl font-bold text-white mb-2">Select Active School Tenant</h2>
        <p className="text-sm text-slate-400 mb-6">
          Your account is associated with multiple institutions. Select a school workspace to proceed:
        </p>

        <div className="space-y-3">
          {memberships.map((m) => (
            <button
              key={m.schoolId}
              onClick={() => onSelectSchool(m.schoolId)}
              className="w-full rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-blue-500/50 p-4 text-left transition flex items-center justify-between group"
            >
              <div>
                <div className="font-semibold text-white text-base group-hover:text-blue-400 transition">
                  {m.schoolName}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">Role: {m.role}</div>
              </div>
              <span className="text-slate-500 group-hover:text-blue-400 transition font-bold text-lg">
                →
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
