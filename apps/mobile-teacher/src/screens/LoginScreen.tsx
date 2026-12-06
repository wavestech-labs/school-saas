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
  const [notice, setNotice] = useState<string | null>(null);
  const [requiresPasswordChange, setRequiresPasswordChange] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const handleLogin = async () => {
    setError(null);
    setLoading(true);

    try {
      const data = await fetchTeacherApi<{
        accessToken: string;
        refreshToken: string;
        user: { email: string; mustChangePassword: boolean; memberships: Array<{ schoolId: string; schoolName: string; role: string }> };
      }>('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await persistTeacherAuthToken(data.accessToken, data.refreshToken);
      if (data.user.memberships.length > 0) {
        setTeacherSchoolId(data.user.memberships[0].schoolId);
      }

      if (data.user.mustChangePassword) {
        setCurrentPassword(password);
        setPassword('');
        setRequiresPasswordChange(true);
        return;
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

  const changeTemporaryPassword = async () => {
    setError(null);
    setNotice(null);
    if (newPassword.length < 12 || !/[a-z]/.test(newPassword) || !/[A-Z]/.test(newPassword) || !/\d/.test(newPassword) || !/[^A-Za-z0-9]/.test(newPassword)) {
      setError('Use at least 12 characters, including uppercase, lowercase, a number, and a symbol.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await fetchTeacherApi('/v1/profile/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      await persistTeacherAuthToken(null);
      setTeacherSchoolId(null);
      setRequiresPasswordChange(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Password updated. Sign in with your new password.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to change the password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        {requiresPasswordChange ? (
          <>
            <Text style={styles.title}>Change temporary password</Text>
            <Text style={styles.subtitle}>Set a personal password before opening school records.</Text>
            {error && <Text style={styles.errorText}>{error}</Text>}
            <Text style={styles.label}>New password</Text>
            <TextInput style={styles.input} value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" />
            <Text style={styles.label}>Confirm new password</Text>
            <TextInput style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoCapitalize="none" />
            <TouchableOpacity style={styles.button} onPress={changeTemporaryPassword} disabled={loading}>
              {loading ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Update password</Text>}
            </TouchableOpacity>
          </>
        ) : (
          <>
        <Text style={styles.title}>Teacher Portal APK</Text>
        <Text style={styles.subtitle}>CBSE/ICSE Class Attendance Terminal</Text>

        {error && <Text style={styles.errorText}>{error}</Text>}
        {notice && <Text style={styles.noticeText}>{notice}</Text>}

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
          </>
        )}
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
  noticeText: { color: '#6ee7b7', fontSize: 12, textAlign: 'center', marginBottom: 12 },
});
