import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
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
import { DatePickerField } from '../components/DatePickerField';
import { FormInput } from '../components/FormInput';
import {
  COST_CATEGORY_LABELS,
  inferCostCategory,
  resolveServiceCategoryId,
  SERVICE_CATEGORIES,
} from '../constants/maintenance';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useGarage } from '../context/GarageContext';
import { generateClientRequestId } from '../lib/offlineQueue';
import { supabase } from '../lib/supabase';
import { RootStackParamList } from '../navigation/types';
import {
  captureImageWithCamera,
  executeWithSafeAttachmentCommit,
  pickImageFromGallery,
  PreparedImage,
} from '../services/imageService';
import {
  deleteInvoicePhoto,
  getInvoiceSignedUrl,
  uploadInvoicePhoto,
} from '../services/storageService';
import { CostCategory, ServiceTemplate } from '../types/models';
import {
  getTodayIsoDate,
  isValidIsoDate,
  parseDecimalInput,
  parseIntegerInput,
} from '../utils/formatters';
import { validateMaintenanceInput } from '../utils/validators';

const COST_CATEGORIES: CostCategory[] = [
  'maintenance',
  'repair',
  'tires',
  'insurance',
  'inspection',
  'tax',
  'accessory',
  'other',
];

function addDaysToIso(isoDate: string, days: number): string {
  if (!isValidIsoDate(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return getTodayIsoDate(dt);
}

export function MaintenanceFormScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'MaintenanceForm'>>();
  const { user } = useAuth();
  const { vehicles, records, templates, addMaintenance, editMaintenance } =
    useGarage();

  const existing = useMemo(
    () =>
      route.params?.recordId
        ? records.find((r) => r.id === route.params.recordId)
        : undefined,
    [records, route.params?.recordId]
  );

  const initialVehicleId =
    existing?.vehicle_id ?? route.params?.vehicleId ?? vehicles[0]?.id ?? '';

  const [vehicleId, setVehicleId] = useState(initialVehicleId);
  const [maintenanceDate, setMaintenanceDate] = useState(
    existing?.maintenance_date ?? getTodayIsoDate()
  );
  const [serviceCategoryId, setServiceCategoryId] = useState<string>(
    existing
      ? resolveServiceCategoryId(
          existing.service_category_id,
          existing.maintenance_type
        )
      : SERVICE_CATEGORIES[0].id
  );
  const [maintenanceType, setMaintenanceType] = useState(
    existing?.maintenance_type ?? SERVICE_CATEGORIES[0].label
  );
  const [costCategory, setCostCategory] = useState<CostCategory>(
    existing
      ? inferCostCategory(
          existing.cost_category,
          resolveServiceCategoryId(
            existing.service_category_id,
            existing.maintenance_type
          )
        )
      : 'maintenance'
  );
  const [costText, setCostText] = useState(existing ? String(existing.cost) : '');
  const [mileageText, setMileageText] = useState(
    existing?.mileage_at_service !== null &&
      existing?.mileage_at_service !== undefined
      ? String(existing.mileage_at_service)
      : ''
  );
  const [provider, setProvider] = useState(existing?.provider ?? '');
  const [parts, setParts] = useState(existing?.parts ?? '');
  const [nextDate, setNextDate] = useState(existing?.next_service_date ?? '');
  const [nextKmText, setNextKmText] = useState(
    existing?.next_service_km !== null && existing?.next_service_km !== undefined
      ? String(existing.next_service_km)
      : ''
  );
  const [notes, setNotes] = useState(existing?.notes ?? '');

  const [pickedImage, setPickedImage] = useState<PreparedImage | null>(null);
  const [existingInvoicePath] = useState<string | null>(
    existing?.invoice_path ?? null
  );
  const [existingInvoiceUrl, setExistingInvoiceUrl] = useState<string | null>(
    null
  );
  const [removeExistingInvoice, setRemoveExistingInvoice] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === vehicleId),
    [vehicles, vehicleId]
  );

  const matchingTemplates = useMemo(
    () =>
      selectedVehicle
        ? templates.filter((t) => t.vehicle_type === selectedVehicle.vehicle_type)
        : templates,
    [selectedVehicle, templates]
  );

  useEffect(() => {
    if (!existingInvoicePath) {
      setExistingInvoiceUrl(null);
      return;
    }
    let cancelled = false;
    getInvoiceSignedUrl(supabase, existingInvoicePath, 3600)
      .then((url) => {
        if (!cancelled) setExistingInvoiceUrl(url);
      })
      .catch(() => {
        if (!cancelled) setExistingInvoiceUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [existingInvoicePath]);

  const applyTemplate = (tpl: ServiceTemplate) => {
    setServiceCategoryId(tpl.service_category_id);
    setMaintenanceType(tpl.name);
    setCostCategory(inferCostCategory(undefined, tpl.service_category_id));
    if (tpl.default_notes && !notes.trim()) {
      setNotes(tpl.default_notes);
    }
    const baseKm =
      parseIntegerInput(mileageText) ?? selectedVehicle?.mileage ?? null;
    if (tpl.interval_km && baseKm !== null) {
      setNextKmText(String(baseKm + tpl.interval_km));
    }
    if (tpl.interval_days && isValidIsoDate(maintenanceDate)) {
      setNextDate(addDaysToIso(maintenanceDate, tpl.interval_days));
    }
  };

  const handleSelectImage = async (source: 'gallery' | 'camera') => {
    try {
      const prepared =
        source === 'camera'
          ? await captureImageWithCamera()
          : await pickImageFromGallery();
      if (prepared) {
        setPickedImage(prepared);
        setRemoveExistingInvoice(false);
      }
    } catch (err) {
      Alert.alert(
        'Görsel Seçilemedi',
        err instanceof Error ? err.message : 'Fatura görseli alınamadı.'
      );
    }
  };

  const handleClearImage = () => {
    setPickedImage(null);
    if (existingInvoicePath) {
      setRemoveExistingInvoice(true);
    }
  };

  const handleSave = async () => {
    const parsedCost = parseDecimalInput(costText);
    const parsedMileage = mileageText.trim()
      ? parseIntegerInput(mileageText)
      : null;
    const parsedNextKm = nextKmText.trim() ? parseIntegerInput(nextKmText) : null;

    const resolvedCatId = resolveServiceCategoryId(
      serviceCategoryId,
      maintenanceType
    );

    const draftInput = {
      vehicle_id: vehicleId,
      maintenance_date: maintenanceDate.trim(),
      maintenance_type: maintenanceType.trim(),
      service_category_id: resolvedCatId,
      cost_category: costCategory,
      cost: parsedCost ?? -1,
      mileage_at_service:
        mileageText.trim() && parsedMileage === null ? -1 : parsedMileage,
      provider: provider.trim() || null,
      parts: parts.trim() || null,
      notes: notes.trim() || null,
      next_service_date: nextDate.trim() || null,
      next_service_km:
        nextKmText.trim() && parsedNextKm === null ? -1 : parsedNextKm,
      invoice_path: existingInvoicePath,
    };

    const validation = validateMaintenanceInput(draftInput);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    if (!user) {
      Alert.alert('Oturum Gerekli', 'Kayıt yapmak için giriş yapmanız gerekiyor.');
      return;
    }

    setErrors({});
    setSaving(true);
    const reqId = generateClientRequestId('mnt');
    try {
      await executeWithSafeAttachmentCommit({
        existingPath: existingInvoicePath,
        removeExisting: removeExistingInvoice,
        hasNewAttachment: Boolean(pickedImage),
        uploadNew: () =>
          uploadInvoicePhoto(supabase, {
            userId: user.id,
            vehicleId,
            localUri: pickedImage!.uri,
            base64: pickedImage!.base64,
            mimeType: pickedImage!.mimeType,
            prefix: 'fatura',
            deterministicKey: reqId,
          }),
        commitRecord: (finalInvoicePath) => {
          const payload = {
            ...draftInput,
            invoice_path: finalInvoicePath,
            client_request_id: reqId,
          };
          return existing
            ? editMaintenance(existing.id, payload)
            : addMaintenance(payload);
        },
        deleteStorageObject: (path) => deleteInvoicePhoto(supabase, path, user.id),
        isPathStillReferenced: (path) =>
          records.some((r) => r.id !== existing?.id && r.invoice_path === path),
      });

      navigation.goBack();
    } catch (err) {
      Alert.alert(
        'Kaydedilemedi',
        err instanceof Error ? err.message : 'Bakım kaydı kaydedilemedi.'
      );
    } finally {
      setSaving(false);
    }
  };

  const previewUri =
    pickedImage?.uri ?? (!removeExistingInvoice ? existingInvoiceUrl : null);

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.sectionLabel}>Araç Seçimi *</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {vehicles.map((v) => {
            const active = vehicleId === v.id;
            return (
              <Pressable
                key={v.id}
                onPress={() => setVehicleId(v.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {v.make} {v.model}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {errors.vehicle_id ? (
          <Text style={styles.errorText}>{errors.vehicle_id}</Text>
        ) : null}

        {matchingTemplates.length > 0 ? (
          <View style={styles.templateBox}>
            <Text style={styles.sectionLabel}>Şablonlarımdan Uygula</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {matchingTemplates.map((tpl) => (
                <Pressable
                  key={tpl.id}
                  onPress={() => applyTemplate(tpl)}
                  style={styles.tplChip}
                >
                  <Text style={styles.tplChipText}>{tpl.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        <DatePickerField
          label="Bakım Tarihi"
          required
          value={maintenanceDate}
          onChange={setMaintenanceDate}
          error={errors.maintenance_date}
        />

        <Text style={styles.sectionLabel}>Bakım Kategorisi</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {SERVICE_CATEGORIES.map((cat) => {
            const active = serviceCategoryId === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => {
                  setServiceCategoryId(cat.id);
                  setMaintenanceType(cat.label);
                  setCostCategory(cat.defaultCostCategory);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {cat.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <FormInput
          label="Bakım Türü / Başlık"
          required
          value={maintenanceType}
          onChangeText={(txt) => {
            setMaintenanceType(txt);
            const matched = SERVICE_CATEGORIES.find(
              (c) => c.label.toLowerCase() === txt.trim().toLowerCase()
            );
            setServiceCategoryId(
              matched ? matched.id : resolveServiceCategoryId(null, txt)
            );
          }}
          placeholder="Örn. Yağ ve Filtre Değişimi"
          error={errors.maintenance_type}
        />

        <Text style={styles.sectionLabel}>Harcama Kategorisi</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {COST_CATEGORIES.map((cc) => {
            const active = costCategory === cc;
            return (
              <Pressable
                key={cc}
                onPress={() => setCostCategory(cc)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {COST_CATEGORY_LABELS[cc]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.row}>
          <View style={styles.half}>
            <FormInput
              label="Tutar (₺)"
              required
              value={costText}
              onChangeText={setCostText}
              placeholder="Örn. 3500"
              keyboardType="decimal-pad"
              error={errors.cost}
            />
          </View>
          <View style={styles.half}>
            <FormInput
              label="İşlem Kilometresi"
              value={mileageText}
              onChangeText={setMileageText}
              placeholder="Örn. 45000"
              keyboardType="number-pad"
              error={errors.mileage_at_service}
            />
          </View>
        </View>

        <FormInput
          label="Servis / Usta"
          value={provider}
          onChangeText={setProvider}
          placeholder="Örn. Yetkili Servis veya Özel Usta"
          error={errors.provider}
        />

        <FormInput
          label="Kullanılan Parçalar"
          value={parts}
          onChangeText={setParts}
          placeholder="Örn. Motul 7100 10W-40, OEM Yağ Filtresi"
          error={errors.parts}
        />

        <View style={styles.subCard}>
          <Text style={styles.subCardTitle}>
            Sonraki Bakım Hatırlatması (Opsiyonel)
          </Text>
          <DatePickerField
            label="Sonraki Bakım Tarihi"
            value={nextDate}
            onChange={setNextDate}
            allowClear
            error={errors.next_service_date}
          />
          <FormInput
            label="Sonraki Bakım KM"
            value={nextKmText}
            onChangeText={setNextKmText}
            placeholder="Örn. 55000"
            keyboardType="number-pad"
            error={errors.next_service_km}
          />
        </View>

        <FormInput
          label="Notlar"
          value={notes}
          onChangeText={setNotes}
          placeholder="İşçilik detayları, garanti notları..."
          multiline
          numberOfLines={3}
        />

        <View style={styles.invoiceCard}>
          <View style={styles.invoiceHeader}>
            <Ionicons name="receipt-outline" size={20} color={COLORS.primary} />
            <Text style={styles.invoiceTitle}>
              Fatura Fotoğrafı (Kamera veya Galeri)
            </Text>
          </View>
          <Text style={styles.invoiceHint}>
            Görsel yüklenmeden önce otomatik boyutlandırılıp sıkıştırılır ve
            yalnızca sizin özel klasörünüze kaydedilir.
          </Text>

          {previewUri ? (
            <View style={styles.previewContainer}>
              <Image
                source={{ uri: previewUri }}
                style={styles.previewImage}
                resizeMode="cover"
                accessibilityLabel="Seçilen fatura fotoğrafı önizlemesi"
              />
              <Button
                title="Fotoğrafı Kaldır"
                variant="danger"
                onPress={handleClearImage}
              />
            </View>
          ) : null}

          <View style={styles.row}>
            <Button
              title="Kamera"
              variant="secondary"
              onPress={() => void handleSelectImage('camera')}
              style={styles.flex}
              testID="capture-invoice-button"
            />
            <Button
              title="Galeri"
              variant="secondary"
              onPress={() => void handleSelectImage('gallery')}
              style={styles.flex}
              testID="pick-invoice-button"
            />
          </View>
        </View>

        <Button
          title={existing ? 'Bakım Kaydını Güncelle' : 'Bakım Kaydını Kaydet'}
          onPress={() => void handleSave()}
          variant="accent"
          loading={saving}
          style={styles.saveBtn}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, paddingBottom: 44 },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 8,
  },
  chipsRow: { gap: SPACING.sm, paddingBottom: SPACING.md },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  templateBox: { marginBottom: SPACING.xs },
  tplChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.accentSoft,
  },
  tplChipText: { fontSize: 12, fontWeight: '700', color: COLORS.accentText },
  errorText: { color: COLORS.danger, fontSize: 12, marginBottom: SPACING.md },
  row: { flexDirection: 'row', gap: SPACING.md },
  half: { flex: 1 },
  subCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.md,
  },
  subCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
    marginBottom: SPACING.sm,
  },
  invoiceCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.lg,
    gap: SPACING.sm,
  },
  invoiceHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  invoiceTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  invoiceHint: { fontSize: 12, color: COLORS.textMuted, lineHeight: 17 },
  previewContainer: { gap: SPACING.sm },
  previewImage: {
    width: '100%',
    height: 200,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
  },
  saveBtn: { marginTop: SPACING.xs },
});
