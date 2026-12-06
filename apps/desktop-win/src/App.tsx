import React, { useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OnlineGuardManager, OnlineGuardProvider, useOnlineGuard } from '@school-saas/online-guard';
import { LoginScreen } from './components/LoginScreen.js';
import { SchoolSelector } from './components/SchoolSelector.js';
import { DesktopDashboard } from './components/DesktopDashboard.js';
import { PasswordChangeScreen } from './components/PasswordChangeScreen.js';
import { HostedErpLaunchScreen } from './components/HostedErpLaunchScreen.js';
import { fetchWithDesktopAuth, setActiveSchoolId } from './lib/api.js';
import { clearAuthTokenSecure, getAuthTokenSecure } from './lib/secureStorage.js';

interface UserState {
  id: string;
  email: string;
  isSaasAdmin: boolean;
  mustChangePassword: boolean;
  memberships: Array<{ schoolId: string; schoolName: string; role: string }>;
}

function DesktopScreens({
  user,
  selectedSchoolId,
  onLoginSuccess,
  onSelectSchool,
  onLogout,
  onRequiredPasswordChanged,
}: {
  user: UserState | null;
  selectedSchoolId: string | null;
  onLoginSuccess: (user: UserState) => Promise<void>;
  onSelectSchool: (schoolId: string) => void;
  onLogout: () => Promise<void>;
  onRequiredPasswordChanged: () => Promise<void>;
}) {
  const { isLocked } = useOnlineGuard();
  if (isLocked) return null;

  if (!user) return <LoginScreen onLoginSuccess={onLoginSuccess} />;
  if (user.mustChangePassword) {
    return <PasswordChangeScreen email={user.email} onComplete={onRequiredPasswordChanged} />;
  }
  if (!selectedSchoolId) {
    return <SchoolSelector memberships={user.memberships} onSelectSchool={onSelectSchool} />;
  }

  const activeMembership = user.memberships.find((membership) => membership.schoolId === selectedSchoolId);
  return (
    <DesktopDashboard
      user={user}
      schoolName={activeMembership?.schoolName || 'School Dashboard'}
      onLogout={onLogout}
    />
  );
}

function DesktopApp() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 0, staleTime: 0, refetchOnWindowFocus: true, retry: 1 },
          mutations: { gcTime: 0, retry: 0 },
        },
      })
  );

  const [user, setUser] = useState<UserState | null>(null);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);
  const sessionExpected = useRef(false);

  const [guardManager] = useState(() => {
    return new OnlineGuardManager({
      heartbeatIntervalMs: 15000,
      verifySessionFn: async () => {
        let token: string | null = null;
        try {
          token = await getAuthTokenSecure();
          if (!token) return !sessionExpected.current;
          const res = await fetchWithDesktopAuth<{ valid: boolean }>('/v1/session/verify');
          return res.valid;
        } catch {
          let tokenStillAvailable = false;
          try { tokenStillAvailable = Boolean(await getAuthTokenSecure()); } catch { tokenStillAvailable = false; }
          if (sessionExpected.current && !tokenStillAvailable) {
            sessionExpected.current = false;
            setUser(null);
            setSelectedSchoolId(null);
            setActiveSchoolId(null);
            queryClient.clear();
          }
          return false;
        }
      },
      onPurgeMemory: () => {
        queryClient.clear();
      },
    });
  });

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const token = await getAuthTokenSecure();
        if (!token) return;
        sessionExpected.current = true;
        const session = await fetchWithDesktopAuth<{
          valid: boolean;
          user: { id: string; email: string; isSaasAdmin: boolean; mustChangePassword: boolean };
          memberships: Array<{ schoolId: string; schoolName: string; role: string }>;
        }>('/v1/session/verify');
        if (!session.valid) throw new Error('Session expired');
        const restoredUser: UserState = { ...session.user, memberships: session.memberships };
        if (active) {
          setUser(restoredUser);
          if (restoredUser.memberships.length === 1) {
            setSelectedSchoolId(restoredUser.memberships[0].schoolId);
            setActiveSchoolId(restoredUser.memberships[0].schoolId);
          }
        }
        await guardManager.verifyNow();
      } catch {
        sessionExpected.current = false;
        await clearAuthTokenSecure();
        setActiveSchoolId(null);
        queryClient.clear();
      }
    };
    void restoreSession();
    return () => { active = false; };
  }, [guardManager, queryClient]);

  const handleLoginSuccess = async (loggedInUser: UserState) => {
    sessionExpected.current = true;
    try {
      const session = await fetchWithDesktopAuth<{ valid: boolean }>('/v1/session/verify');
      if (!session.valid) throw new Error('Session verification failed. Please sign in again.');
      if (loggedInUser.memberships.length === 1) {
        setSelectedSchoolId(loggedInUser.memberships[0].schoolId);
        setActiveSchoolId(loggedInUser.memberships[0].schoolId);
      }
      if (!(await guardManager.verifyNow())) throw new Error('Could not verify your session with the school server.');
      setUser(loggedInUser);
    } catch (error) {
      sessionExpected.current = false;
      await clearAuthTokenSecure();
      setActiveSchoolId(null);
      throw error;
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
      sessionExpected.current = false;
      await clearAuthTokenSecure();
      setUser(null);
      setSelectedSchoolId(null);
      setActiveSchoolId(null);
      queryClient.clear();
    }
  };

  const handleRequiredPasswordChanged = async () => {
    sessionExpected.current = false;
    await clearAuthTokenSecure();
    setUser(null);
    setSelectedSchoolId(null);
    setActiveSchoolId(null);
    queryClient.clear();
  };

  return (
    <QueryClientProvider client={queryClient}>
      <OnlineGuardProvider manager={guardManager} showOverlay={true}>
        <DesktopScreens
          user={user}
          selectedSchoolId={selectedSchoolId}
          onLoginSuccess={handleLoginSuccess}
          onSelectSchool={handleSelectSchool}
          onLogout={handleLogout}
          onRequiredPasswordChanged={handleRequiredPasswordChanged}
        />
      </OnlineGuardProvider>
    </QueryClientProvider>
  );
}

export function App() {
  if (import.meta.env.PROD && import.meta.env.VITE_APP_URL) {
    return <HostedErpLaunchScreen />;
  }
  return <DesktopApp />;
}
