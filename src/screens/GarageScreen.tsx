import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { EmptyState } from '../components/EmptyState';
import { VehicleCard } from '../components/VehicleCard';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useGarage } from '../context/GarageContext';
import { RootStackParamList } from '../navigation/types';
import { VehicleType } from '../types/models';
import { formatCurrencyTR } from '../utils/formatters';

type FilterOption = 'all' | VehicleType;

export function GarageScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { vehicles, records, stats, loading, refreshing, error, refreshAll } =
    useGarage();
  const [filter, setFilter] = useState<FilterOption>('all');

  const filteredVehicles = useMemo(() => {
    if (filter === 'all') return vehicles;
    return vehicles.filter((v) => v.vehicle_type === filter);
  }, [vehicles, filter]);

  const vehicleStatsMap = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const r of records) {
      const cur = map.get(r.vehicle_id) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += Number(r.cost) || 0;
      map.set(r.vehicle_id, cur);
    }
    return map;
  }, [records]);

  const urgentVehicleIds = useMemo(() => {
    const set = new Set<string>();
    for (const rem of stats.reminders) {
      if (rem.status === 'overdue' || rem.status === 'upcoming') {
        set.add(rem.vehicleId);
      }
    }
    return set;
  }, [stats.reminders]);

  const renderHeader = () => (
    <View>
      <View style={styles.summaryCard}>
        <View style={styles.summaryRow}>
          <View>
            <Text style={styles.summaryLabel}>Toplam Bakım Harcaması</Text>
            <Text style={styles.summaryTotal}>
              {formatCurrencyTR(stats.totalSpend)}
            </Text>
          </View>
          <Pressable
            onPress={() => navigation.navigate('VehicleForm', {})}
            accessibilityRole="button"
            accessibilityLabel="Yeni araç ekle"
            style={styles.addBtn}
          >
            <Ionicons name="add" size={20} color={COLORS.white} />
            <Text style={styles.addBtnText}>Araç Ekle</Text>
          </Pressable>
        </View>

        <View style={styles.summaryChips}>
          <View style={styles.chip}>
            <Ionicons name="car-sport-outline" size={14} color="#38BDF8" />
            <Text style={styles.chipText}>{stats.carCount} Otomobil</Text>
          </View>
          <View style={styles.chip}>
            <Ionicons name="bicycle-outline" size={14} color="#FBBF24" />
            <Text style={styles.chipText}>{stats.motorcycleCount} Motosiklet</Text>
          </View>
          {stats.overdueCount + stats.upcomingCount > 0 ? (
            <View style={[styles.chip, styles.chipWarn]}>
              <Ionicons name="notifications-outline" size={14} color="#FDE68A" />
              <Text style={styles.chipText}>
                {stats.overdueCount + stats.upcomingCount} Hatırlatma
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.filterRow} accessibilityRole="tablist">
        {(
          [
            { key: 'all', label: `Tümü (${vehicles.length})` },
            { key: 'car', label: `Otomobil (${stats.carCount})` },
            { key: 'motorcycle', label: `Motosiklet (${stats.motorcycleCount})` },
          ] as { key: FilterOption; label: string }[]
        ).map((item) => (
          <Pressable
            key={item.key}
            onPress={() => setFilter(item.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: filter === item.key }}
            style={[
              styles.filterPill,
              filter === item.key && styles.filterPillActive,
            ]}
          >
            <Text
              style={[
                styles.filterText,
                filter === item.key && styles.filterTextActive,
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {error ? (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );

  if (loading && vehicles.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingText}>Garajınız yükleniyor...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={filteredVehicles}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={renderHeader}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refreshAll}
            tintColor={COLORS.accent}
          />
        }
        renderItem={({ item }) => {
          const agg = vehicleStatsMap.get(item.id) ?? { count: 0, total: 0 };
          return (
            <VehicleCard
              vehicle={item}
              recordCount={agg.count}
              totalSpend={agg.total}
              hasUrgentReminder={urgentVehicleIds.has(item.id)}
              onPress={() =>
                navigation.navigate('VehicleDetail', { vehicleId: item.id })
              }
            />
          );
        }}
        ListEmptyComponent={
          <EmptyState
            icon="car-sport-outline"
            title={
              filter === 'all'
                ? 'Henüz araç eklemediniz'
                : 'Bu kategoride araç bulunamadı'
            }
            description="Otomobil veya motosikletinizi ekleyerek bakım geçmişini, kilometreleri ve fatura fotoğraflarını takip etmeye başlayın."
            actionLabel="İlk Aracı Ekle"
            onAction={() => navigation.navigate('VehicleForm', {})}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: 36,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.background,
    gap: SPACING.md,
  },
  loadingText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  summaryCard: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  summaryLabel: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
  },
  summaryTotal: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.white,
    marginTop: 2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accent,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  addBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
  summaryChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  chipWarn: {
    backgroundColor: '#78350F',
  },
  chipText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  filterPill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  filterPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  filterTextActive: {
    color: COLORS.white,
  },
  errorBanner: {
    backgroundColor: COLORS.dangerSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  errorBannerText: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '500',
  },
});
