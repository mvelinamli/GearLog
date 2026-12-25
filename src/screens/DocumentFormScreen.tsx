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
import { DOCUMENT_TYPE_LABELS } from '../constants/maintenance';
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
import { DocumentType } from '../types/models';
import { parseDecimalInput } from '../utils/formatters';
import { validateDocumentInput } from '../utils/validators';

const DOC_TYPES: DocumentType[] = [
  'inspection',
  'insurance',
  'kasko',
  'warranty',
  'registration',
  'other',
];

export function DocumentFormScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'DocumentForm'>>();
  const { user } = useAuth();
  const { vehicles, documents, addDocument, editDocument } = useGarage();

  const existing = useMemo(
    () =>
      route.params?.docId
        ? documents.find((d) => d.id === route.params.docId)
        : undefined,
    [documents, route.params?.docId]
  );

  const [vehicleId, setVehicleId] = useState(
    existing?.vehicle_id ?? route.params?.vehicleId ?? vehicles[0]?.id ?? ''
  );
  const [docType, setDocType] = useState<DocumentType>(
    existing?.doc_type ?? 'inspection'
  );
  const [title, setTitle] = useState(
    existing?.title ?? DOCUMENT_TYPE_LABELS[existing?.doc_type ?? 'inspection']
  );
  const [provider, setProvider] = useState(existing?.provider ?? '');
  const [policyNumber, setPolicyNumber] = useState(existing?.policy_number ?? '');
  const [startDate, setStartDate] = useState(existing?.start_date ?? '');
  const [expiryDate, setExpiryDate] = useState(existing?.expiry_date ?? '');
  const [costText, setCostText] = useState(
    existing && existing.cost > 0 ? String(existing.cost) : ''
  );
  const [includeInTco, setIncludeInTco] = useState(
    existing ? existing.include_in_tco : true
  );
  const [notes, setNotes] = useState(existing?.notes ?? '');

  const [pickedImage, setPickedImage] = useState<PreparedImage | null>(null);
  const [existingPath] = useState<string | null>(existing?.document_path ?? null);
  const [existingUrl, setExistingUrl] = useState<string | null>(null);
  const [removeExisting, setRemoveExisting] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!existingPath) return;
    let cancelled = false;
    getInvoiceSignedUrl(supabase, existingPath, 3600)
      .then((url) => {
        if (!cancelled) setExistingUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [existingPath]);

  const handleSelectImage = async (source: 'gallery' | 'camera') => {
    try {
      const prepared =
        source === 'camera'
          ? await captureImageWithCamera()
          : await pickImageFromGallery();
      if (prepared) {
        setPickedImage(prepared);
        setRemoveExisting(false);
      }
    } catch (err) {
      Alert.alert(
        'Görsel Seçilemedi',
        err instanceof Error ? err.message : 'Görsel alınamadı.'
      );
    }
  };

  const handleSave = async () => {
    const parsedCost = costText.trim() ? parseDecimalInput(costText) : 0;
    const draft = {
      vehicle_id: vehicleId,
      doc_type: docType,
      title: title.trim(),
      provider: provider.trim() || null,
      policy_number: policyNumber.trim() || null,
      start_date: startDate.trim() || null,
      expiry_date: expiryDate.trim() || null,
      cost: parsedCost ?? -1,
      include_in_tco: includeInTco,
      document_path: existingPath,
      notes: notes.trim() || null,
    };

    const validation = validateDocumentInput(draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    if (!user) {
      Alert.alert('Oturum Gerekli', 'Belge kaydetmek için giriş yapın.');
      return;
    }

    setErrors({});
    setSaving(true);
    const reqId = generateClientRequestId('doc');
    try {
      await executeWithSafeAttachmentCommit({
        existingPath,
        removeExisting,
        hasNewAttachment: Boolean(pickedImage),
        uploadNew: () =>
          uploadInvoicePhoto(supabase, {
            userId: user.id,
            vehicleId,
            localUri: pickedImage!.uri,
            base64: pickedImage!.base64,
            mimeType: pickedImage!.mimeType,
            prefix: 'belge',
            deterministicKey: reqId,
          }),
        commitRecord: (finalPath) => {
          const payload = {
            ...draft,
            document_path: finalPath,
            client_request_id: reqId,
          };
          return existing
            ? editDocument(existing.id, payload)
            : addDocument(payload);
        },
        deleteStorageObject: (path) => deleteInvoicePhoto(supabase, path, user.id),
        isPathStillReferenced: (path) =>
          documents.some((d) => d.id !== existing?.id && d.document_path === path),
      });
      navigation.goBack();
    } catch (err) {
      Alert.alert(
        'Kaydedilemedi',
        err instanceof Error ? err.message : 'Belge kaydedilemedi.'
      );
    } finally {
      setSaving(false);
    }
  };

  const previewUri =
    pickedImage?.uri ?? (!removeExisting ? existingUrl : null);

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
        <Text style={styles.sectionLabel}>Belge Türü *</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {DOC_TYPES.map((t) => {
            const active = docType === t;
            return (
              <Pressable
                key={t}
                onPress={() => {
                  setDocType(t);
                  if (!existing) setTitle(DOCUMENT_TYPE_LABELS[t]);
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {DOCUMENT_TYPE_LABELS[t]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <FormInput
          label="Belge Başlığı"
          required
          value={title}
          onChangeText={setTitle}
          placeholder="Örn. 2026 Trafik Sigortası"
          error={errors.title}
        />

        <View style={styles.row}>
          <View style={styles.half}>
            <FormInput
              label="Kurum / Sigorta Şirketi"
              value={provider}
              onChangeText={setProvider}
              placeholder="Örn. TÜVTÜRK, Allianz"
            />
          </View>
          <View style={styles.half}>
            <FormInput
              label="Poliçe / Belge No"
              value={policyNumber}
              onChangeText={setPolicyNumber}
              placeholder="Opsiyonel"
            />
          </View>
        </View>

        <DatePickerField
          label="Başlangıç Tarihi"
          value={startDate}
          onChange={setStartDate}
          allowClear
          error={errors.start_date}
        />

        <DatePickerField
          label="Geçerlilik / Bitiş Tarihi (Hatırlatma)"
          value={expiryDate}
          onChange={setExpiryDate}
          allowClear
          error={errors.expiry_date}
        />

        <FormInput
          label="Tutar (₺)"
          value={costText}
          onChangeText={setCostText}
          keyboardType="decimal-pad"
          placeholder="Örn. 4200"
          error={errors.cost}
        />

        <Pressable
          onPress={() => setIncludeInTco((prev) => !prev)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: includeInTco }}
          style={styles.checkboxRow}
        >
          <Ionicons
            name={includeInTco ? 'checkbox' : 'square-outline'}
            size={22}
            color={includeInTco ? COLORS.accent : COLORS.textMuted}
          />
          <Text style={styles.checkboxText}>
            Toplam Sahip Olma Maliyetine (TCO) dahil et (aynı tutarı bakım
            kaydına ayrıca girdiyseniz kapatın)
          </Text>
        </Pressable>

        <FormInput
          label="Notlar"
          value={notes}
          onChangeText={setNotes}
          multiline
          numberOfLines={3}
          placeholder="Teminat veya muayene notları..."
        />

        <View style={styles.imageCard}>
          <Text style={styles.imageTitle}>Belge / Poliçe Fotoğrafı (Özel)</Text>
          {previewUri ? (
            <View style={styles.previewWrap}>
              <Image
                source={{ uri: previewUri }}
                style={styles.previewImg}
                resizeMode="cover"
              />
              <View style={styles.row}>
                <Button
                  title="Kaldır"
                  variant="danger"
                  onPress={() => {
                    setPickedImage(null);
                    if (existingPath) setRemoveExisting(true);
                  }}
                  style={styles.flex}
                />
              </View>
            </View>
          ) : null}
          <View style={styles.row}>
            <Button
              title="Kamera"
              variant="secondary"
              onPress={() => void handleSelectImage('camera')}
              style={styles.flex}
            />
            <Button
              title="Galeri"
              variant="secondary"
              onPress={() => void handleSelectImage('gallery')}
              style={styles.flex}
            />
          </View>
        </View>

        <Button
          title={existing ? 'Belgeyi Güncelle' : 'Belgeyi Kaydet'}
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
  row: { flexDirection: 'row', gap: SPACING.md },
  half: { flex: 1 },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  checkboxText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  imageCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.lg,
    gap: SPACING.sm,
  },
  imageTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  previewWrap: { gap: SPACING.sm },
  previewImg: {
    width: '100%',
    height: 180,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
  },
});
