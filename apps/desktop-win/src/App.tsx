import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OnlineGuardManager, OnlineGuardProvider } from '@school-saas/online-guard';
import { LoginScreen } from './components/LoginScreen.js';
import { SchoolSelector } from './components/SchoolSelector.js';
import { DesktopDashboard } from './components/DesktopDashboard.js';
import { fetchWithDesktopAuth, setActiveSchoolId } from './lib/api.js';
import { clearAuthTokenSecure, getAuthTokenSecure } from './lib/secureStorage.js';

interface UserState {
  id: string;
  email: string;
  isSaasAdmin: boolean;
  memberships: Array<{ schoolId: string; schoolName: string; role: string }>;
}

export function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 0, staleTime: 0, refetchOnWindowFocus: true, retry: 1 },
          mutations: { gcTime: 0, retry: 0 },
        },
      })
  );

  const [guardManager] = useState(() => {
    return new OnlineGuardManager({
      heartbeatIntervalMs: 15000,
      verifySessionFn: async () => {
        const token = await getAuthTokenSecure();
        if (!token) return true;
        try {
          const res = await fetchWithDesktopAuth<{ valid: boolean }>('/v1/session/verify');
          return res.valid;
        } catch {
          return false;
        }
      },
      onPurgeMemory: () => {
        queryClient.clear();
      },
    });
  });

  const [user, setUser] = useState<UserState | null>(null);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);

  const handleLoginSuccess = (loggedInUser: UserState) => {
    setUser(loggedInUser);
    if (loggedInUser.memberships.length === 1) {
      setSelectedSchoolId(loggedInUser.memberships[0].schoolId);
      setActiveSchoolId(loggedInUser.memberships[0].schoolId);
    }
  };

  const handleSelectSchool = (schoolId: string) => {
    setSelectedSchoolId(schoolId);
    setActiveSchoolId(schoolId);
  };

  const handleLogout = async () => {
    try {
      await fetchWithDesktopAuth('/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      await clearAuthTokenSecure();
      setUser(null);
      setSelectedSchoolId(null);
      setActiveSchoolId(null);
      queryClient.clear();
    }
  };

  const activeMembership = user?.memberships.find((m) => m.schoolId === selectedSchoolId);

  return (
    <QueryClientProvider client={queryClient}>
      <OnlineGuardProvider manager={guardManager} showOverlay={true}>
        {!user ? (
          <LoginScreen onLoginSuccess={handleLoginSuccess} />
        ) : !selectedSchoolId ? (
          <SchoolSelector
            memberships={user.memberships}
            onSelectSchool={handleSelectSchool}
          />
        ) : (
          <DesktopDashboard
            user={user}
            schoolName={activeMembership?.schoolName || 'School Dashboard'}
            onLogout={handleLogout}
          />
        )}
      </OnlineGuardProvider>
    </QueryClientProvider>
  );
}
