import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../components/Button';
import { FormInput } from '../components/FormInput';
import {
  SERVICE_CATEGORIES,
  VEHICLE_TYPE_LABELS,
} from '../constants/maintenance';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useGarage } from '../context/GarageContext';
import { VehicleType } from '../types/models';
import { formatKmTR, parseIntegerInput } from '../utils/formatters';

export function ServiceTemplatesScreen() {
  const { templates, addTemplate, removeTemplate } = useGarage();

  const [vehicleType, setVehicleType] = useState<VehicleType>('motorcycle');
  const [categoryId, setCategoryId] = useState<string>('chain_belt');
  const [name, setName] = useState('');
  const [intervalKmText, setIntervalKmText] = useState('');
  const [intervalDaysText, setIntervalDaysText] = useState('');
  const [defaultNotes, setDefaultNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async () => {
    const km = intervalKmText.trim() ? parseIntegerInput(intervalKmText) : null;
    const days = intervalDaysText.trim()
      ? parseIntegerInput(intervalDaysText)
      : null;

    if (!name.trim()) {
      Alert.alert('Eksik Bilgi', 'Şablon adını girin.');
      return;
    }

    setSaving(true);
    try {
      await addTemplate({
        vehicle_type: vehicleType,
        service_category_id: categoryId,
        name: name.trim(),
        interval_km: km,
        interval_days: days,
        default_notes: defaultNotes.trim() || null,
      });
      setName('');
      setIntervalKmText('');
      setIntervalDaysText('');
      setDefaultNotes('');
    } catch (err) {
      Alert.alert(
        'Kaydedilemedi',
        err instanceof Error ? err.message : 'Şablon eklenemedi.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.noticeBox}>
        <Ionicons name="information-circle-outline" size={18} color={COLORS.info} />
        <Text style={styles.noticeText}>
          GearLog üretici bakım aralıklarını veya yasal süreleri varsaymaz. Kendi
          motosiklet veya otomobil bakım şablonlarınızı kullanım kılavuzunuza göre
          burada tanımlayabilirsiniz.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Yeni Bakım Şablonu</Text>

        <View style={styles.row}>
          {(['motorcycle', 'car'] as const).map((t) => (
            <Pressable
              key={t}
              onPress={() => setVehicleType(t)}
              style={[styles.typeBtn, vehicleType === t && styles.typeBtnActive]}
            >
              <Text
                style={[
                  styles.typeBtnText,
                  vehicleType === t && styles.typeBtnTextActive,
                ]}
              >
                {VEHICLE_TYPE_LABELS[t]}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Kategori</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {SERVICE_CATEGORIES.map((c) => {
            const active = categoryId === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => {
                  setCategoryId(c.id);
                  if (!name.trim()) setName(c.label);
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {c.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <FormInput
          label="Şablon Adı"
          required
          value={name}
          onChangeText={setName}
          placeholder="Örn. Zincir Temizlik ve Yağlama"
        />

        <View style={styles.row}>
          <View style={styles.half}>
            <FormInput
              label="KM Aralığı (Opsiyonel)"
              value={intervalKmText}
              onChangeText={setIntervalKmText}
              keyboardType="number-pad"
              placeholder="Örn. 1000"
            />
          </View>
          <View style={styles.half}>
            <FormInput
              label="Gün Aralığı (Opsiyonel)"
              value={intervalDaysText}
              onChangeText={setIntervalDaysText}
              keyboardType="number-pad"
              placeholder="Örn. 180"
            />
          </View>
        </View>

        <FormInput
          label="Varsayılan Notlar"
          value={defaultNotes}
          onChangeText={setDefaultNotes}
          placeholder="Kontrol edilecek parçalar veya yağ bilgisi..."
        />

        <Button
          title="Şablonu Kaydet"
          variant="accent"
          loading={saving}
          onPress={() => void handleAdd()}
        />
      </View>

      <Text style={styles.sectionTitle}>Kayıtlı Şablonlarım ({templates.length})</Text>
      {templates.length === 0 ? (
        <Text style={styles.empty}>Henüz kendi bakım şablonunuzu eklemediniz.</Text>
      ) : (
        templates.map((tpl) => (
          <View key={tpl.id} style={styles.tplCard}>
            <View style={styles.tplMain}>
              <Text style={styles.tplName}>{tpl.name}</Text>
              <Text style={styles.tplMeta}>
                {VEHICLE_TYPE_LABELS[tpl.vehicle_type]}
                {tpl.interval_km ? ` • ${formatKmTR(tpl.interval_km)}` : ''}
                {tpl.interval_days ? ` • ${tpl.interval_days} gün` : ''}
              </Text>
              {tpl.default_notes ? (
                <Text style={styles.tplNotes}>{tpl.default_notes}</Text>
              ) : null}
            </View>
            <Pressable
              onPress={() => void removeTemplate(tpl.id)}
              accessibilityRole="button"
              accessibilityLabel={`${tpl.name} şablonunu sil`}
              style={styles.delBtn}
            >
              <Ionicons name="trash-outline" size={20} color={COLORS.danger} />
            </Pressable>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, paddingBottom: 40 },
  noticeBox: {
    flexDirection: 'row',
    gap: SPACING.sm,
    backgroundColor: COLORS.infoSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  noticeText: { flex: 1, fontSize: 12, color: COLORS.info, lineHeight: 18 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.lg,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginBottom: SPACING.md },
  row: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.md },
  half: { flex: 1 },
  typeBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
  },
  typeBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  typeBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  typeBtnTextActive: { color: COLORS.white },
  label: { fontSize: 13, fontWeight: '600', color: COLORS.text, marginBottom: 6 },
  chipsRow: { gap: SPACING.sm, paddingBottom: SPACING.md },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceMuted,
  },
  chipActive: { backgroundColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginBottom: SPACING.sm },
  empty: { fontSize: 13, color: COLORS.textMuted },
  tplCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.sm,
  },
  tplMain: { flex: 1 },
  tplName: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  tplMeta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  tplNotes: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
  delBtn: { padding: 8 },
});
