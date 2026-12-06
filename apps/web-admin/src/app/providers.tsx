'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  OnlineGuardManager,
  OnlineGuardProvider,
  useOnlineGuard,
} from '@school-saas/online-guard';
import { fetchWithAuth, getAuthToken } from '@/lib/api';
import { ThemeProvider } from '@/lib/theme';

function GuardedPageContent({ children, allowWhileLocked }: { children: React.ReactNode; allowWhileLocked: boolean }) {
  const { isLocked } = useOnlineGuard();
  if (isLocked && !allowWhileLocked) return null;
  return <>{children}</>;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Enforce Rule 1: Zero-Disk PII with gcTime 0, staleTime 0
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            gcTime: 0,
            staleTime: 0,
            refetchOnWindowFocus: true,
            refetchOnReconnect: true,
            retry: 1,
          },
          mutations: {
            gcTime: 0,
            retry: 0,
          },
        },
      })
  );

  const [guardManager] = useState(() => {
    return new OnlineGuardManager({
      heartbeatIntervalMs: 15000,
      verifySessionFn: async () => {
        // Never lock out the login authentication gateway
        if (typeof window !== 'undefined' && window.location.pathname === '/login') {
          return true;
        }

        const token = getAuthToken();
        if (!token) return true; // Let unauthenticated users access public routes
        try {
          const res = await fetchWithAuth<{ valid: boolean }>('/v1/session/verify');
          return res.valid;
        } catch {
          // Keep credentials during a connection outage so the same session can
          // be checked again when the service is reachable.
          return false;
        }
      },
      onPurgeMemory: () => {
        queryClient.clear();
      },
    });
  });

  return (
    <QueryClientProvider client={queryClient}>
      <OnlineGuardProvider manager={guardManager} showOverlay={pathname !== '/login'}>
        <ThemeProvider>
          <GuardedPageContent allowWhileLocked={pathname === '/login'}>
            {children}
          </GuardedPageContent>
        </ThemeProvider>
      </OnlineGuardProvider>
    </QueryClientProvider>
  );
}
