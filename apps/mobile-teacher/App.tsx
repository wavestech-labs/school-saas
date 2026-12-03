import React, { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View, StyleSheet, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OnlineGuardManager } from '@school-saas/online-guard';
import { LoginScreen } from './src/screens/LoginScreen.js';
import { AttendanceScreen } from './src/screens/AttendanceScreen.js';
import { MarksScreen } from './src/screens/MarksScreen.js';
import {
  checkTeacherApiHealth,
  fetchTeacherApi,
  getTeacherAuthToken,
  persistTeacherAuthToken,
  restoreTeacherAuthToken,
  setTeacherSchoolId,
} from './src/lib/api.js';

interface TeacherSession {
  email: string;
  schoolName: string;
}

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
  const [user, setUser] = useState<TeacherSession | null>(null);
  const [activeScreen, setActiveScreen] = useState<'attendance' | 'marks'>('attendance');
  const hasSession = useRef(false);

  const [guardManager] = useState(() => new OnlineGuardManager({
    heartbeatIntervalMs: 15000,
    verifySessionFn: async () => {
      if (!getTeacherAuthToken()) return hasSession.current ? false : checkTeacherApiHealth();
      try {
        const result = await fetchTeacherApi<{ valid: boolean }>('/v1/session/verify');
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
        const token = await restoreTeacherAuthToken();
        if (token) {
          hasSession.current = true;
          const verified = await fetchTeacherApi<VerifiedSession>('/v1/session/verify');
          if (!verified.valid) throw new Error('Session verification failed');
          const membership = verified.memberships.find((item) =>
            ['TEACHER', 'CLASS_TEACHER', 'ACADEMIC_COORDINATOR'].includes(item.role)
          );
          if (!membership) throw new Error('This account does not have a teacher role.');
          const schoolId = verified.school?.id || membership.schoolId;
          setTeacherSchoolId(schoolId);
          if (active) setUser({ email: verified.user.email, schoolName: verified.school?.name || membership.schoolName });
        }
      } catch {
        hasSession.current = false;
        setTeacherSchoolId(null);
        await persistTeacherAuthToken(null);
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

  const handleLoginSuccess = async (session: TeacherSession) => {
    hasSession.current = true;
    try {
      const verified = await fetchTeacherApi<VerifiedSession>('/v1/session/verify');
      if (!verified.valid) throw new Error('Session verification failed. Please sign in again.');
      const membership = verified.memberships.find((item) =>
        ['TEACHER', 'CLASS_TEACHER', 'ACADEMIC_COORDINATOR'].includes(item.role)
      );
      if (!membership) throw new Error('This account does not have a teacher role.');
      setTeacherSchoolId(verified.school?.id || membership.schoolId);
      if (!(await guardManager.verifyNow())) throw new Error('Could not verify your session with the school server.');
      setUser(session);
    } catch (error) {
      hasSession.current = false;
      setTeacherSchoolId(null);
      await persistTeacherAuthToken(null);
      throw error;
    }
  };

  const handleLogout = async () => {
    try {
      if (getTeacherAuthToken()) await fetchTeacherApi('/v1/auth/logout', { method: 'POST' });
    } catch {
      // Local credential removal must complete even when the network is unavailable.
    } finally {
      hasSession.current = false;
      setTeacherSchoolId(null);
      await persistTeacherAuthToken(null);
      setUser(null);
      setActiveScreen('attendance');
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
            <TouchableOpacity style={styles.retryBtn} onPress={() => guardManager.verifyNow()}>
              <Text style={styles.retryText}>Retry Verification</Text>
            </TouchableOpacity>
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
          activeScreen === 'attendance' ? (
            <AttendanceScreen schoolName={user.schoolName} onLogout={handleLogout} onOpenMarks={() => setActiveScreen('marks')} />
          ) : (
            <MarksScreen schoolName={user.schoolName} onLogout={handleLogout} onBack={() => setActiveScreen('attendance')} />
          )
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
  retryBtn: { backgroundColor: '#2563eb', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 8 },
  retryText: { color: '#ffffff', fontWeight: 'bold', fontSize: 14 },
  signOut: { color: '#fca5a5', marginTop: 20, fontWeight: '700' },
});
