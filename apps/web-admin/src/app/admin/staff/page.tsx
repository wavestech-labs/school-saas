'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareHeader, UserSession } from '@/components/ui/SquareHeader';
import { SquareSidebar } from '@/components/ui/SquareSidebar';
import { SquareCard, SquareButton, SquareBadge } from '@/components/ui/SquarePrimitives';
import { SquareTable, Column } from '@/components/ui/SquareTable';

interface StaffMember {
  id: string;
  userId: string;
  email: string;
  role: string;
  isActive: boolean;
  joinedAt: string;
}

export default function StaffDirectoryPage() {
  const router = useRouter();
  const [session, setSession] = useState<UserSession | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);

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

        const res = await fetchWithAuth<{ staff: StaffMember[] }>('/v1/school/staff');
        setStaff(res.staff || []);
      } catch (err: unknown) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router]);

  const columns: Column<StaffMember>[] = [
    {
      header: 'Staff Identity / Email',
      accessorKey: 'email',
      className: 'font-bold text-white',
    },
    {
      header: 'Assigned Role',
      cell: (row) => <SquareBadge status={row.role} variant="info" />,
      className: 'w-48',
    },
    {
      header: 'Account Status',
      cell: (row) => (
        <SquareBadge
          status={row.isActive ? 'ACTIVE' : 'DEACTIVATED'}
          variant={row.isActive ? 'active' : 'danger'}
        />
      ),
      className: 'w-36',
    },
    {
      header: 'Joined Date',
      cell: (row) => row.joinedAt.split('T')[0],
      className: 'w-36 text-slate-400 font-mono',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col font-mono text-slate-100">
      <SquareHeader
        session={session}
        onLogout={() => {
          clearClientSession();
          router.push('/login');
        }}
        onSwitchSchool={(schoolId) => {
          setActiveSchoolId(schoolId);
          window.location.reload();
        }}
      />

      <div className="flex-1 flex overflow-hidden">
        <SquareSidebar currentRole={session?.role} isSaasAdmin={session?.isSaasAdmin} />

        <main className="flex-1 p-6 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-white">
                Faculty & Staff Administration
              </h1>
              <p className="text-xs text-slate-400">
                Authorized Personnel Roster // {staff.length} staff members registered
              </p>
            </div>
          </div>

          <SquareTable
            columns={columns}
            data={staff}
            keyExtractor={(item) => item.id}
            isLoading={loading}
            emptyMessage="No staff members found."
          />
        </main>
      </div>
    </div>
  );
}
