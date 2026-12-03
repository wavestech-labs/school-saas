import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ActivityIndicator, ScrollView, RefreshControl } from 'react-native';
import { fetchParentApi } from '../lib/api.js';
import { getParentStudentPaths } from '../lib/parent-domain.js';

interface Child { id: string; admissionNo: string; fullName: string; classSection: string; relation: string; }
interface Invoice { id: string; totalPaise: string; paidPaise: string; totalRupees: string; paidRupees: string; dueDate: string; status: string; items: Array<{ feeHeadName: string; amountRupees: string; discountRupees: string }>; payments: Array<{ receiptNo: string; amountRupees: string; paymentDate: string; paymentMode: string }>; }
interface AttendanceData { summary: { total: number; present: number; absent: number; late: number; halfDay: number }; records: Array<{ id: string; date: string; status: string }>; }
interface ReportCard { academicYear: string; attendance: { attendancePercentage: number }; subjects: Array<{ name: string; weightedScore: number; percentage: number; cbseGrade: { grade: string }; }>; overall: { overallPercentage: number; cbseGrade: { grade: string }; result: string; remarks: string; }; }
type ViewName = 'fees' | 'attendance' | 'report';

export function ParentDashboard({ onLogout }: { onLogout: () => void }) {
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ViewName>('fees');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [attendance, setAttendance] = useState<AttendanceData | null>(null);
  const [reportCard, setReportCard] = useState<ReportCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadChildren = async () => {
    try {
      const data = await fetchParentApi<{ children: Child[] }>('/v1/parent/children');
      setChildren(data.children || []);
      setSelectedChildId((current) => current && data.children.some((child) => child.id === current) ? current : data.children[0]?.id || null);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load linked children.');
    }
  };

  useEffect(() => {
    void loadChildren().finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedChildId) {
      setInvoices([]);
      setAttendance(null);
      setReportCard(null);
      return;
    }
    let active = true;
    setDetailLoading(true);
    setError(null);
    const paths = getParentStudentPaths(selectedChildId);
    const load = async () => {
      try {
        const [fees, attendanceResult] = await Promise.all([
          fetchParentApi<{ invoices: Invoice[] }>(paths.fees),
          fetchParentApi<AttendanceData>(paths.attendance),
        ]);
        if (active) {
          setInvoices(fees.invoices || []);
          setAttendance(attendanceResult);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load child information.');
      } finally {
        if (active) setDetailLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [selectedChildId]);

  useEffect(() => {
    if (activeView !== 'report' || !selectedChildId || reportCard) return;
    let active = true;
    setDetailLoading(true);
    fetchParentApi<ReportCard>(getParentStudentPaths(selectedChildId).reportCard)
      .then((data) => { if (active) setReportCard(data); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load report card.'); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [activeView, selectedChildId, reportCard]);

  const refresh = async () => {
    setRefreshing(true);
    setReportCard(null);
    await loadChildren();
    setRefreshing(false);
  };

  const selectedChild = children.find((child) => child.id === selectedChildId);

  if (loading) return <View style={styles.loadingContainer}><ActivityIndicator color="#10b981" /></View>;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#10b981" />}
    >
      <View style={styles.header}>
        <View><Text style={styles.appTitle}>Family Portal</Text><Text style={styles.subtitle}>Children, attendance, fees and results</Text></View>
        <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}><Text style={styles.logoutText}>Sign Out</Text></TouchableOpacity>
      </View>
      {error && <Text style={styles.errorText}>{error}</Text>}

      {children.length === 0 ? (
        <Text style={styles.emptyText}>No students are linked to this guardian account. Contact the school administrator.</Text>
      ) : (
        <>
          <Text style={styles.sectionTitle}>My Children</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow}>
            {children.map((child) => (
              <TouchableOpacity key={child.id} style={[styles.childTab, child.id === selectedChildId && styles.childTabActive]} onPress={() => { setSelectedChildId(child.id); setReportCard(null); }}>
                <Text style={[styles.childTabText, child.id === selectedChildId && styles.childTabTextActive]}>{child.fullName}</Text>
                <Text style={styles.childTabMeta}>{child.classSection} · {child.relation}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {selectedChild && <View style={styles.childCard}>
            <Text style={styles.childHeader}>{selectedChild.fullName}</Text>
            <Text style={styles.childMeta}>Admission {selectedChild.admissionNo} · Class {selectedChild.classSection}</Text>
          </View>}

          <View style={styles.navRow}>
            {(['fees', 'attendance', 'report'] as const).map((view) => (
              <TouchableOpacity key={view} style={[styles.navButton, activeView === view && styles.navButtonActive]} onPress={() => setActiveView(view)}>
                <Text style={[styles.navText, activeView === view && styles.navTextActive]}>{view === 'fees' ? 'Fees' : view === 'attendance' ? 'Attendance' : 'Report Card'}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {detailLoading ? <ActivityIndicator style={styles.spinner} color="#10b981" /> : activeView === 'fees' ? (
            <View>
              <Text style={styles.sectionTitle}>Fee Invoices & Receipts</Text>
              {invoices.length === 0 ? <Text style={styles.emptyText}>No fee invoices for this child.</Text> : invoices.map((invoice) => (
                <View key={invoice.id} style={styles.dataCard}>
                  <View style={styles.invoiceRow}><Text style={styles.feeTitle}>Invoice</Text><Text style={styles.statusTag}>{invoice.status}</Text></View>
                  <Text style={styles.feeAmount}>₹{invoice.totalRupees} · Paid ₹{invoice.paidRupees}</Text>
                  <Text style={styles.feeMeta}>Due {invoice.dueDate} · {invoice.items.length} fee items</Text>
                  {invoice.payments.map((payment) => <Text key={payment.receiptNo} style={styles.feeMeta}>Receipt {payment.receiptNo} · ₹{payment.amountRupees} · {payment.paymentDate} ({payment.paymentMode})</Text>)}
                </View>
              ))}
            </View>
          ) : activeView === 'attendance' ? (
            <View>
              <Text style={styles.sectionTitle}>Recent Attendance</Text>
              {attendance ? <>
                <Text style={styles.summary}>Last {attendance.summary.total} records · Present {attendance.summary.present} · Absent {attendance.summary.absent} · Late {attendance.summary.late} · Half-day {attendance.summary.halfDay}</Text>
                {attendance.records.length === 0 ? <Text style={styles.emptyText}>No attendance records have been marked.</Text> : attendance.records.map((record) => <View key={record.id} style={styles.recordRow}><Text style={styles.feeMeta}>{record.date}</Text><Text style={styles.statusTag}>{record.status}</Text></View>)}
              </> : <Text style={styles.emptyText}>Attendance is unavailable.</Text>}
            </View>
          ) : (
            <View>
              <Text style={styles.sectionTitle}>Academic Report Card {reportCard?.academicYear ? `· ${reportCard.academicYear}` : ''}</Text>
              {reportCard ? <>
                <View style={styles.dataCard}><Text style={styles.feeAmount}>{reportCard.overall.overallPercentage}% · CBSE {reportCard.overall.cbseGrade.grade}</Text><Text style={styles.feeMeta}>Attendance {reportCard.attendance.attendancePercentage}% · {reportCard.overall.result}</Text><Text style={styles.feeMeta}>{reportCard.overall.remarks}</Text></View>
                {reportCard.subjects.map((subject) => <View key={subject.name} style={styles.recordRow}><View><Text style={styles.feeTitle}>{subject.name}</Text><Text style={styles.feeMeta}>{subject.percentage}% · {subject.weightedScore} points</Text></View><Text style={styles.statusTag}>{subject.cbseGrade.grade}</Text></View>)}
              </> : <Text style={styles.emptyText}>No report card is available for this child.</Text>}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  content: { padding: 18, paddingTop: 48, paddingBottom: 36 },
  loadingContainer: { flex: 1, backgroundColor: '#020617', justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  appTitle: { fontSize: 20, fontWeight: 'bold', color: '#ffffff' },
  subtitle: { fontSize: 10, color: '#94a3b8', marginTop: 3 },
  logoutBtn: { backgroundColor: '#450a0a', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 6 },
  logoutText: { color: '#fca5a5', fontSize: 12, fontWeight: 'bold' },
  errorText: { color: '#fca5a5', backgroundColor: '#450a0a', padding: 10, marginBottom: 12, borderRadius: 6, fontSize: 12 },
  sectionTitle: { fontSize: 14, color: '#38bdf8', fontWeight: 'bold', marginTop: 12, marginBottom: 10 },
  tabsRow: { flexDirection: 'row', gap: 8, paddingBottom: 10 },
  childTab: { minWidth: 160, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, backgroundColor: '#0f172a', borderWidth: 1, borderColor: '#1e293b' },
  childTabActive: { backgroundColor: '#065f46', borderColor: '#10b981' },
  childTabText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  childTabTextActive: { color: '#ffffff' },
  childTabMeta: { color: '#94a3b8', fontSize: 10, marginTop: 4 },
  childCard: { backgroundColor: '#0f172a', padding: 14, borderRadius: 10, marginBottom: 10, borderWidth: 1, borderColor: '#1e293b' },
  childHeader: { fontSize: 15, fontWeight: 'bold', color: '#ffffff' },
  childMeta: { fontSize: 11, color: '#94a3b8', marginTop: 4 },
  navRow: { flexDirection: 'row', gap: 8, marginVertical: 12 },
  navButton: { flex: 1, paddingVertical: 10, borderRadius: 7, backgroundColor: '#0f172a', alignItems: 'center', borderWidth: 1, borderColor: '#1e293b' },
  navButtonActive: { backgroundColor: '#064e3b', borderColor: '#10b981' },
  navText: { color: '#94a3b8', fontSize: 11, fontWeight: '600' },
  navTextActive: { color: '#ffffff' },
  spinner: { marginTop: 36 },
  dataCard: { backgroundColor: '#0f172a', padding: 14, borderRadius: 9, marginBottom: 9, borderWidth: 1, borderColor: '#1e293b' },
  invoiceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 },
  feeTitle: { fontSize: 12, fontWeight: '600', color: '#e2e8f0' },
  feeAmount: { fontSize: 15, fontWeight: 'bold', color: '#34d399', marginBottom: 5 },
  feeMeta: { fontSize: 10, color: '#94a3b8', marginTop: 3 },
  statusTag: { color: '#fcd34d', fontSize: 10, fontWeight: 'bold' },
  summary: { color: '#94a3b8', fontSize: 11, lineHeight: 18, marginBottom: 10 },
  recordRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#0f172a', padding: 12, borderRadius: 8, marginBottom: 7 },
  emptyText: { color: '#64748b', fontSize: 12, textAlign: 'center', paddingVertical: 24 },
});
