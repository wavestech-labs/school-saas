import React, { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View, StyleSheet, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OnlineGuardManager } from '@school-saas/online-guard';
import { LoginScreen } from './src/screens/LoginScreen.js';
import { ParentDashboard } from './src/screens/ParentDashboard.js';
import {
  checkParentApiHealth,
  fetchParentApi,
  getParentAuthToken,
  persistParentAuthToken,
  restoreParentAuthToken,
  setParentSchoolId,
} from './src/lib/api.js';

interface ParentSession { email: string; schoolId: string; }
interface VerifiedSession {
  valid: boolean;
  user: { id: string; email: string; isSaasAdmin: boolean };
  school?: { id: string; name: string };
  memberships: Array<{ schoolId: string; schoolName: string; role: string }>;
}

export default function App() {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: { gcTime: 0, staleTime: 0, retry: 1 }, mutations: { gcTime: 0, retry: 0 } },
  }));
  const [guardState, setGuardState] = useState<'VERIFIED' | 'LOCKED'>('LOCKED');
  const [startupComplete, setStartupComplete] = useState(false);
  const [user, setUser] = useState<ParentSession | null>(null);
  const hasSession = useRef(false);

  const [guardManager] = useState(() => new OnlineGuardManager({
    heartbeatIntervalMs: 15000,
    verifySessionFn: async () => {
      if (!getParentAuthToken()) return hasSession.current ? false : checkParentApiHealth();
      try {
        const result = await fetchParentApi<{ valid: boolean }>('/v1/session/verify');
        return result.valid;
      } catch {
        return false;
      }
    },
    onPurgeMemory: () => queryClient.clear(),
  }));

  useEffect(() => guardManager.subscribe((state) => setGuardState(state.status)), [guardManager]);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        const token = await restoreParentAuthToken();
        if (token) {
          hasSession.current = true;
          const verified = await fetchParentApi<VerifiedSession>('/v1/session/verify');
          if (!verified.valid) throw new Error('Session verification failed');
          const membership = verified.memberships.find((item) => item.role === 'PARENT');
          if (!membership) throw new Error('This account does not have a parent role.');
          const schoolId = verified.school?.id || membership.schoolId;
          setParentSchoolId(schoolId);
          if (active) setUser({ email: verified.user.email, schoolId });
        }
      } catch {
        hasSession.current = false;
        setParentSchoolId(null);
        await persistParentAuthToken(null);
      }
      if (active) {
        await guardManager.verifyNow();
        if (active) setStartupComplete(true);
        guardManager.startHeartbeat();
      }
    };
    void bootstrap();
    return () => {
      active = false;
      guardManager.stopHeartbeat();
    };
  }, [guardManager]);

  const handleLoginSuccess = async (session: ParentSession) => {
    hasSession.current = true;
    try {
      const verified = await fetchParentApi<VerifiedSession>('/v1/session/verify');
      if (!verified.valid || !verified.memberships.some((item) => item.role === 'PARENT')) {
        throw new Error('This account does not have an active parent membership.');
      }
      const schoolId = verified.school?.id || session.schoolId;
      setParentSchoolId(schoolId);
      if (!(await guardManager.verifyNow())) throw new Error('Could not verify your session with the school server.');
      setUser({ email: verified.user.email, schoolId });
    } catch (error) {
      hasSession.current = false;
      setParentSchoolId(null);
      await persistParentAuthToken(null);
      throw error;
    }
  };

  const handleLogout = async () => {
    try {
      if (getParentAuthToken()) await fetchParentApi('/v1/auth/logout', { method: 'POST' });
    } catch {
      // Remove local credentials even if the network is unavailable.
    } finally {
      hasSession.current = false;
      setParentSchoolId(null);
      await persistParentAuthToken(null);
      setUser(null);
      queryClient.clear();
      await guardManager.verifyNow();
    }
  };

  return (
    <QueryClientProvider client={queryClient}>
      <View style={styles.container}>
        <StatusBar style="light" />
        {!startupComplete || (user && guardState === 'LOCKED') ? (
          <View style={styles.lockOverlay}>
            <Text style={styles.lockIcon}>🔒</Text>
            <Text style={styles.lockTitle}>Session Verification Required</Text>
            <Text style={styles.lockText}>Student data is cleared while the session or network is unverified.</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => guardManager.verifyNow()}><Text style={styles.retryText}>Retry Verification</Text></TouchableOpacity>
            {user && <TouchableOpacity onPress={handleLogout}><Text style={styles.signOut}>Sign Out</Text></TouchableOpacity>}
          </View>
        ) : !user ? (
          guardState === 'LOCKED' ? (
            <View style={styles.lockOverlay}>
              <Text style={styles.lockTitle}>School server unavailable</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={() => guardManager.verifyNow()}><Text style={styles.retryText}>Retry</Text></TouchableOpacity>
            </View>
          ) : <LoginScreen onLoginSuccess={handleLoginSuccess} />
        ) : (
          <ParentDashboard onLogout={handleLogout} />
        )}
        {!startupComplete && <ActivityIndicator color="#ffffff" />}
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
  retryBtn: { backgroundColor: '#10b981', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 8 },
  retryText: { color: '#ffffff', fontWeight: 'bold', fontSize: 14 },
  signOut: { color: '#fca5a5', marginTop: 20, fontWeight: '700' },
});
