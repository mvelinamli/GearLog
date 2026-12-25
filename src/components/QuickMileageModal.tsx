import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { captureImageWithCamera, pickImageFromGallery } from '../services/imageService';
import { recognizeOdometerLocally } from '../services/ocrService';
import { Vehicle } from '../types/models';
import { formatKmTR, parseIntegerInput } from '../utils/formatters';
import { Button } from './Button';
import { FormInput } from './FormInput';

interface QuickMileageModalProps {
  visible: boolean;
  vehicle: Vehicle;
  onClose: () => void;
  onAdvanceMileage: (candidateMileage: number) => Promise<void>;
  onCorrectMileage: (newMileage: number, reason: string) => Promise<void>;
}

export function QuickMileageModal({
  visible,
  vehicle,
  onClose,
  onAdvanceMileage,
  onCorrectMileage,
}: QuickMileageModalProps) {
  const [mileageText, setMileageText] = useState(String(vehicle.mileage));
  const [correctionMode, setCorrectionMode] = useState(false);
  const [reason, setReason] = useState('');
  const [ocrCandidates, setOcrCandidates] = useState<number[]>([]);
  const [ocrNotice, setOcrNotice] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const runLocalOcr = async (source: 'camera' | 'gallery') => {
    setOcrNotice(null);
    setOcrCandidates([]);
    setOcrBusy(true);
    try {
      const picked =
        source === 'camera'
          ? await captureImageWithCamera()
          : await pickImageFromGallery();
      if (!picked) return;

      const result = await recognizeOdometerLocally(picked.uri, vehicle.mileage);
      setOcrCandidates(result.candidates);
      if (result.candidates.length > 0) {
        setMileageText(String(result.candidates[0]));
        setOcrNotice(
          'Yerel cihaz OCR ile okunan değerler listelendi. Kaydetmeden önce doğrulayın.'
        );
      } else if (result.reason) {
        setOcrNotice(result.reason);
      }
    } catch (err) {
      setOcrNotice(
        err instanceof Error ? err.message : 'Fotoğraf seçilemedi.'
      );
    } finally {
      setOcrBusy(false);
    }
  };

  const handleSave = async () => {
    const parsed = parseIntegerInput(mileageText);
    if (parsed === null || parsed < 0 || parsed > 10_000_000) {
      Alert.alert(
        'Geçersiz Kilometre',
        'Lütfen 0 ile 10.000.000 arasında geçerli bir tam sayı girin.'
      );
      return;
    }

    if (!correctionMode && parsed < vehicle.mileage) {
      Alert.alert(
        'Daha Düşük Kilometre',
        `Girilen değer (${formatKmTR(parsed)}) mevcut kilometreden (${formatKmTR(
          vehicle.mileage
        )}) küçük. Hatalı bir kaydı düzeltmek için "Kilometre Düzeltme Modu"nu açıp açıklama girin.`
      );
      return;
    }

    if (correctionMode && !reason.trim()) {
      Alert.alert(
        'Açıklama Gerekli',
        'Kilometre düzeltme işlemi için kısa bir açıklama girmelisiniz.'
      );
      return;
    }

    setSaving(true);
    try {
      if (correctionMode) {
        await onCorrectMileage(parsed, reason.trim());
      } else {
        await onAdvanceMileage(parsed);
      }
      onClose();
    } catch (err) {
      Alert.alert(
        'Güncellenemedi',
        err instanceof Error ? err.message : 'Kilometre güncellenemedi.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.title}>Hızlı Kilometre Güncelle</Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Kapat"
            style={styles.closeBtn}
          >
            <Ionicons name="close" size={24} color={COLORS.text} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.currentBox}>
            <Text style={styles.currentLabel}>
              {vehicle.make} {vehicle.model} — Mevcut KM
            </Text>
            <Text style={styles.currentVal}>{formatKmTR(vehicle.mileage)}</Text>
          </View>

          <FormInput
            label="Yeni Kilometre (km)"
            required
            value={mileageText}
            onChangeText={setMileageText}
            keyboardType="number-pad"
            placeholder={String(vehicle.mileage)}
            testID="quick-mileage-input"
          />

          <View style={styles.ocrCard}>
            <View style={styles.ocrHeader}>
              <Ionicons name="scan-outline" size={18} color={COLORS.info} />
              <Text style={styles.ocrTitle}>
                Sayaç Fotoğrafı ile Yerel OCR (Opsiyonel)
              </Text>
            </View>
            <Text style={styles.ocrDesc}>
              Fotoğraf yalnızca cihaz içinde işlenir, hiçbir sunucuya yüklenmez.
              Desteklenmeyen ortamlarda elle giriş yapabilirsiniz.
            </Text>
            <View style={styles.ocrButtons}>
              <Button
                title="Kamerayla Oku"
                variant="secondary"
                loading={ocrBusy}
                onPress={() => void runLocalOcr('camera')}
                style={styles.flex}
              />
              <Button
                title="Galeriden Oku"
                variant="secondary"
                loading={ocrBusy}
                onPress={() => void runLocalOcr('gallery')}
                style={styles.flex}
              />
            </View>

            {ocrCandidates.length > 0 ? (
              <View style={styles.candidatesRow}>
                {ocrCandidates.map((cand) => (
                  <Pressable
                    key={cand}
                    onPress={() => setMileageText(String(cand))}
                    style={styles.candidateChip}
                  >
                    <Text style={styles.candidateText}>{formatKmTR(cand)}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {ocrNotice ? <Text style={styles.ocrNotice}>{ocrNotice}</Text> : null}
          </View>

          <Pressable
            onPress={() => setCorrectionMode((prev) => !prev)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: correctionMode }}
            style={styles.correctionToggle}
          >
            <Ionicons
              name={correctionMode ? 'checkbox' : 'square-outline'}
              size={22}
              color={correctionMode ? COLORS.warning : COLORS.textMuted}
            />
            <Text style={styles.correctionText}>
              Kilometre Düzeltme Modu (daha düşük değer girişi ve kayıt defteri notu)
            </Text>
          </Pressable>

          {correctionMode ? (
            <FormInput
              label="Düzeltme Nedeni"
              required
              value={reason}
              onChangeText={setReason}
              placeholder="Örn. Önceki kayıtta fazla sıfır girildi"
            />
          ) : null}

          <Button
            title={correctionMode ? 'Kilometreyi Düzelt' : 'Kilometreyi Güncelle'}
            variant="accent"
            loading={saving}
            onPress={() => void handleSave()}
            testID="quick-mileage-save"
          />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  title: { fontSize: 17, fontWeight: '700', color: COLORS.text },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: SPACING.lg, paddingBottom: 40 },
  currentBox: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  currentLabel: { fontSize: 12, color: '#CBD5E1' },
  currentVal: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.white,
    marginTop: 4,
  },
  ocrCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.lg,
  },
  ocrHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  ocrTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  ocrDesc: { fontSize: 12, color: COLORS.textMuted, lineHeight: 17, marginBottom: SPACING.sm },
  ocrButtons: { flexDirection: 'row', gap: SPACING.sm },
  candidatesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  candidateChip: {
    backgroundColor: COLORS.infoSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  candidateText: { color: COLORS.info, fontWeight: '700', fontSize: 13 },
  ocrNotice: {
    marginTop: SPACING.sm,
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
  },
  correctionToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  correctionText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
    fontWeight: '600',
  },
});
