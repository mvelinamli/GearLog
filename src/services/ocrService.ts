import { NativeModules, Platform } from 'react-native';

export interface OdometerOcrResult {
  supported: boolean;
  candidates: number[];
  reason?: string;
}

interface NativeOdometerOcrModule {
  recognizeTextFromImage?: (localUri: string) => Promise<string>;
}

export function isLocalFileUri(uri: string): boolean {
  return typeof uri === 'string' && /^file:\/\/.+/i.test(uri.trim());
}

/**
 * Pure parser that extracts plausible odometer km candidates from OCR text.
 * Filters out dates (28.12.2026), times (14:25), temperatures, and decimal trip meters.
 * Ranks candidates >= currentMileage (when provided) higher for quick user confirmation.
 */
export function extractOdometerCandidates(
  rawText: string,
  currentMileage?: number
): number[] {
  if (!rawText || !rawText.trim()) return [];

  const sanitized = rawText
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
    .replace(/\b\d+[.,]\d{1,2}\b/g, ' ');

  const matches = sanitized.match(/\b\d{1,3}(?:[.\s,]\d{3})+\b|\b\d{2,7}\b/g) ?? [];
  const unique = new Set<number>();

  for (const m of matches) {
    const digitsOnly = m.replace(/[.\s,]/g, '');
    if (!/^\d{2,7}$/.test(digitsOnly)) continue;
    const val = Number.parseInt(digitsOnly, 10);
    if (Number.isFinite(val) && val >= 10 && val <= 9_999_999) {
      unique.add(val);
    }
  }

  const list = Array.from(unique);
  if (currentMileage !== undefined && Number.isFinite(currentMileage)) {
    list.sort((a, b) => {
      const aGte = a >= currentMileage ? 0 : 1;
      const bGte = b >= currentMileage ? 0 : 1;
      if (aGte !== bGte) return aGte - bGte;
      return Math.abs(a - currentMileage) - Math.abs(b - currentMileage);
    });
  } else {
    list.sort((a, b) => b - a);
  }

  return list.slice(0, 5);
}

export function isLocalOdometerOcrAvailable(): boolean {
  if (Platform.OS !== 'ios') return false;
  const mod = NativeModules?.GearLogOdometerOCR as
    | NativeOdometerOcrModule
    | undefined;
  return Boolean(mod && typeof mod.recognizeTextFromImage === 'function');
}

/**
 * Local-only on-device Apple Vision OCR for odometer photos.
 * Enforces local `file://` URLs only, never uploads images, never logs image/text data.
 * Falls back cleanly to manual entry if unavailable or unrecognized.
 */
export async function recognizeOdometerLocally(
  localUri: string,
  currentMileage?: number
): Promise<OdometerOcrResult> {
  if (!isLocalFileUri(localUri)) {
    return {
      supported: false,
      candidates: [],
      reason: 'Yalnızca cihaz içindeki yerel fotoğraf dosyaları okunabilir.',
    };
  }

  if (!isLocalOdometerOcrAvailable()) {
    return {
      supported: false,
      candidates: [],
      reason:
        'Yerel Apple Vision OCR modülü bu ortamda etkin değil. Kilometreyi elle girebilirsiniz; fotoğraf hiçbir sunucuya yüklenmedi.',
    };
  }

  try {
    const mod = NativeModules.GearLogOdometerOCR as NativeOdometerOcrModule;
    const rawText = await mod.recognizeTextFromImage!(localUri);
    const candidates = extractOdometerCandidates(rawText, currentMileage);
    return {
      supported: true,
      candidates,
      reason:
        candidates.length === 0
          ? 'Fotoğrafta okunabilir kilometre değeri bulunamadı. Lütfen elle girin.'
          : undefined,
    };
  } catch {
    return {
      supported: true,
      candidates: [],
      reason: 'Yerel OCR işlemi tamamlanamadı. Lütfen kilometreyi elle girin.',
    };
  }
}
