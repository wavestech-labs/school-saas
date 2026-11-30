'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getAuthToken, fetchWithAuth, getActiveRole, clearClientSession } from '@/lib/api';

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    async function routeUser() {
      const token = getAuthToken();
      if (!token) {
        router.push('/login');
        return;
      }
      try {
        const res = await fetchWithAuth<{
          valid: boolean;
          user: { isSaasAdmin: boolean };
          memberships: Array<{ role: string }>;
        }>('/v1/session/verify');
        if (!res.valid) {
          clearClientSession();
          router.push('/login');
          return;
        }
        if (res.user.isSaasAdmin) {
          router.push('/saas-admin');
          return;
        }
        const role = getActiveRole() || res.memberships[0]?.role || '';
        if (role === 'TEACHER' || role === 'CLASS_TEACHER') {
          router.push('/teacher/attendance');
        } else if (role === 'EXAM_CONTROLLER' || role === 'ACADEMIC_COORDINATOR') {
          router.push('/teacher/marks');
        } else if (role === 'ADMISSION_OFFICER') {
          router.push('/admin/students');
        } else if (role === 'ACCOUNTANT') {
          router.push('/finance/cashier');
        } else if (role === 'PARENT' || role === 'STUDENT') {
          router.push('/portal/children');
        } else {
          router.push('/admin/dashboard');
        }
      } catch {
        clearClientSession();
        router.push('/login');
      }
    }
    routeUser();
  }, [router]);

  return (
    <div className="flex h-screen items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
    </div>
  );
}
