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
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../components/Button';
import { FormInput } from '../components/FormInput';
import { MAINTENANCE_TYPES } from '../constants/maintenance';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useGarage } from '../context/GarageContext';
import { supabase } from '../lib/supabase';
import { RootStackParamList } from '../navigation/types';
import {
  deleteInvoicePhoto,
  getInvoiceSignedUrl,
  uploadInvoicePhoto,
} from '../services/storageService';
import {
  getTodayIsoDate,
  parseDecimalInput,
  parseIntegerInput,
} from '../utils/formatters';
import { validateMaintenanceInput } from '../utils/validators';

interface PickedImage {
  uri: string;
  base64?: string | null;
  mimeType?: string | null;
}

export function MaintenanceFormScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'MaintenanceForm'>>();
  const { user } = useAuth();
  const { vehicles, records, addMaintenance, editMaintenance } = useGarage();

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
  const [maintenanceType, setMaintenanceType] = useState(
    existing?.maintenance_type ?? MAINTENANCE_TYPES[0]
  );
  const [costText, setCostText] = useState(
    existing ? String(existing.cost) : ''
  );
  const [mileageText, setMileageText] = useState(
    existing?.mileage_at_service !== null && existing?.mileage_at_service !== undefined
      ? String(existing.mileage_at_service)
      : ''
  );
  const [nextDate, setNextDate] = useState(existing?.next_service_date ?? '');
  const [nextKmText, setNextKmText] = useState(
    existing?.next_service_km !== null && existing?.next_service_km !== undefined
      ? String(existing.next_service_km)
      : ''
  );
  const [notes, setNotes] = useState(existing?.notes ?? '');

  // Invoice photo state
  const [pickedImage, setPickedImage] = useState<PickedImage | null>(null);
  const [existingInvoicePath, setExistingInvoicePath] = useState<string | null>(
    existing?.invoice_path ?? null
  );
  const [existingInvoiceUrl, setExistingInvoiceUrl] = useState<string | null>(null);
  const [removeExistingInvoice, setRemoveExistingInvoice] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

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

  const handlePickFromGallery = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Galeri İzni Gerekli',
        'Fatura fotoğrafı seçebilmek için Ayarlar üzerinden fotoğraf galerisi izni vermeniz gerekiyor.'
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.75,
      base64: true,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      const asset = result.assets[0];
      setPickedImage({
        uri: asset.uri,
        base64: asset.base64,
        mimeType: asset.mimeType,
      });
      setRemoveExistingInvoice(false);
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

    const draftInput = {
      vehicle_id: vehicleId,
      maintenance_date: maintenanceDate.trim(),
      maintenance_type: maintenanceType.trim(),
      cost: parsedCost ?? -1,
      mileage_at_service:
        mileageText.trim() && parsedMileage === null ? -1 : parsedMileage,
      notes: notes.trim() || null,
      next_service_date: nextDate.trim() || null,
      next_service_km: nextKmText.trim() && parsedNextKm === null ? -1 : parsedNextKm,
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
    try {
      let finalInvoicePath: string | null = removeExistingInvoice
        ? null
        : existingInvoicePath;
      const oldPathToDelete =
        existingInvoicePath && (pickedImage || removeExistingInvoice)
          ? existingInvoicePath
          : null;

      if (pickedImage) {
        finalInvoicePath = await uploadInvoicePhoto(supabase, {
          userId: user.id,
          vehicleId,
          localUri: pickedImage.uri,
          base64: pickedImage.base64,
          mimeType: pickedImage.mimeType,
        });
      }

      const payload = {
        ...draftInput,
        invoice_path: finalInvoicePath,
      };

      if (existing) {
        await editMaintenance(existing.id, payload);
      } else {
        await addMaintenance(payload);
      }

      if (oldPathToDelete) {
        try {
          await deleteInvoicePhoto(supabase, oldPathToDelete);
        } catch {
          // Best-effort cleanup
        }
      }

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

  const previewUri = pickedImage?.uri ?? (!removeExistingInvoice ? existingInvoiceUrl : null);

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

        <View style={styles.dateRow}>
          <View style={styles.flex}>
            <FormInput
              label="Bakım Tarihi (YYYY-AA-GG)"
              required
              value={maintenanceDate}
              onChangeText={setMaintenanceDate}
              placeholder="2026-12-28"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
              error={errors.maintenance_date}
            />
          </View>
          <Pressable
            onPress={() => setMaintenanceDate(getTodayIsoDate())}
            accessibilityRole="button"
            accessibilityLabel="Bugünün tarihini doldur"
            style={styles.todayBtn}
          >
            <Text style={styles.todayBtnText}>Bugün</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionLabel}>Bakım Türü Hızlı Seçim</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {MAINTENANCE_TYPES.map((type) => {
            const active = maintenanceType === type;
            return (
              <Pressable
                key={type}
                onPress={() => setMaintenanceType(type)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {type}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <FormInput
          label="Bakım Türü"
          required
          value={maintenanceType}
          onChangeText={setMaintenanceType}
          placeholder="Örn. Yağ ve Filtre Değişimi"
          error={errors.maintenance_type}
        />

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

        <View style={styles.subCard}>
          <Text style={styles.subCardTitle}>Sonraki Bakım Hatırlatması (Opsiyonel)</Text>
          <View style={styles.row}>
            <View style={styles.half}>
              <FormInput
                label="Sonraki Tarih"
                value={nextDate}
                onChangeText={setNextDate}
                placeholder="YYYY-AA-GG"
                keyboardType="numbers-and-punctuation"
                maxLength={10}
                error={errors.next_service_date}
              />
            </View>
            <View style={styles.half}>
              <FormInput
                label="Sonraki KM"
                value={nextKmText}
                onChangeText={setNextKmText}
                placeholder="Örn. 55000"
                keyboardType="number-pad"
                error={errors.next_service_km}
              />
            </View>
          </View>
        </View>

        <FormInput
          label="Notlar"
          value={notes}
          onChangeText={setNotes}
          placeholder="Kullanılan yağ markası, servis adı, parça detayları..."
          multiline
          numberOfLines={3}
        />

        <View style={styles.invoiceCard}>
          <View style={styles.invoiceHeader}>
            <Ionicons name="receipt-outline" size={20} color={COLORS.primary} />
            <Text style={styles.invoiceTitle}>Fatura Fotoğrafı (Özel Depolama)</Text>
          </View>
          <Text style={styles.invoiceHint}>
            Seçtiğiniz fotoğraf yalnızca sizin hesabınıza özel şifreli klasöre
            yüklenir.
          </Text>

          {previewUri ? (
            <View style={styles.previewContainer}>
              <Image
                source={{ uri: previewUri }}
                style={styles.previewImage}
                resizeMode="cover"
                accessibilityLabel="Seçilen fatura fotoğrafı önizlemesi"
              />
              <View style={styles.previewActions}>
                <Button
                  title="Fotoğrafı Değiştir"
                  variant="secondary"
                  onPress={handlePickFromGallery}
                  style={styles.flex}
                />
                <Button
                  title="Kaldır"
                  variant="danger"
                  onPress={handleClearImage}
                />
              </View>
            </View>
          ) : (
            <Button
              title="Galeriden Fatura Fotoğrafı Seç"
              variant="secondary"
              onPress={handlePickFromGallery}
              testID="pick-invoice-button"
            />
          )}
        </View>

        <Button
          title={existing ? 'Bakım Kaydını Güncelle' : 'Bakım Kaydını Kaydet'}
          onPress={handleSave}
          variant="accent"
          loading={saving}
          style={styles.saveBtn}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    paddingBottom: 44,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 8,
  },
  chipsRow: {
    gap: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  chipTextActive: {
    color: COLORS.white,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 12,
    marginBottom: SPACING.md,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  todayBtn: {
    marginTop: 26,
    minHeight: 48,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  row: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  half: {
    flex: 1,
  },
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
  },
  invoiceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  invoiceTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  invoiceHint: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginBottom: SPACING.md,
    lineHeight: 17,
  },
  previewContainer: {
    gap: SPACING.md,
  },
  previewImage: {
    width: '100%',
    height: 200,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
  },
  previewActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  saveBtn: {
    marginTop: SPACING.xs,
  },
});
