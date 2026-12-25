import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { MaintenanceRecord } from '../types/models';
import { formatCurrencyTR, formatDateTR, formatKmTR } from '../utils/formatters';

interface MaintenanceCardProps {
  record: MaintenanceRecord;
  vehicleLabel?: string;
  onEdit: () => void;
  onDelete: () => void;
  onViewInvoice?: () => void;
}

export function MaintenanceCard({
  record,
  vehicleLabel,
  onEdit,
  onDelete,
  onViewInvoice,
}: MaintenanceCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.left}>
          <Text style={styles.type}>{record.maintenance_type}</Text>
          {vehicleLabel ? (
            <Text style={styles.vehicleLabel}>{vehicleLabel}</Text>
          ) : null}
          <Text style={styles.date}>
            {formatDateTR(record.maintenance_date)}
            {record.mileage_at_service !== null
              ? ` • ${formatKmTR(record.mileage_at_service)}`
              : ''}
          </Text>
        </View>
        <Text style={styles.cost}>{formatCurrencyTR(record.cost)}</Text>
      </View>

      {record.provider ? (
        <Text style={styles.metaDetail}>Servis: {record.provider}</Text>
      ) : null}

      {record.parts ? (
        <Text style={styles.metaDetail}>Parçalar: {record.parts}</Text>
      ) : null}

      {record.notes ? <Text style={styles.notes}>{record.notes}</Text> : null}

      {record.next_service_date || record.next_service_km !== null ? (
        <View style={styles.nextBox}>
          <Ionicons name="calendar-outline" size={14} color={COLORS.info} />
          <Text style={styles.nextText}>
            Sonraki bakım:
            {record.next_service_date ? ` ${formatDateTR(record.next_service_date)}` : ''}
            {record.next_service_date && record.next_service_km !== null ? ' /' : ''}
            {record.next_service_km !== null
              ? ` ${formatKmTR(record.next_service_km)}`
              : ''}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        {record.invoice_path && onViewInvoice ? (
          <Pressable
            onPress={onViewInvoice}
            accessibilityRole="button"
            accessibilityLabel="Fatura fotoğrafını görüntüle"
            style={styles.invoiceButton}
          >
            <Ionicons name="receipt-outline" size={16} color={COLORS.accentText} />
            <Text style={styles.invoiceButtonText}>Faturayı Gör</Text>
          </Pressable>
        ) : (
          <View />
        )}

        <View style={styles.rightActions}>
          <Pressable
            onPress={onEdit}
            accessibilityRole="button"
            accessibilityLabel="Bakım kaydını düzenle"
            style={styles.iconAction}
          >
            <Ionicons name="create-outline" size={18} color={COLORS.primary} />
            <Text style={styles.actionText}>Düzenle</Text>
          </Pressable>
          <Pressable
            onPress={onDelete}
            accessibilityRole="button"
            accessibilityLabel="Bakım kaydını sil"
            style={styles.iconAction}
          >
            <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
            <Text style={[styles.actionText, styles.deleteText]}>Sil</Text>
          </Pressable>
        </View>
      </View>
    </View>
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
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  left: {
    flex: 1,
  },
  type: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  vehicleLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.info,
    marginTop: 2,
  },
  date: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  cost: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primary,
  },
  notes: {
    marginTop: SPACING.sm,
    fontSize: 14,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  metaDetail: {
    marginTop: 4,
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  nextBox: {
    marginTop: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.infoSoft,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  nextText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.info,
    flex: 1,
  },
  actions: {
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  invoiceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  invoiceButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.accentText,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  iconAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  actionText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
  },
  deleteText: {
    color: COLORS.danger,
  },
});
