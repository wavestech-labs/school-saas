import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { fetchTeacherApi } from '../lib/api.js';

interface Assessment { id: string; name: string; maxMarks: number; termName: string; subjectName: string; }
interface StudentItem { id: string; admissionNo: string; fullName: string; classSection: string; }
interface MarksEntry { studentId: string; marksObtained: number; remarks?: string; }
interface MarksScreenProps { schoolName: string; onLogout: () => void; onBack: () => void; }

export function MarksScreen({ schoolName, onLogout, onBack }: MarksScreenProps) {
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [selectedAssessmentId, setSelectedAssessmentId] = useState('');
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    fetchTeacherApi<{ assessments: Assessment[] }>('/v1/academics/assessments')
      .then(({ assessments: items }) => {
        if (!active) return;
        setAssessments(items || []);
        setSelectedAssessmentId(items?.[0]?.id || '');
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Could not load assessments.'))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const loadStudentsAndMarks = useCallback(async () => {
    if (!selectedAssessmentId) return;
    setLoading(true);
    setMessage('');
    try {
      const [studentResult, marksResult] = await Promise.all([
        fetchTeacherApi<{ students: StudentItem[] }>('/v1/school/students?limit=500'),
        fetchTeacherApi<{ marks: Array<{ studentId: string; marksObtained: number }> }>(`/v1/academics/marks?assessmentId=${encodeURIComponent(selectedAssessmentId)}`),
      ]);
      setStudents(studentResult.students || []);
      setScores(Object.fromEntries((marksResult.marks || []).map((item) => [item.studentId, String(item.marksObtained)])));
    } catch (error) {
      setStudents([]);
      setScores({});
      setMessage(error instanceof Error ? error.message : 'Could not load the student marks list.');
    } finally {
      setLoading(false);
    }
  }, [selectedAssessmentId]);

  useEffect(() => { void loadStudentsAndMarks(); }, [loadStudentsAndMarks]);

  const assessment = assessments.find((item) => item.id === selectedAssessmentId);
  const saveMarks = async () => {
    if (!assessment) return;
    const entries: MarksEntry[] = Object.entries(scores)
      .filter(([, value]) => value.trim() !== '')
      .map(([studentId, value]) => ({ studentId, marksObtained: Number(value) }));
    if (!entries.length) { setMessage('Enter at least one mark before saving.'); return; }
    if (entries.some((item) => !Number.isFinite(item.marksObtained) || item.marksObtained < 0 || item.marksObtained > assessment.maxMarks)) {
      setMessage(`Marks must be between 0 and ${assessment.maxMarks}.`);
      return;
    }
    setSubmitting(true);
    setMessage('');
    try {
      const result = await fetchTeacherApi<{ count: number }>('/v1/academics/marks/bulk', {
        method: 'POST',
        body: JSON.stringify({ assessmentId: assessment.id, entries }),
      });
      setMessage(`Saved marks for ${result.count} students.`);
      await loadStudentsAndMarks();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save marks.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View><Text style={styles.schoolTitle}>{schoolName}</Text><Text style={styles.subtitle}>Assessment marks entry</Text></View>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={onBack} style={styles.backBtn}><Text style={styles.backText}>Attendance</Text></TouchableOpacity>
          <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}><Text style={styles.logoutText}>Sign Out</Text></TouchableOpacity>
        </View>
      </View>
      <Text style={styles.sectionHeader}>Choose assessment</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.assessmentRow}>
        {assessments.map((item) => (
          <TouchableOpacity key={item.id} style={[styles.assessmentChip, selectedAssessmentId === item.id && styles.assessmentSelected]} onPress={() => setSelectedAssessmentId(item.id)}>
            <Text style={[styles.assessmentName, selectedAssessmentId === item.id && styles.assessmentNameSelected]}>{item.name}</Text>
            <Text style={styles.assessmentMeta}>{item.subjectName} · {item.termName} · /{item.maxMarks}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {loading ? <ActivityIndicator style={styles.spinner} color="#38bdf8" /> : (
        <FlatList
          data={students}
          keyExtractor={(student) => student.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.emptyText}>{assessments.length ? 'No students are available.' : 'No assessments are configured for this school.'}</Text>}
          renderItem={({ item }) => (
            <View style={styles.studentCard}>
              <View style={styles.studentDetails}><Text style={styles.studentName}>{item.fullName}</Text><Text style={styles.studentMeta}>{item.admissionNo} · {item.classSection}</Text></View>
              <TextInput
                accessibilityLabel={`Marks for ${item.fullName}`}
                keyboardType="decimal-pad"
                value={scores[item.id] || ''}
                onChangeText={(value) => setScores((current) => ({ ...current, [item.id]: value.replace(/[^0-9.]/g, '') }))}
                placeholder={`/${assessment?.maxMarks ?? ''}`}
                placeholderTextColor="#64748b"
                style={styles.scoreInput}
              />
            </View>
          )}
        />
      )}
      <TouchableOpacity style={[styles.submitButton, (!assessment || submitting) && styles.disabledButton]} onPress={saveMarks} disabled={!assessment || submitting}>
        {submitting ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.submitText}>Save Marks</Text>}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617', padding: 18, paddingTop: 48 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  headerActions: { alignItems: 'flex-end', gap: 6 },
  schoolTitle: { fontSize: 17, fontWeight: 'bold', color: '#ffffff' },
  subtitle: { fontSize: 11, color: '#94a3b8', marginTop: 3 },
  backBtn: { backgroundColor: '#164e63', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 },
  backText: { color: '#a5f3fc', fontSize: 12, fontWeight: 'bold' },
  logoutBtn: { backgroundColor: '#450a0a', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 },
  logoutText: { color: '#fca5a5', fontSize: 12, fontWeight: 'bold' },
  sectionHeader: { fontSize: 14, color: '#38bdf8', fontWeight: '600', marginVertical: 10 },
  assessmentRow: { gap: 8, paddingBottom: 12 },
  assessmentChip: { borderWidth: 1, borderColor: '#334155', padding: 10, borderRadius: 6, backgroundColor: '#0f172a' },
  assessmentSelected: { borderColor: '#38bdf8', backgroundColor: '#082f49' },
  assessmentName: { color: '#cbd5e1', fontSize: 12, fontWeight: '700' },
  assessmentNameSelected: { color: '#e0f2fe' },
  assessmentMeta: { color: '#94a3b8', fontSize: 10, marginTop: 4 },
  message: { color: '#4ade80', fontSize: 12, textAlign: 'center', marginVertical: 8 },
  spinner: { marginTop: 40 },
  list: { paddingBottom: 10 },
  studentCard: { backgroundColor: '#0f172a', padding: 12, borderRadius: 10, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: '#1e293b' },
  studentDetails: { flex: 1, paddingRight: 10 },
  studentName: { fontSize: 13, color: '#f1f5f9', fontWeight: '600' },
  studentMeta: { fontSize: 10, color: '#64748b', marginTop: 3 },
  scoreInput: { color: '#ffffff', width: 72, textAlign: 'center', backgroundColor: '#020617', borderWidth: 1, borderColor: '#334155', padding: 9, borderRadius: 6 },
  emptyText: { color: '#64748b', textAlign: 'center', marginTop: 24 },
  submitButton: { backgroundColor: '#2563eb', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 8, marginBottom: 12 },
  disabledButton: { opacity: 0.5 },
  submitText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },
});
