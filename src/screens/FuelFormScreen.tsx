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
import { DatePickerField } from '../components/DatePickerField';
import { FormInput } from '../components/FormInput';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useGarage } from '../context/GarageContext';
import { RootStackParamList } from '../navigation/types';
import {
  getTodayIsoDate,
  parseDecimalInput,
  parseIntegerInput,
} from '../utils/formatters';
import { validateFuelLogInput } from '../utils/validators';

export function FuelFormScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'FuelForm'>>();
  const { vehicles, fuelLogs, addFuelLog, editFuelLog } = useGarage();

  const existing = useMemo(
    () =>
      route.params?.logId
        ? fuelLogs.find((f) => f.id === route.params.logId)
        : undefined,
    [fuelLogs, route.params?.logId]
  );

  const [vehicleId, setVehicleId] = useState(
    existing?.vehicle_id ?? route.params?.vehicleId ?? vehicles[0]?.id ?? ''
  );
  const [fillDate, setFillDate] = useState(
    existing?.fill_date ?? getTodayIsoDate()
  );
  const [odometerText, setOdometerText] = useState(
    existing ? String(existing.odometer_km) : ''
  );
  const [litersText, setLitersText] = useState(
    existing ? String(existing.liters) : ''
  );
  const [costText, setCostText] = useState(
    existing ? String(existing.total_cost) : ''
  );
  const [isFullTank, setIsFullTank] = useState(
    existing ? existing.is_full_tank : true
  );
  const [station, setStation] = useState(existing?.station ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const parsedOdo = parseIntegerInput(odometerText);
    const parsedLiters = parseDecimalInput(litersText);
    const parsedCost = parseDecimalInput(costText);

    const payload = {
      vehicle_id: vehicleId,
      fill_date: fillDate.trim(),
      odometer_km: parsedOdo ?? -1,
      liters: parsedLiters ?? -1,
      total_cost: parsedCost ?? -1,
      is_full_tank: isFullTank,
      station: station.trim() || null,
      notes: notes.trim() || null,
    };

    const validation = validateFuelLogInput(payload);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      if (existing) {
        await editFuelLog(existing.id, payload);
      } else {
        await addFuelLog(payload);
      }
      navigation.goBack();
    } catch (err) {
      Alert.alert(
        'Kaydedilemedi',
        err instanceof Error ? err.message : 'Yakıt kaydı kaydedilemedi.'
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
        <DatePickerField
          label="Dolum Tarihi"
          required
          value={fillDate}
          onChange={setFillDate}
          error={errors.fill_date}
        />

        <FormInput
          label="Dolum Kilometresi (km)"
          required
          value={odometerText}
          onChangeText={setOdometerText}
          keyboardType="number-pad"
          placeholder="Örn. 45320"
          error={errors.odometer_km}
        />

        <View style={styles.row}>
          <View style={styles.half}>
            <FormInput
              label="Miktar (Litre)"
              required
              value={litersText}
              onChangeText={setLitersText}
              keyboardType="decimal-pad"
              placeholder="Örn. 38,5"
              error={errors.liters}
            />
          </View>
          <View style={styles.half}>
            <FormInput
              label="Toplam Tutar (₺)"
              required
              value={costText}
              onChangeText={setCostText}
              keyboardType="decimal-pad"
              placeholder="Örn. 1750"
              error={errors.total_cost}
            />
          </View>
        </View>

        <Text style={styles.label}>Depo Dolum Türü *</Text>
        <View style={styles.toggleRow} accessibilityRole="radiogroup">
          <Pressable
            onPress={() => setIsFullTank(true)}
            accessibilityRole="radio"
            accessibilityState={{ selected: isFullTank }}
            style={[styles.toggleBtn, isFullTank && styles.toggleActive]}
          >
            <Ionicons
              name="speedometer-outline"
              size={18}
              color={isFullTank ? COLORS.white : COLORS.primary}
            />
            <Text style={[styles.toggleText, isFullTank && styles.toggleTextActive]}>
              Tam Depo
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setIsFullTank(false)}
            accessibilityRole="radio"
            accessibilityState={{ selected: !isFullTank }}
            style={[styles.toggleBtn, !isFullTank && styles.toggleActive]}
          >
            <Ionicons
              name="water-outline"
              size={18}
              color={!isFullTank ? COLORS.white : COLORS.primary}
            />
            <Text style={[styles.toggleText, !isFullTank && styles.toggleTextActive]}>
              Kısmi Dolum
            </Text>
          </Pressable>
        </View>
        <Text style={styles.helper}>
          L/100km tüketimi yalnızca ardışık iki Tam Depo kaydı arasında, aradaki
          Kısmi Dolum litreleri de eklenerek hesaplanır.
        </Text>

        <FormInput
          label="İstasyon"
          value={station}
          onChangeText={setStation}
          placeholder="Örn. Opet, Shell"
        />

        <FormInput
          label="Notlar"
          value={notes}
          onChangeText={setNotes}
          multiline
          numberOfLines={2}
          placeholder="Şehir içi / uzun yol notu..."
        />

        <Button
          title={existing ? 'Yakıt Kaydını Güncelle' : 'Yakıt Kaydını Kaydet'}
          variant="accent"
          loading={saving}
          onPress={() => void handleSave()}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, paddingBottom: 44 },
  row: { flexDirection: 'row', gap: SPACING.md },
  half: { flex: 1 },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 8,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginBottom: 6,
  },
  toggleBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  toggleActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  toggleText: { fontSize: 14, fontWeight: '700', color: COLORS.primary },
  toggleTextActive: { color: COLORS.white },
  helper: {
    fontSize: 12,
    color: COLORS.textMuted,
    lineHeight: 17,
    marginBottom: SPACING.md,
  },
});
