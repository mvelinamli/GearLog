import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VEHICLE_TYPE_LABELS } from '../constants/maintenance';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { Vehicle } from '../types/models';
import { formatCurrencyTR, formatKmTR } from '../utils/formatters';

interface VehicleCardProps {
  vehicle: Vehicle;
  recordCount: number;
  totalSpend: number;
  hasUrgentReminder?: boolean;
  onPress: () => void;
}

export function VehicleCard({
  vehicle,
  recordCount,
  totalSpend,
  hasUrgentReminder = false,
  onPress,
}: VehicleCardProps) {
  const isMoto = vehicle.vehicle_type === 'motorcycle';
  const typeLabel = VEHICLE_TYPE_LABELS[vehicle.vehicle_type];

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${vehicle.make} ${vehicle.model}, ${typeLabel}, ${formatKmTR(vehicle.mileage)}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.header}>
        <View style={[styles.iconBox, isMoto ? styles.motoBg : styles.carBg]}>
          <Ionicons
            name={isMoto ? 'bicycle-outline' : 'car-sport-outline'}
            size={24}
            color={isMoto ? COLORS.accent : COLORS.info}
          />
        </View>
        <View style={styles.titleBlock}>
          <Text style={styles.title} numberOfLines={1}>
            {vehicle.make} {vehicle.model}
          </Text>
          <View style={styles.metaRow}>
            <Text style={styles.badge}>{typeLabel}</Text>
            {vehicle.year ? <Text style={styles.metaText}>{vehicle.year}</Text> : null}
            {vehicle.plate ? (
              <Text style={styles.plateText}>{vehicle.plate}</Text>
            ) : null}
          </View>
        </View>
        <Ionicons name="chevron-forward" size={20} color={COLORS.textMuted} />
      </View>

      <View style={styles.divider} />

      <View style={styles.footer}>
        <View style={styles.statItem}>
          <Text style={styles.statLabel}>Kilometre</Text>
          <Text style={styles.statValue}>{formatKmTR(vehicle.mileage)}</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statLabel}>Bakım</Text>
          <Text style={styles.statValue}>{recordCount} kayıt</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statLabel}>Toplam Tutar</Text>
          <Text style={styles.statValue}>{formatCurrencyTR(totalSpend)}</Text>
        </View>
      </View>

      {hasUrgentReminder ? (
        <View style={styles.alertStrip}>
          <Ionicons name="warning-outline" size={14} color={COLORS.warning} />
          <Text style={styles.alertText}>Yaklaşan veya gecikmiş bakım var</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  pressed: {
    opacity: 0.9,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  carBg: {
    backgroundColor: COLORS.infoSoft,
  },
  motoBg: {
    backgroundColor: COLORS.accentSoft,
  },
  titleBlock: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.text,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  badge: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
    backgroundColor: COLORS.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
  },
  metaText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  plateText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
    marginVertical: SPACING.md,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statItem: {
    flex: 1,
  },
  statLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginBottom: 2,
  },
  statValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  alertStrip: {
    marginTop: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.warningSoft,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  alertText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.warning,
  },
});
