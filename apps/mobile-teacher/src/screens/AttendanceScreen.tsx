import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, FlatList, ActivityIndicator, TextInput, ScrollView } from 'react-native';
import { fetchTeacherApi } from '../lib/api.js';
import { buildAttendancePayload, nextAttendanceStatus, summarizeAttendance, type AttendanceStatus } from '../lib/attendance-domain.js';

interface AttendanceScreenProps { schoolName: string; onLogout: () => void; onOpenMarks: () => void; }
interface StudentItem { id: string; admissionNo: string; fullName: string; classSection: string; }
interface ClassListResponse { classes: string[]; }

function localDateString(date = new Date()) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function AttendanceScreen({ schoolName, onLogout, onOpenMarks }: AttendanceScreenProps) {
  const [classes, setClasses] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedDate, setSelectedDate] = useState(localDateString());
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchTeacherApi<ClassListResponse>('/v1/school/classes')
      .then((result) => {
        if (!active) return;
        setClasses(result.classes || []);
        setSelectedClass(result.classes?.[0] || '');
        if (!result.classes?.length) setLoading(false);
      })
      .catch((error: unknown) => {
        if (active) {
          setMessage(error instanceof Error ? error.message : 'Could not load classes.');
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, []);

  const loadRoster = useCallback(async () => {
    if (!selectedClass) return;
    setLoading(true);
    setMessage(null);
    try {
      const [studentResult, attendanceResult] = await Promise.all([
        fetchTeacherApi<{ students: StudentItem[] }>(`/v1/school/students?classSection=${encodeURIComponent(selectedClass)}&limit=500`),
        fetchTeacherApi<{ records: Array<{ studentId: string; status: AttendanceStatus }> }>(`/v1/attendance?date=${encodeURIComponent(selectedDate)}`),
      ]);
      const roster = studentResult.students || [];
      setStudents(roster);
      const saved = new Map((attendanceResult.records || []).map((record) => [record.studentId, record.status]));
      setAttendance(Object.fromEntries(roster.map((student) => [student.id, saved.get(student.id) || 'PRESENT'])));
    } catch (error) {
      setStudents([]);
      setAttendance({});
      setMessage(error instanceof Error ? error.message : 'Could not load attendance.');
    } finally {
      setLoading(false);
    }
  }, [selectedClass, selectedDate]);

  useEffect(() => { void loadRoster(); }, [loadRoster]);

  const counts = useMemo(() => summarizeAttendance(attendance), [attendance]);

  const toggleStatus = (studentId: string) => {
    setAttendance((current) => {
      return { ...current, [studentId]: nextAttendanceStatus(current[studentId] || 'PRESENT') };
    });
  };

  const submitAttendance = async () => {
    if (!students.length) return;
    setSubmitting(true);
    setMessage(null);
    try {
      const idempotencyKey = `mobile-att-${selectedDate}-${selectedClass}-${Date.now()}`;
      await fetchTeacherApi('/v1/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify(buildAttendancePayload(students, selectedDate, attendance, idempotencyKey)),
      });
      setMessage(`Attendance saved for ${students.length} students.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Attendance submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View><Text style={styles.schoolTitle}>{schoolName}</Text><Text style={styles.subtitle}>Teacher Attendance</Text></View>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={onOpenMarks} style={styles.marksBtn}><Text style={styles.marksText}>Enter Marks</Text></TouchableOpacity>
          <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}><Text style={styles.logoutText}>Sign Out</Text></TouchableOpacity>
        </View>
      </View>
      <Text style={styles.sectionHeader}>Daily class roll call</Text>
      <TextInput style={styles.dateInput} value={selectedDate} onChangeText={setSelectedDate} placeholder="YYYY-MM-DD" placeholderTextColor="#64748b" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.classRow}>
        {classes.map((item) => (
          <TouchableOpacity key={item} style={[styles.classChip, selectedClass === item && styles.classChipSelected]} onPress={() => setSelectedClass(item)}>
            <Text style={[styles.classChipText, selectedClass === item && styles.classChipTextSelected]}>{item}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <View style={styles.countRow}>
        <Text style={styles.countText}>Present {counts.PRESENT}</Text><Text style={styles.countText}>Absent {counts.ABSENT}</Text>
        <Text style={styles.countText}>Late {counts.LATE}</Text><Text style={styles.countText}>Half-day {counts.HALF_DAY}</Text>
      </View>
      {message && <Text style={styles.statusText}>{message}</Text>}
      {loading ? <ActivityIndicator style={styles.spinner} color="#38bdf8" /> : (
        <FlatList
          data={students}
          keyExtractor={(student) => student.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.emptyText}>{classes.length ? 'No students found for this class.' : 'No classes are configured for this school.'}</Text>}
          renderItem={({ item }) => {
            const status = attendance[item.id] || 'PRESENT';
            return (
              <TouchableOpacity style={styles.studentCard} onPress={() => toggleStatus(item.id)}>
                <View><Text style={styles.studentName}>{item.fullName}</Text><Text style={styles.studentMeta}>{item.admissionNo} · {item.classSection}</Text></View>
                <Text style={[styles.badgeText, styles[`status_${status}`]]}>{status.replace('_', ' ')}</Text>
              </TouchableOpacity>
            );
          }}
        />
      )}
      <TouchableOpacity style={[styles.submitButton, (!students.length || submitting) && styles.disabledButton]} onPress={submitAttendance} disabled={!students.length || submitting}>
        {submitting ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.submitText}>Submit Attendance</Text>}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617', padding: 18, paddingTop: 48 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  schoolTitle: { fontSize: 17, fontWeight: 'bold', color: '#ffffff' },
  subtitle: { fontSize: 11, color: '#94a3b8', marginTop: 3 },
  logoutBtn: { backgroundColor: '#450a0a', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 },
  headerActions: { alignItems: 'flex-end', gap: 6 },
  marksBtn: { backgroundColor: '#164e63', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 },
  marksText: { color: '#a5f3fc', fontSize: 12, fontWeight: 'bold' },
  logoutText: { color: '#fca5a5', fontSize: 12, fontWeight: 'bold' },
  sectionHeader: { fontSize: 14, color: '#38bdf8', fontWeight: '600', marginVertical: 10 },
  dateInput: { color: '#ffffff', backgroundColor: '#0f172a', borderColor: '#334155', borderWidth: 1, padding: 10, borderRadius: 6 },
  classRow: { gap: 8, paddingVertical: 12 },
  classChip: { borderWidth: 1, borderColor: '#334155', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6, backgroundColor: '#0f172a' },
  classChipSelected: { borderColor: '#38bdf8', backgroundColor: '#082f49' },
  classChipText: { color: '#94a3b8', fontSize: 12 },
  classChipTextSelected: { color: '#e0f2fe', fontWeight: '700' },
  countRow: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 },
  countText: { color: '#94a3b8', fontSize: 10, fontWeight: '600' },
  statusText: { color: '#4ade80', fontSize: 12, textAlign: 'center', marginVertical: 8 },
  spinner: { marginTop: 40 },
  list: { paddingBottom: 10 },
  studentCard: { backgroundColor: '#0f172a', padding: 14, borderRadius: 10, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: '#1e293b' },
  studentName: { fontSize: 14, color: '#f1f5f9', fontWeight: '600' },
  studentMeta: { fontSize: 10, color: '#64748b', marginTop: 3 },
  badgeText: { fontSize: 10, fontWeight: 'bold', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, overflow: 'hidden' },
  status_PRESENT: { color: '#34d399', backgroundColor: '#064e3b' },
  status_ABSENT: { color: '#fca5a5', backgroundColor: '#7f1d1d' },
  status_LATE: { color: '#fcd34d', backgroundColor: '#78350f' },
  status_HALF_DAY: { color: '#c4b5fd', backgroundColor: '#4c1d95' },
  emptyText: { color: '#64748b', textAlign: 'center', marginTop: 24 },
  submitButton: { backgroundColor: '#2563eb', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 8, marginBottom: 12 },
  disabledButton: { opacity: 0.5 },
  submitText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },
});
