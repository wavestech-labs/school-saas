import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OnlineGuardManager } from '@school-saas/online-guard';
import { LoginScreen } from './src/screens/LoginScreen.js';
import { AttendanceScreen } from './src/screens/AttendanceScreen.js';
import { fetchTeacherApi, setTeacherAuthToken } from './src/lib/api.js';

export default function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 0, staleTime: 0, refetchOnWindowFocus: true, retry: 1 },
          mutations: { gcTime: 0, retry: 0 },
        },
      })
  );

  const [guardState, setGuardState] = useState<'VERIFIED' | 'LOCKED'>('VERIFIED');
  const [user, setUser] = useState<{ email: string; schoolName: string } | null>(null);

  const [guardManager] = useState(() => {
    const mgr = new OnlineGuardManager({
      heartbeatIntervalMs: 15000,
      verifySessionFn: async () => {
        try {
          const res = await fetchTeacherApi<{ valid: boolean }>('/v1/session/verify');
          return res.valid;
        } catch {
          return false;
        }
      },
      onPurgeMemory: () => {
        queryClient.clear();
      },
    });

    mgr.subscribe((state) => {
      setGuardState(state.status);
    });

    return mgr;
  });

  const handleLogout = async () => {
    try {
      await fetchTeacherApi('/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      setTeacherAuthToken(null);
      setUser(null);
      queryClient.clear();
    }
  };

  return (
    <QueryClientProvider client={queryClient}>
      <View style={styles.container}>
        <StatusBar style="light" />
        {guardState === 'LOCKED' ? (
          <View style={styles.lockOverlay}>
            <Text style={styles.lockIcon}>🔒</Text>
            <Text style={styles.lockTitle}>Zero-Disk Security Lockout</Text>
            <Text style={styles.lockText}>
              In accordance with security regulations, student records are purged on connection loss.
            </Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => guardManager.verifyNow()}>
              <Text style={styles.retryText}>Retry Verification</Text>
            </TouchableOpacity>
          </View>
        ) : !user ? (
          <LoginScreen onLoginSuccess={setUser} />
        ) : (
          <AttendanceScreen schoolName={user.schoolName} onLogout={handleLogout} />
        )}
      </View>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  lockOverlay: { flex: 1, backgroundColor: '#0f172a', justifyContent: 'center', alignItems: 'center', padding: 24 },
  lockIcon: { fontSize: 48, marginBottom: 16 },
  lockTitle: { fontSize: 20, fontWeight: 'bold', color: '#ffffff', marginBottom: 8 },
  lockText: { fontSize: 13, color: '#94a3b8', textAlign: 'center', marginBottom: 24, lineHeight: 18 },
  retryBtn: { backgroundColor: '#2563eb', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 8 },
  retryText: { color: '#ffffff', fontWeight: 'bold', fontSize: 14 },
});
