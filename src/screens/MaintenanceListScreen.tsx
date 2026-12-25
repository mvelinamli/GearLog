import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { EmptyState } from '../components/EmptyState';
import { InvoicePreviewModal } from '../components/InvoicePreviewModal';
import { MaintenanceCard } from '../components/MaintenanceCard';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useGarage } from '../context/GarageContext';
import { RootStackParamList } from '../navigation/types';
import { MaintenanceRecord } from '../types/models';
import { buildVehicleLabel } from '../utils/stats';

export function MaintenanceListScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const {
    vehicles,
    records,
    loading,
    refreshing,
    error,
    refreshAll,
    removeMaintenance,
  } = useGarage();
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('all');
  const [previewInvoice, setPreviewInvoice] = useState<{
    path: string;
    title: string;
  } | null>(null);

  const vehicleLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of vehicles) {
      map.set(v.id, buildVehicleLabel(v));
    }
    return map;
  }, [vehicles]);

  const filteredRecords = useMemo(() => {
    if (selectedVehicleId === 'all') return records;
    return records.filter((r) => r.vehicle_id === selectedVehicleId);
  }, [records, selectedVehicleId]);

  const handleAddMaintenance = () => {
    if (vehicles.length === 0) {
      Alert.alert(
        'Önce Araç Ekleyin',
        'Bakım kaydı oluşturmadan önce garajınıza en az bir araç eklemelisiniz.',
        [
          { text: 'Vazgeç', style: 'cancel' },
          {
            text: 'Araç Ekle',
            onPress: () => navigation.navigate('VehicleForm', {}),
          },
        ]
      );
      return;
    }
    navigation.navigate('MaintenanceForm', {
      vehicleId: selectedVehicleId !== 'all' ? selectedVehicleId : undefined,
    });
  };

  const confirmDelete = (record: MaintenanceRecord) => {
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
                err instanceof Error ? err.message : 'Kayıt silinemedi.'
              );
            }
          },
        },
      ]
    );
  };

  if (loading && records.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingText}>Bakım kayıtları yükleniyor...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={filteredRecords}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refreshAll}
            tintColor={COLORS.accent}
          />
        }
        ListHeaderComponent={
          <View>
            <View style={styles.topBar}>
              <View>
                <Text style={styles.heading}>Bakım Kayıtları</Text>
                <Text style={styles.subheading}>
                  Toplam {filteredRecords.length} kayıt listeleniyor
                </Text>
              </View>
              <Pressable
                onPress={handleAddMaintenance}
                accessibilityRole="button"
                accessibilityLabel="Yeni bakım kaydı ekle"
                style={styles.addBtn}
              >
                <Ionicons name="add" size={20} color={COLORS.white} />
                <Text style={styles.addBtnText}>Bakım Ekle</Text>
              </Pressable>
            </View>

            {vehicles.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                <Pressable
                  onPress={() => setSelectedVehicleId('all')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: selectedVehicleId === 'all' }}
                  style={[
                    styles.pill,
                    selectedVehicleId === 'all' && styles.pillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      selectedVehicleId === 'all' && styles.pillTextActive,
                    ]}
                  >
                    Tüm Araçlar
                  </Text>
                </Pressable>
                {vehicles.map((v) => {
                  const active = selectedVehicleId === v.id;
                  return (
                    <Pressable
                      key={v.id}
                      onPress={() => setSelectedVehicleId(v.id)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      style={[styles.pill, active && styles.pillActive]}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          active && styles.pillTextActive,
                        ]}
                      >
                        {v.make} {v.model}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {error ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorBannerText}>{error}</Text>
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <MaintenanceCard
            record={item}
            vehicleLabel={vehicleLabelMap.get(item.vehicle_id)}
            onEdit={() =>
              navigation.navigate('MaintenanceForm', {
                vehicleId: item.vehicle_id,
                recordId: item.id,
              })
            }
            onDelete={() => confirmDelete(item)}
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
            title="Henüz bakım kaydı yok"
            description="Araçlarınıza ait yağ değişimi, muayene, lastik veya tamir kayıtlarını fatura fotoğrafıyla birlikte saklayın."
            actionLabel={vehicles.length > 0 ? 'Bakım Kaydı Ekle' : 'Önce Araç Ekle'}
            onAction={handleAddMaintenance}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
    gap: SPACING.md,
  },
  heading: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.text,
  },
  subheading: {
    fontSize: 13,
    color: COLORS.textSecondary,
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
  filterRow: {
    gap: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  pill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  pillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  pillTextActive: {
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
