import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { InvoicePreviewModal } from '../components/InvoicePreviewModal';
import { MaintenanceCard } from '../components/MaintenanceCard';
import { VEHICLE_TYPE_LABELS } from '../constants/maintenance';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useGarage } from '../context/GarageContext';
import { RootStackParamList } from '../navigation/types';
import { MaintenanceRecord } from '../types/models';
import { formatCurrencyTR, formatKmTR } from '../utils/formatters';

export function VehicleDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'VehicleDetail'>>();
  const { vehicles, records, removeVehicle, removeMaintenance } = useGarage();

  const [previewInvoice, setPreviewInvoice] = useState<{
    path: string;
    title: string;
  } | null>(null);

  const vehicle = useMemo(
    () => vehicles.find((v) => v.id === route.params.vehicleId),
    [vehicles, route.params.vehicleId]
  );

  const vehicleRecords = useMemo(
    () => records.filter((r) => r.vehicle_id === route.params.vehicleId),
    [records, route.params.vehicleId]
  );

  const totalSpend = useMemo(
    () => vehicleRecords.reduce((acc, r) => acc + (Number(r.cost) || 0), 0),
    [vehicleRecords]
  );

  if (!vehicle) {
    return (
      <View style={styles.missing}>
        <EmptyState
          icon="alert-circle-outline"
          title="Araç bulunamadı"
          description="Bu araç silinmiş veya erişilemiyor olabilir."
          actionLabel="Garaja Dön"
          onAction={() => navigation.goBack()}
        />
      </View>
    );
  }

  const confirmDeleteVehicle = () => {
    Alert.alert(
      'Aracı Sil',
      `${vehicle.make} ${vehicle.model} ve bu araca bağlı tüm bakım kayıtları kalıcı olarak silinecek. Devam etmek istiyor musunuz?`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeVehicle(vehicle.id);
              navigation.goBack();
            } catch (err) {
              Alert.alert(
                'Hata',
                err instanceof Error ? err.message : 'Araç silinemedi.'
              );
            }
          },
        },
      ]
    );
  };

  const confirmDeleteMaintenance = (record: MaintenanceRecord) => {
    Alert.alert(
      'Bakım Kaydını Sil',
      `"${record.maintenance_type}" kaydını silmek istediğinize emin misiniz?`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeMaintenance(record);
            } catch (err) {
              Alert.alert(
                'Hata',
                err instanceof Error ? err.message : 'Bakım kaydı silinemedi.'
              );
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={vehicleRecords}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View>
            <View style={styles.heroCard}>
              <View style={styles.heroTop}>
                <View style={styles.heroInfo}>
                  <Text style={styles.typePill}>
                    {VEHICLE_TYPE_LABELS[vehicle.vehicle_type]}
                  </Text>
                  <Text style={styles.vehicleTitle}>
                    {vehicle.make} {vehicle.model}
                  </Text>
                  <Text style={styles.vehicleMeta}>
                    {[vehicle.year ? String(vehicle.year) : null, vehicle.plate]
                      .filter(Boolean)
                      .join(' • ') || 'Detay girilmemiş'}
                  </Text>
                </View>

                <View style={styles.heroActions}>
                  <Pressable
                    onPress={() =>
                      navigation.navigate('VehicleForm', { vehicleId: vehicle.id })
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Aracı düzenle"
                    style={styles.roundBtn}
                  >
                    <Ionicons name="create-outline" size={20} color={COLORS.white} />
                  </Pressable>
                  <Pressable
                    onPress={confirmDeleteVehicle}
                    accessibilityRole="button"
                    accessibilityLabel="Aracı sil"
                    style={[styles.roundBtn, styles.roundBtnDanger]}
                  >
                    <Ionicons name="trash-outline" size={20} color={COLORS.white} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.metricsRow}>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Güncel KM</Text>
                  <Text style={styles.metricValue}>
                    {formatKmTR(vehicle.mileage)}
                  </Text>
                </View>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Toplam Harcama</Text>
                  <Text style={styles.metricValue}>
                    {formatCurrencyTR(totalSpend)}
                  </Text>
                </View>
              </View>

              {vehicle.notes ? (
                <Text style={styles.vehicleNotes}>{vehicle.notes}</Text>
              ) : null}
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                Bakım Geçmişi ({vehicleRecords.length})
              </Text>
              <Button
                title="+ Bakım Ekle"
                variant="accent"
                onPress={() =>
                  navigation.navigate('MaintenanceForm', { vehicleId: vehicle.id })
                }
                style={styles.addMaintenanceBtn}
              />
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <MaintenanceCard
            record={item}
            onEdit={() =>
              navigation.navigate('MaintenanceForm', {
                vehicleId: vehicle.id,
                recordId: item.id,
              })
            }
            onDelete={() => confirmDeleteMaintenance(item)}
            onViewInvoice={
              item.invoice_path
                ? () =>
                    setPreviewInvoice({
                      path: item.invoice_path!,
                      title: `${item.maintenance_type} - Fatura`,
                    })
                : undefined
            }
          />
        )}
        ListEmptyComponent={
          <EmptyState
            icon="construct-outline"
            title="Bu araç için bakım kaydı yok"
            description="İlk bakım kaydını ekleyip tutar, sonraki bakım tarihi/km ve fatura fotoğrafını kaydedin."
            actionLabel="Bakım Kaydı Ekle"
            onAction={() =>
              navigation.navigate('MaintenanceForm', { vehicleId: vehicle.id })
            }
          />
        }
      />

      <InvoicePreviewModal
        visible={Boolean(previewInvoice)}
        invoicePath={previewInvoice?.path ?? null}
        title={previewInvoice?.title}
        onClose={() => setPreviewInvoice(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  missing: {
    flex: 1,
    backgroundColor: COLORS.background,
    padding: SPACING.lg,
    justifyContent: 'center',
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: 36,
  },
  heroCard: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  heroInfo: {
    flex: 1,
  },
  typePill: {
    alignSelf: 'flex-start',
    fontSize: 12,
    fontWeight: '700',
    color: '#FDE68A',
    backgroundColor: '#78350F',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
    marginBottom: 6,
  },
  vehicleTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.white,
  },
  vehicleMeta: {
    fontSize: 13,
    color: '#CBD5E1',
    marginTop: 4,
  },
  heroActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundBtnDanger: {
    backgroundColor: '#7F1D1D',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.lg,
  },
  metricBox: {
    flex: 1,
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  metricLabel: {
    fontSize: 12,
    color: '#94A3B8',
  },
  metricValue: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.white,
    marginTop: 4,
  },
  vehicleNotes: {
    marginTop: SPACING.md,
    fontSize: 13,
    color: '#CBD5E1',
    lineHeight: 19,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.text,
  },
  addMaintenanceBtn: {
    minHeight: 40,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
  },
});
