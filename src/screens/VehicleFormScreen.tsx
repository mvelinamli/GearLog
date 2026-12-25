import React, { useMemo, useState } from 'react';
import {
  Alert,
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
import { FormInput } from '../components/FormInput';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useGarage } from '../context/GarageContext';
import { RootStackParamList } from '../navigation/types';
import { VehicleType } from '../types/models';
import { parseIntegerInput } from '../utils/formatters';
import { validateVehicleInput } from '../utils/validators';

export function VehicleFormScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'VehicleForm'>>();
  const { vehicles, addVehicle, editVehicle } = useGarage();

  const existing = useMemo(
    () =>
      route.params?.vehicleId
        ? vehicles.find((v) => v.id === route.params.vehicleId)
        : undefined,
    [vehicles, route.params?.vehicleId]
  );

  const [vehicleType, setVehicleType] = useState<VehicleType>(
    existing?.vehicle_type ?? 'car'
  );
  const [make, setMake] = useState(existing?.make ?? '');
  const [model, setModel] = useState(existing?.model ?? '');
  const [yearText, setYearText] = useState(existing?.year ? String(existing.year) : '');
  const [plate, setPlate] = useState(existing?.plate ?? '');
  const [mileageText, setMileageText] = useState(
    existing ? String(existing.mileage) : ''
  );
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const parsedYear = yearText.trim() ? parseIntegerInput(yearText) : null;
    const parsedMileage = parseIntegerInput(mileageText);

    const payload = {
      vehicle_type: vehicleType,
      make,
      model,
      year: parsedYear ?? (yearText.trim() ? -1 : null),
      plate: plate.trim() || null,
      mileage: parsedMileage ?? -1,
      notes: notes.trim() || null,
    };

    const validation = validateVehicleInput(payload);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    // Prevent accidental direct mileage lowering in normal edit; direct users to audited correction
    if (existing && payload.mileage < existing.mileage) {
      setErrors({
        mileage:
          'Normal düzenlemede kilometre düşürülemez. Hatalı kaydı düzeltmek için Araç Paneli → Hızlı KM → Kilometre Düzeltme Modu kullanın.',
      });
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      if (existing) {
        await editVehicle(existing.id, payload);
      } else {
        await addVehicle(payload);
      }
      navigation.goBack();
    } catch (err) {
      Alert.alert(
        'Kaydedilemedi',
        err instanceof Error ? err.message : 'Araç kaydedilirken hata oluştu.'
      );
    } finally {
      setSaving(false);
    }
  };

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
        <Text style={styles.label}>Araç Türü *</Text>
        <View style={styles.typeGrid} accessibilityRole="radiogroup">
          {(
            [
              { key: 'car', label: 'Otomobil', icon: 'car-sport-outline' },
              { key: 'motorcycle', label: 'Motosiklet', icon: 'bicycle-outline' },
            ] as const
          ).map((option) => {
            const active = vehicleType === option.key;
            return (
              <Pressable
                key={option.key}
                onPress={() => setVehicleType(option.key)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[styles.typeCard, active && styles.typeCardActive]}
              >
                <Ionicons
                  name={option.icon}
                  size={24}
                  color={active ? COLORS.white : COLORS.primary}
                />
                <Text style={[styles.typeText, active && styles.typeTextActive]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <FormInput
          label="Marka"
          required
          value={make}
          onChangeText={setMake}
          placeholder={vehicleType === 'car' ? 'Örn. Toyota, Volkswagen' : 'Örn. Honda, Yamaha'}
          error={errors.make}
        />

        <FormInput
          label="Model"
          required
          value={model}
          onChangeText={setModel}
          placeholder={vehicleType === 'car' ? 'Örn. Corolla 1.8 Hybrid' : 'Örn. MT-07'}
          error={errors.model}
        />

        <View style={styles.row}>
          <View style={styles.half}>
            <FormInput
              label="Model Yılı"
              value={yearText}
              onChangeText={setYearText}
              placeholder="Örn. 2022"
              keyboardType="number-pad"
              maxLength={4}
              error={errors.year}
            />
          </View>
          <View style={styles.half}>
            <FormInput
              label="Plaka"
              value={plate}
              onChangeText={setPlate}
              placeholder="Örn. 34 ABC 123"
              autoCapitalize="characters"
              maxLength={20}
              error={errors.plate}
            />
          </View>
        </View>

        <FormInput
          label="Güncel Kilometre (km)"
          required
          value={mileageText}
          onChangeText={setMileageText}
          placeholder="Örn. 42500"
          keyboardType="number-pad"
          error={errors.mileage}
        />

        <FormInput
          label="Notlar"
          value={notes}
          onChangeText={setNotes}
          placeholder="Şasi notu, lastik ölçüsü veya servis tercihi..."
          multiline
          numberOfLines={3}
        />

        <Button
          title={existing ? 'Değişiklikleri Kaydet' : 'Aracı Kaydet'}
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
    paddingBottom: 40,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 8,
  },
  typeGrid: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginBottom: SPACING.lg,
  },
  typeCard: {
    flex: 1,
    minHeight: 72,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  typeCardActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  typeText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
  },
  typeTextActive: {
    color: COLORS.white,
  },
  row: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  half: {
    flex: 1,
  },
  saveBtn: {
    marginTop: SPACING.sm,
  },
});
