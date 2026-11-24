'use client';

import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  OnlineGuardManager,
  OnlineGuardProvider,
} from '@school-saas/online-guard';
import { fetchWithAuth, getAuthToken } from '@/lib/api';

export function Providers({ children }: { children: React.ReactNode }) {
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
        const token = getAuthToken();
        if (!token) return true; // Let unauthenticated users access public routes like /login
        try {
          const res = await fetchWithAuth<{ valid: boolean }>('/v1/session/verify');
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

  return (
    <QueryClientProvider client={queryClient}>
      <OnlineGuardProvider manager={guardManager} showOverlay={true}>
        {children}
      </OnlineGuardProvider>
    </QueryClientProvider>
  );
}
