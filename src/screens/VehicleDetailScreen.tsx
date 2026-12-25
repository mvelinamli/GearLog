import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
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
import { QuickMileageModal } from '../components/QuickMileageModal';
import {
  DOCUMENT_TYPE_LABELS,
  VEHICLE_TYPE_LABELS,
} from '../constants/maintenance';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useGarage } from '../context/GarageContext';
import { RootStackParamList } from '../navigation/types';
import { exportAndShareServiceHistoryPdf } from '../services/pdfService';
import { FuelLog, MaintenanceRecord, VehicleDocument } from '../types/models';
import { formatCurrencyTR, formatDateTR, formatKmTR } from '../utils/formatters';
import { computeVehicleFuelSummary } from '../utils/fuelStats';

type DashboardTab = 'maintenance' | 'fuel' | 'documents';

export function VehicleDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'VehicleDetail'>>();
  const {
    vehicles,
    records,
    documents,
    fuelLogs,
    quickAdvanceMileage,
    correctMileage,
    removeVehicle,
    removeMaintenance,
    removeDocument,
    removeFuelLog,
  } = useGarage();

  const [activeTab, setActiveTab] = useState<DashboardTab>('maintenance');
  const [mileageModalOpen, setMileageModalOpen] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [previewFile, setPreviewFile] = useState<{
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

  const vehicleDocs = useMemo(
    () => documents.filter((d) => d.vehicle_id === route.params.vehicleId),
    [documents, route.params.vehicleId]
  );

  const vehicleFuelLogs = useMemo(
    () => fuelLogs.filter((f) => f.vehicle_id === route.params.vehicleId),
    [fuelLogs, route.params.vehicleId]
  );

  const fuelSummary = useMemo(
    () => computeVehicleFuelSummary(route.params.vehicleId, fuelLogs),
    [route.params.vehicleId, fuelLogs]
  );

  const totalTco = useMemo(() => {
    const maint = vehicleRecords.reduce((s, r) => s + (Number(r.cost) || 0), 0);
    const docs = vehicleDocs
      .filter((d) => d.include_in_tco)
      .reduce((s, d) => s + (Number(d.cost) || 0), 0);
    return maint + fuelSummary.totalFuelCost + docs;
  }, [vehicleRecords, vehicleDocs, fuelSummary.totalFuelCost]);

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

  const handleSharePdf = async () => {
    setSharingPdf(true);
    try {
      await exportAndShareServiceHistoryPdf({
        vehicle,
        records: vehicleRecords,
        documents: vehicleDocs,
        fuelLogs: vehicleFuelLogs,
      });
    } catch (err) {
      Alert.alert(
        'PDF Paylaşılamadı',
        err instanceof Error ? err.message : 'PDF oluşturulamadı.'
      );
    } finally {
      setSharingPdf(false);
    }
  };

  const confirmDeleteVehicle = () => {
    Alert.alert(
      'Aracı Sil',
      `${vehicle.make} ${vehicle.model} ve bu araca bağlı tüm bakım, yakıt ve belge kayıtları kalıcı olarak silinecek.`,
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
    Alert.alert('Bakım Kaydını Sil', `"${record.maintenance_type}" silinsin mi?`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () => void removeMaintenance(record),
      },
    ]);
  };

  const confirmDeleteDoc = (doc: VehicleDocument) => {
    Alert.alert('Belgeyi Sil', `"${doc.title}" silinsin mi?`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () => void removeDocument(doc),
      },
    ]);
  };

  const confirmDeleteFuel = (log: FuelLog) => {
    Alert.alert('Yakıt Kaydını Sil', `${formatDateTR(log.fill_date)} kaydı silinsin mi?`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () => void removeFuelLog(log),
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.listContent}>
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
            <Pressable
              onPress={() => setMileageModalOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Hızlı kilometre güncelle"
              style={styles.metricBox}
            >
              <Text style={styles.metricLabel}>Güncel KM (Güncelle ✎)</Text>
              <Text style={styles.metricValue}>{formatKmTR(vehicle.mileage)}</Text>
            </Pressable>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Toplam Maliyet (TCO)</Text>
              <Text style={styles.metricValue}>{formatCurrencyTR(totalTco)}</Text>
            </View>
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Ort. Yakıt Tüketimi</Text>
              <Text style={styles.metricValue}>
                {fuelSummary.averageLitersPer100Km !== null
                  ? `${fuelSummary.averageLitersPer100Km} L/100km`
                  : 'Tam depo bekleniyor'}
              </Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Kayıtlar</Text>
              <Text style={styles.metricValue}>
                {vehicleRecords.length} Bakım • {vehicleDocs.length} Belge
              </Text>
            </View>
          </View>

          <View style={styles.quickActionsRow}>
            <Button
              title="Hızlı KM / OCR"
              variant="accent"
              onPress={() => setMileageModalOpen(true)}
              style={styles.quickActionBtn}
            />
            <Button
              title="PDF Servis Paylaş"
              variant="secondary"
              loading={sharingPdf}
              onPress={() => void handleSharePdf()}
              style={styles.quickActionBtn}
            />
          </View>
        </View>

        <View style={styles.segmented} accessibilityRole="tablist">
          {(
            [
              { key: 'maintenance', label: `Bakım (${vehicleRecords.length})` },
              { key: 'fuel', label: `Yakıt (${vehicleFuelLogs.length})` },
              { key: 'documents', label: `Belge (${vehicleDocs.length})` },
            ] as const
          ).map((t) => (
            <Pressable
              key={t.key}
              onPress={() => setActiveTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === t.key }}
              style={[styles.segTab, activeTab === t.key && styles.segTabActive]}
            >
              <Text
                style={[
                  styles.segText,
                  activeTab === t.key && styles.segTextActive,
                ]}
              >
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {activeTab === 'maintenance' ? (
          <View>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Bakım Geçmişi</Text>
              <Button
                title="+ Bakım Ekle"
                variant="accent"
                onPress={() =>
                  navigation.navigate('MaintenanceForm', { vehicleId: vehicle.id })
                }
                style={styles.smallBtn}
              />
            </View>
            {vehicleRecords.length === 0 ? (
              <EmptyState
                icon="construct-outline"
                title="Bakım kaydı yok"
                description="İlk bakım kaydını ekleyip tutar, servis, parça ve fatura fotoğrafını saklayın."
                actionLabel="Bakım Ekle"
                onAction={() =>
                  navigation.navigate('MaintenanceForm', { vehicleId: vehicle.id })
                }
              />
            ) : (
              vehicleRecords.map((item) => (
                <MaintenanceCard
                  key={item.id}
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
                          setPreviewFile({
                            path: item.invoice_path!,
                            title: `${item.maintenance_type} - Fatura`,
                          })
                      : undefined
                  }
                />
              ))
            )}
          </View>
        ) : null}

        {activeTab === 'fuel' ? (
          <View>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Yakıt Kayıtları</Text>
              <Button
                title="+ Yakıt Ekle"
                variant="accent"
                onPress={() =>
                  navigation.navigate('FuelForm', { vehicleId: vehicle.id })
                }
                style={styles.smallBtn}
              />
            </View>
            {vehicleFuelLogs.length === 0 ? (
              <EmptyState
                icon="speedometer-outline"
                title="Yakıt kaydı yok"
                description="Tam ve kısmi yakıt dolumlarınızı kaydederek gerçek L/100km tüketiminizi takip edin."
                actionLabel="Yakıt Ekle"
                onAction={() =>
                  navigation.navigate('FuelForm', { vehicleId: vehicle.id })
                }
              />
            ) : (
              vehicleFuelLogs.map((log) => (
                <View key={log.id} style={styles.itemCard}>
                  <View style={styles.itemTop}>
                    <View style={styles.heroInfo}>
                      <Text style={styles.itemTitle}>
                        {formatDateTR(log.fill_date)} • {log.liters} L
                      </Text>
                      <Text style={styles.itemSub}>
                        {formatKmTR(log.odometer_km)} •{' '}
                        {log.is_full_tank ? 'Tam Depo' : 'Kısmi Dolum'}
                        {log.station ? ` • ${log.station}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.itemCost}>
                      {formatCurrencyTR(log.total_cost)}
                    </Text>
                  </View>
                  <View style={styles.itemActions}>
                    <Pressable
                      onPress={() =>
                        navigation.navigate('FuelForm', {
                          vehicleId: vehicle.id,
                          logId: log.id,
                        })
                      }
                    >
                      <Text style={styles.editLink}>Düzenle</Text>
                    </Pressable>
                    <Pressable onPress={() => confirmDeleteFuel(log)}>
                      <Text style={styles.deleteLink}>Sil</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === 'documents' ? (
          <View>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Araç Belgeleri</Text>
              <Button
                title="+ Belge Ekle"
                variant="accent"
                onPress={() =>
                  navigation.navigate('DocumentForm', { vehicleId: vehicle.id })
                }
                style={styles.smallBtn}
              />
            </View>
            {vehicleDocs.length === 0 ? (
              <EmptyState
                icon="document-text-outline"
                title="Belge kaydı yok"
                description="Muayene, trafik sigortası, kasko veya garanti belgelerinizi bitiş tarihi ve özel fotoğrafıyla saklayın."
                actionLabel="Belge Ekle"
                onAction={() =>
                  navigation.navigate('DocumentForm', { vehicleId: vehicle.id })
                }
              />
            ) : (
              vehicleDocs.map((doc) => (
                <View key={doc.id} style={styles.itemCard}>
                  <View style={styles.itemTop}>
                    <View style={styles.heroInfo}>
                      <Text style={styles.itemTitle}>{doc.title}</Text>
                      <Text style={styles.itemSub}>
                        {DOCUMENT_TYPE_LABELS[doc.doc_type]}
                        {doc.provider ? ` • ${doc.provider}` : ''}
                      </Text>
                      {doc.expiry_date ? (
                        <Text style={styles.expiryText}>
                          Bitiş: {formatDateTR(doc.expiry_date)}
                        </Text>
                      ) : null}
                    </View>
                    {doc.cost > 0 ? (
                      <Text style={styles.itemCost}>
                        {formatCurrencyTR(doc.cost)}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.itemActions}>
                    {doc.document_path ? (
                      <Pressable
                        onPress={() =>
                          setPreviewFile({
                            path: doc.document_path!,
                            title: doc.title,
                          })
                        }
                      >
                        <Text style={styles.invoiceLink}>Belgeyi Gör</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() =>
                        navigation.navigate('DocumentForm', {
                          vehicleId: vehicle.id,
                          docId: doc.id,
                        })
                      }
                    >
                      <Text style={styles.editLink}>Düzenle</Text>
                    </Pressable>
                    <Pressable onPress={() => confirmDeleteDoc(doc)}>
                      <Text style={styles.deleteLink}>Sil</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}
      </ScrollView>

      <QuickMileageModal
        visible={mileageModalOpen}
        vehicle={vehicle}
        onClose={() => setMileageModalOpen(false)}
        onAdvanceMileage={async (km) => {
          await quickAdvanceMileage(vehicle.id, km);
        }}
        onCorrectMileage={async (km, reason) => {
          await correctMileage(vehicle.id, km, reason, vehicle.version);
        }}
      />

      <InvoicePreviewModal
        visible={Boolean(previewFile)}
        invoicePath={previewFile?.path ?? null}
        title={previewFile?.title}
        onClose={() => setPreviewFile(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  missing: {
    flex: 1,
    backgroundColor: COLORS.background,
    padding: SPACING.lg,
    justifyContent: 'center',
  },
  listContent: { padding: SPACING.lg, paddingBottom: 36 },
  heroCard: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  heroInfo: { flex: 1 },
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
  vehicleTitle: { fontSize: 22, fontWeight: '800', color: COLORS.white },
  vehicleMeta: { fontSize: 13, color: '#CBD5E1', marginTop: 4 },
  heroActions: { flexDirection: 'row', gap: SPACING.sm },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundBtnDanger: { backgroundColor: '#7F1D1D' },
  metricsRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  metricBox: {
    flex: 1,
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
  },
  metricLabel: { fontSize: 11, color: '#94A3B8' },
  metricValue: { fontSize: 14, fontWeight: '800', color: COLORS.white, marginTop: 3 },
  quickActionsRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
  quickActionBtn: { flex: 1, minHeight: 42, paddingVertical: 8 },
  segmented: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.md,
    padding: 4,
    marginBottom: SPACING.md,
  },
  segTab: {
    flex: 1,
    minHeight: 38,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segTabActive: { backgroundColor: COLORS.surface },
  segText: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  segTextActive: { color: COLORS.primary, fontWeight: '700' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: COLORS.text },
  smallBtn: { minHeight: 38, paddingHorizontal: SPACING.md, paddingVertical: 6 },
  itemCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.sm,
  },
  itemTop: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.sm },
  itemTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  itemSub: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  expiryText: { fontSize: 12, color: COLORS.info, fontWeight: '600', marginTop: 4 },
  itemCost: { fontSize: 15, fontWeight: '800', color: COLORS.primary },
  itemActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.md,
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  invoiceLink: { fontSize: 13, fontWeight: '700', color: COLORS.accentText },
  editLink: { fontSize: 13, fontWeight: '600', color: COLORS.primary },
  deleteLink: { fontSize: 13, fontWeight: '600', color: COLORS.danger },
});
