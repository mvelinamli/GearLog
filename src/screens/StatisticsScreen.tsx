import React from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EmptyState } from '../components/EmptyState';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useGarage } from '../context/GarageContext';
import { ReminderStatus } from '../types/models';
import { formatCurrencyTR, formatDateTR, formatKmTR } from '../utils/formatters';

function getReminderBadge(status: ReminderStatus): {
  label: string;
  bg: string;
  color: string;
} {
  if (status === 'overdue') {
    return { label: 'Gecikmiş', bg: COLORS.dangerSoft, color: COLORS.danger };
  }
  if (status === 'upcoming') {
    return { label: 'Yaklaşıyor', bg: COLORS.warningSoft, color: COLORS.warning };
  }
  return { label: 'Planlandı', bg: COLORS.successSoft, color: COLORS.success };
}

export function StatisticsScreen() {
  const { stats, refreshing, refreshAll } = useGarage();

  const hasData =
    stats.totalVehicles > 0 ||
    stats.totalRecords > 0 ||
    stats.totalFuelLogs > 0 ||
    stats.totalDocuments > 0;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refreshAll}
          tintColor={COLORS.accent}
        />
      }
    >
      <View style={styles.kpiGrid}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Toplam Sahip Olma (TCO)</Text>
          <Text style={styles.kpiValue}>{formatCurrencyTR(stats.totalSpend)}</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Bakım Harcaması</Text>
          <Text style={styles.kpiValue}>
            {formatCurrencyTR(stats.totalMaintenanceSpend)}
          </Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Yakıt Harcaması</Text>
          <Text style={styles.kpiValue}>
            {formatCurrencyTR(stats.totalFuelSpend)}
          </Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Belgeler (TCO Dahil)</Text>
          <Text style={styles.kpiValue}>
            {formatCurrencyTR(stats.totalDocumentSpend)}
          </Text>
        </View>
      </View>

      {!hasData ? (
        <EmptyState
          icon="stats-chart-outline"
          title="İstatistik için veri bekleniyor"
          description="Araçlarınızı, bakımlarınızı, yakıt dolumlarınızı ve belgelerinizi ekledikçe toplam sahip olma maliyeti ve aktif hatırlatmalar burada hesaplanır."
        />
      ) : (
        <>
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Ionicons
                name="notifications-outline"
                size={18}
                color={COLORS.accent}
              />
              <Text style={styles.sectionTitle}>
                Aktif Bakım ve Belge Hatırlatmaları
              </Text>
            </View>
            {stats.reminders.length === 0 ? (
              <Text style={styles.emptySection}>
                Henüz sonraki bakım veya belge bitiş tarihi girilmiş aktif bir
                kayıt yok.
              </Text>
            ) : (
              stats.reminders.map((rem) => {
                const badge = getReminderBadge(rem.status);
                return (
                  <View key={`${rem.source}_${rem.recordId}`} style={styles.reminderRow}>
                    <View style={styles.reminderMain}>
                      <Text style={styles.reminderTitle}>
                        {rem.vehicleLabel} — {rem.maintenanceType}
                      </Text>
                      <Text style={styles.reminderMeta}>
                        {rem.nextServiceDate
                          ? `Tarih: ${formatDateTR(rem.nextServiceDate)}${
                              rem.daysRemaining !== null
                                ? ` (${
                                    rem.daysRemaining < 0
                                      ? `${Math.abs(rem.daysRemaining)} gün geçti`
                                      : `${rem.daysRemaining} gün kaldı`
                                  })`
                                : ''
                            }`
                          : ''}
                        {rem.nextServiceDate && rem.nextServiceKm !== null
                          ? '\n'
                          : ''}
                        {rem.nextServiceKm !== null
                          ? `Hedef KM: ${formatKmTR(rem.nextServiceKm)}${
                              rem.kmRemaining !== null
                                ? ` (${
                                    rem.kmRemaining <= 0
                                      ? `${formatKmTR(Math.abs(rem.kmRemaining))} aşıldı`
                                      : `${formatKmTR(rem.kmRemaining)} kaldı`
                                  })`
                                : ''
                            }`
                          : ''}
                      </Text>
                    </View>
                    <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.badgeText, { color: badge.color }]}>
                        {badge.label}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Ionicons name="pie-chart-outline" size={18} color={COLORS.accent} />
              <Text style={styles.sectionTitle}>
                Harcama Kategorileri (TCO Dağılımı)
              </Text>
            </View>
            {stats.spendByCostCategory.length === 0 ? (
              <Text style={styles.emptySection}>Henüz harcama kaydı yok.</Text>
            ) : (
              stats.spendByCostCategory.map((item) => (
                <View key={item.label} style={styles.barItem}>
                  <View style={styles.barHeader}>
                    <Text style={styles.barLabel} numberOfLines={1}>
                      {item.label} ({item.count})
                    </Text>
                    <Text style={styles.barValue}>
                      {formatCurrencyTR(item.total)} (%{item.percentage})
                    </Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFillAccent,
                        {
                          width: `${Math.max(
                            item.percentage,
                            item.total > 0 ? 4 : 0
                          )}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))
            )}
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Ionicons name="car-outline" size={18} color={COLORS.info} />
              <Text style={styles.sectionTitle}>Araç Bazlı Toplam Maliyet</Text>
            </View>
            {stats.spendByVehicle.map((item) => (
              <View key={item.vehicleId} style={styles.barItem}>
                <View style={styles.barHeader}>
                  <Text style={styles.barLabel} numberOfLines={1}>
                    {item.label} ({item.count})
                  </Text>
                  <Text style={styles.barValue}>
                    {formatCurrencyTR(item.total)} (%{item.percentage})
                  </Text>
                </View>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFillInfo,
                      {
                        width: `${Math.max(
                          item.percentage,
                          item.total > 0 ? 4 : 0
                        )}%`,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>

          {stats.spendByMonth.length > 0 ? (
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons
                  name="calendar-outline"
                  size={18}
                  color={COLORS.primary}
                />
                <Text style={styles.sectionTitle}>Son Aylar Toplam Harcama</Text>
              </View>
              {stats.spendByMonth.map((m) => (
                <View key={m.monthKey} style={styles.monthRow}>
                  <Text style={styles.monthLabel}>
                    {m.label} ({m.count} işlem)
                  </Text>
                  <Text style={styles.monthValue}>
                    {formatCurrencyTR(m.total)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, paddingBottom: 36 },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    marginBottom: SPACING.lg,
  },
  kpiCard: {
    width: '47%',
    flexGrow: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  kpiLabel: { fontSize: 12, color: COLORS.textMuted, fontWeight: '600' },
  kpiValue: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primary,
    marginTop: 4,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: SPACING.md,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text },
  emptySection: { fontSize: 13, color: COLORS.textMuted },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  reminderMain: { flex: 1 },
  reminderTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  reminderMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 3,
    lineHeight: 18,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
  barItem: { marginBottom: SPACING.md },
  barHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: 6,
  },
  barLabel: { flex: 1, fontSize: 13, fontWeight: '600', color: COLORS.text },
  barValue: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  barTrack: {
    height: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceMuted,
    overflow: 'hidden',
  },
  barFillInfo: {
    height: '100%',
    backgroundColor: COLORS.info,
    borderRadius: RADIUS.full,
  },
  barFillAccent: {
    height: '100%',
    backgroundColor: COLORS.accent,
    borderRadius: RADIUS.full,
  },
  monthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  monthLabel: { fontSize: 14, color: COLORS.text, fontWeight: '500' },
  monthValue: { fontSize: 14, fontWeight: '700', color: COLORS.primary },
});
