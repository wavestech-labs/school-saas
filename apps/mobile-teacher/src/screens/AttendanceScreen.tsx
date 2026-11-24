import React, { useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, FlatList, ActivityIndicator } from 'react-native';
import { fetchTeacherApi } from '../lib/api.js';

interface AttendanceScreenProps {
  schoolName: string;
  onLogout: () => void;
}

interface StudentItem {
  id: string;
  name: string;
  status: 'PRESENT' | 'ABSENT' | 'LATE';
}

export function AttendanceScreen({ schoolName, onLogout }: AttendanceScreenProps) {
  const [students, setStudents] = useState<StudentItem[]>([
    { id: '11111111-1111-1111-1111-111111111111', name: 'Aarav Sharma (Roll 01)', status: 'PRESENT' },
    { id: '22222222-2222-2222-2222-222222222222', name: 'Ananya Verma (Roll 02)', status: 'PRESENT' },
    { id: '33333333-3333-3333-3333-333333333333', name: 'Rohan Gupta (Roll 03)', status: 'PRESENT' },
    { id: '44444444-4444-4444-4444-444444444444', name: 'Pooja Patel (Roll 04)', status: 'ABSENT' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const toggleStatus = (id: string) => {
    setStudents((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const nextStatus = s.status === 'PRESENT' ? 'ABSENT' : s.status === 'ABSENT' ? 'LATE' : 'PRESENT';
        return { ...s, status: nextStatus };
      })
    );
  };

  const submitAttendance = async () => {
    setSubmitting(true);
    setMessage(null);
    try {
      const idempotencyKey = `mobile-att-${Date.now()}`;
      await fetchTeacherApi('/v1/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          date: '2026-11-24',
          records: students.map((s) => ({ studentId: s.id, status: s.status })),
          idempotencyKey,
        }),
      });
      setMessage('Attendance submitted successfully! FCM alerts queued.');
    } catch (err: unknown) {
      setMessage(`Error: ${err instanceof Error ? err.message : 'Submission failed'}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.schoolTitle}>{schoolName}</Text>
        <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionHeader}>Class 10-A • Morning Roll Call</Text>

      {message && <Text style={styles.statusText}>{message}</Text>}

      <FlatList
        data={students}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.studentCard} onPress={() => toggleStatus(item.id)}>
            <Text style={styles.studentName}>{item.name}</Text>
            <View
              style={[
                styles.badge,
                item.status === 'PRESENT'
                  ? styles.badgePresent
                  : item.status === 'ABSENT'
                  ? styles.badgeAbsent
                  : styles.badgeLate,
              ]}
            >
              <Text style={styles.badgeText}>{item.status}</Text>
            </View>
          </TouchableOpacity>
        )}
      />

      <TouchableOpacity
        style={styles.submitButton}
        onPress={submitAttendance}
        disabled={submitting}
      >
        {submitting ? (
          <ActivityIndicator color="#ffffff" />
        ) : (
          <Text style={styles.submitText}>Submit Bulk Attendance</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617', padding: 20, paddingTop: 50 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  schoolTitle: { fontSize: 18, fontWeight: 'bold', color: '#ffffff' },
  logoutBtn: { backgroundColor: '#450a0a', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  logoutText: { color: '#fca5a5', fontSize: 12, fontWeight: 'bold' },
  sectionHeader: { fontSize: 14, color: '#38bdf8', fontWeight: '600', marginBottom: 16 },
  studentCard: { backgroundColor: '#0f172a', padding: 16, borderRadius: 12, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: '#1e293b' },
  studentName: { fontSize: 14, color: '#f1f5f9', fontWeight: '500' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  badgePresent: { backgroundColor: '#064e3b' },
  badgeAbsent: { backgroundColor: '#7f1d1d' },
  badgeLate: { backgroundColor: '#78350f' },
  badgeText: { color: '#ffffff', fontSize: 11, fontWeight: 'bold' },
  submitButton: { backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 12 },
  submitText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },
  statusText: { color: '#4ade80', fontSize: 12, textAlign: 'center', marginBottom: 12 },
});
