import { QueryClient } from '@tanstack/query-core';

/**
 * Creates an ephemeral, zero-cache TanStack Query client.
 * Enforces Non-Negotiable Rule 1:
 * - gcTime: 0 (garbage collected immediately upon unmount)
 * - staleTime: 0 (always fresh network fetch required)
 * - NO persistence plugin allowed
 */
export function createZeroCacheQueryClient(): QueryClient {
  return new QueryClient({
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
  });
}
