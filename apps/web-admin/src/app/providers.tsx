'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  OnlineGuardManager,
  OnlineGuardProvider,
} from '@school-saas/online-guard';
import { fetchWithAuth, getAuthToken, clearClientSession } from '@/lib/api';
import { ThemeProvider } from '@/lib/theme';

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
          // If session expired or token is invalid, clear stale credentials
          clearClientSession();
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
          {children}
        </ThemeProvider>
      </OnlineGuardProvider>
    </QueryClientProvider>
  );
}
