import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, FlatList, ActivityIndicator } from 'react-native';
import { fetchParentApi } from '../lib/api.js';

interface Child {
  id: string;
  admissionNo: string;
  fullName: string;
  classSection: string;
  relation: string;
}

interface Invoice {
  id: string;
  totalPaise: string;
  paidPaise: string;
  totalRupees: string;
  paidRupees: string;
  dueDate: string;
  status: string;
}

export function ParentDashboard({ onLogout }: { onLogout: () => void }) {
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadChildren = async () => {
      try {
        const data = await fetchParentApi<{ children: Child[] }>('/v1/parent/children');
        setChildren(data.children);
        if (data.children.length > 0) {
          setSelectedChildId(data.children[0].id);
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    };
    loadChildren();
  }, []);

  useEffect(() => {
    if (!selectedChildId) return;
    const loadFees = async () => {
      try {
        const data = await fetchParentApi<{ invoices: Invoice[] }>(`/v1/parent/children/${selectedChildId}/fees`);
        setInvoices(data.invoices);
      } catch {
        setInvoices([]);
      }
    };
    loadFees();
  }, [selectedChildId]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color="#10b981" />
      </View>
    );
  }

  const selectedChild = children.find((c) => c.id === selectedChildId);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.appTitle}>My Children</Text>
        <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {/* Child Selector Tabs */}
      <View style={styles.tabsRow}>
        {children.map((child) => {
          const isSelected = child.id === selectedChildId;
          return (
            <TouchableOpacity
              key={child.id}
              style={[styles.childTab, isSelected && styles.childTabActive]}
              onPress={() => setSelectedChildId(child.id)}
            >
              <Text style={[styles.childTabText, isSelected && styles.childTabTextActive]}>
                {child.fullName} ({child.classSection})
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {selectedChild && (
        <View style={styles.childCard}>
          <Text style={styles.childHeader}>{selectedChild.fullName}</Text>
          <Text style={styles.childMeta}>
            Admission No: {selectedChild.admissionNo} • Class: {selectedChild.classSection} ({selectedChild.relation})
          </Text>
        </View>
      )}

      <Text style={styles.sectionTitle}>Fee Invoices & Dues</Text>

      <FlatList
        data={invoices}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.invoiceCard}>
            <View style={styles.invoiceRow}>
              <Text style={styles.feeTitle}>Academic Term Fee</Text>
              <Text style={styles.feeAmount}>₹{item.totalRupees}</Text>
            </View>
            <View style={styles.invoiceRow}>
              <Text style={styles.feeDue}>Due: {item.dueDate}</Text>
              <Text
                style={[
                  styles.statusTag,
                  item.status === 'PAID' ? styles.statusPaid : styles.statusPending,
                ]}
              >
                {item.status}
              </Text>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <Text style={styles.emptyText}>No fee invoices pending for this child.</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617', padding: 20, paddingTop: 50 },
  loadingContainer: { flex: 1, backgroundColor: '#020617', justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  appTitle: { fontSize: 20, fontWeight: 'bold', color: '#ffffff' },
  logoutBtn: { backgroundColor: '#450a0a', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  logoutText: { color: '#fca5a5', fontSize: 12, fontWeight: 'bold' },
  tabsRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  childTab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#0f172a', borderWidth: 1, borderColor: '#1e293b' },
  childTabActive: { backgroundColor: '#065f46', borderColor: '#10b981' },
  childTabText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  childTabTextActive: { color: '#ffffff' },
  childCard: { backgroundColor: '#0f172a', padding: 16, borderRadius: 12, marginBottom: 20, borderWidth: 1, borderColor: '#1e293b' },
  childHeader: { fontSize: 16, fontWeight: 'bold', color: '#ffffff' },
  childMeta: { fontSize: 12, color: '#94a3b8', marginTop: 4 },
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: '#38bdf8', marginBottom: 12 },
  invoiceCard: { backgroundColor: '#0f172a', padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#1e293b' },
  invoiceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  feeTitle: { fontSize: 14, fontWeight: '600', color: '#f1f5f9' },
  feeAmount: { fontSize: 16, fontWeight: 'bold', color: '#10b981' },
  feeDue: { fontSize: 11, color: '#64748b' },
  statusTag: { fontSize: 10, fontWeight: 'bold', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  statusPaid: { backgroundColor: '#064e3b', color: '#34d399' },
  statusPending: { backgroundColor: '#78350f', color: '#fcd34d' },
  emptyText: { color: '#64748b', fontSize: 12, textAlign: 'center', marginTop: 20 },
});
