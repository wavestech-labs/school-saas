import React, { useState } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, ActivityIndicator } from 'react-native';
import { fetchTeacherApi, persistTeacherAuthToken, setTeacherSchoolId } from '../lib/api.js';

interface LoginScreenProps {
  onLoginSuccess: (user: { email: string; schoolName: string }) => Promise<void>;
}

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    setError(null);
    setLoading(true);

    try {
      const data = await fetchTeacherApi<{
        accessToken: string;
        refreshToken: string;
        user: { email: string; memberships: Array<{ schoolId: string; schoolName: string; role: string }> };
      }>('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await persistTeacherAuthToken(data.accessToken, data.refreshToken);
      if (data.user.memberships.length > 0) {
        setTeacherSchoolId(data.user.memberships[0].schoolId);
      }

      await onLoginSuccess({
        email: data.user.email,
        schoolName: data.user.memberships[0]?.schoolName || 'School A',
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>Teacher Portal APK</Text>
        <Text style={styles.subtitle}>CBSE/ICSE Class Attendance Terminal</Text>

        {error && <Text style={styles.errorText}>{error}</Text>}

        <Text style={styles.label}>Email Address</Text>
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="teacher@school.edu"
        />

        <Text style={styles.label}>Password</Text>
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />

        <TouchableOpacity style={styles.button} onPress={handleLogin} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.buttonText}>Sign In</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#0f172a', padding: 24, borderRadius: 16, borderWidth: 1, borderColor: '#1e293b' },
  title: { fontSize: 22, fontWeight: 'bold', color: '#ffffff', textAlign: 'center' },
  subtitle: { fontSize: 12, color: '#94a3b8', textAlign: 'center', marginBottom: 20, marginTop: 4 },
  label: { fontSize: 12, fontWeight: '600', color: '#cbd5e1', marginTop: 12, marginBottom: 4 },
  input: { backgroundColor: '#020617', borderColor: '#334155', borderWidth: 1, borderRadius: 8, padding: 12, color: '#ffffff', fontSize: 14 },
  button: { backgroundColor: '#2563eb', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 24 },
  buttonText: { color: '#ffffff', fontWeight: 'bold', fontSize: 14 },
  errorText: { color: '#f87171', fontSize: 12, textAlign: 'center', marginBottom: 12 },
});
