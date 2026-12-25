import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { isLikelyNetworkError } from '../lib/offlineQueue';

export const MAX_IMAGE_WIDTH = 1600;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB (under 10 MB Supabase bucket limit)

export interface PreparedImage {
  uri: string;
  base64?: string | null;
  mimeType: string;
  width?: number;
  height?: number;
}

const ALLOWED_MIME_PREFIXES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
];

export function validateSelectedImage(asset: {
  uri?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
}): string | null {
  if (!asset.uri) {
    return 'Geçerli bir görsel seçilemedi.';
  }
  if (asset.mimeType) {
    const clean = asset.mimeType.toLowerCase().trim();
    if (!ALLOWED_MIME_PREFIXES.includes(clean)) {
      return 'Yalnızca JPEG, PNG, WEBP veya HEIC görsel dosyaları desteklenir.';
    }
  }
  if (asset.fileSize && asset.fileSize > 25 * 1024 * 1024) {
    return 'Seçilen dosya çok büyük (en fazla 25 MB).';
  }
  return null;
}

export async function prepareImageForUpload(asset: {
  uri: string;
  width?: number;
  height?: number;
  base64?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
}): Promise<PreparedImage> {
  const err = validateSelectedImage(asset);
  if (err) {
    throw new Error(err);
  }

  const actions: ImageManipulator.Action[] = [];
  if (asset.width && asset.width > MAX_IMAGE_WIDTH) {
    actions.push({ resize: { width: MAX_IMAGE_WIDTH } });
  }

  const manipulated = await ImageManipulator.manipulateAsync(
    asset.uri,
    actions,
    {
      compress: 0.78,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    }
  );

  if (manipulated.base64) {
    const approxBytes = Math.ceil((manipulated.base64.length * 3) / 4);
    if (approxBytes > MAX_IMAGE_BYTES) {
      throw new Error(
        'Sıkıştırılmış görsel 8 MB sınırını aşıyor. Lütfen daha küçük bir fotoğraf seçin.'
      );
    }
  }

  return {
    uri: manipulated.uri,
    base64: manipulated.base64,
    mimeType: 'image/jpeg',
    width: manipulated.width,
    height: manipulated.height,
  };
}

export async function pickImageFromGallery(): Promise<PreparedImage | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      'Fotoğraf seçebilmek için Ayarlar üzerinden fotoğraf galerisi izni vermeniz gerekiyor.'
    );
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.85,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  return prepareImageForUpload(result.assets[0]);
}

export async function captureImageWithCamera(): Promise<PreparedImage | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      'Fotoğraf çekebilmek için Ayarlar üzerinden kamera izni vermeniz gerekiyor.'
    );
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.85,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  return prepareImageForUpload(result.assets[0]);
}

/**
 * Hardened safe upload + DB commit orchestrator:
 * - Uploads newly picked image first (if any) using a deterministic path.
 * - Commits DB mutation with the new storage path.
 * - If DB commit fails with an AMBIGUOUS network/timeout error, does NOT delete
 *   the newly uploaded object (the DB write may have committed or will retry with
 *   the same deterministic path).
 * - If DB commit fails with an AUTHORITATIVE rejection (validation/RLS/constraint),
 *   deletes ONLY the newly uploaded unreferenced object — never touches `existingPath`.
 * - ONLY after DB commit succeeds AND `isPathStillReferenced` confirms the old path
 *   is not shared by another record, cleans up the replaced old object.
 */
export async function executeWithSafeAttachmentCommit<TResult>(params: {
  existingPath: string | null;
  removeExisting: boolean;
  hasNewAttachment: boolean;
  uploadNew: () => Promise<string>;
  commitRecord: (finalPath: string | null) => Promise<TResult>;
  deleteStorageObject: (path: string) => Promise<void>;
  isPathStillReferenced?: (path: string) => Promise<boolean> | boolean;
}): Promise<TResult> {
  let newlyUploadedPath: string | null = null;
  let finalPath: string | null = params.removeExisting ? null : params.existingPath;

  if (params.hasNewAttachment) {
    newlyUploadedPath = await params.uploadNew();
    finalPath = newlyUploadedPath;
  }

  try {
    const result = await params.commitRecord(finalPath);

    const oldToDelete =
      params.existingPath &&
      params.existingPath !== finalPath &&
      (params.hasNewAttachment || params.removeExisting)
        ? params.existingPath
        : null;

    if (oldToDelete) {
      const stillReferenced = params.isPathStillReferenced
        ? await params.isPathStillReferenced(oldToDelete)
        : false;
      if (!stillReferenced) {
        await params.deleteStorageObject(oldToDelete).catch(() => {});
      }
    }

    return result;
  } catch (commitError) {
    // NEVER delete uploaded object on ambiguous network/timeout errors!
    if (newlyUploadedPath && !isLikelyNetworkError(commitError)) {
      const stillReferenced = params.isPathStillReferenced
        ? await params.isPathStillReferenced(newlyUploadedPath)
        : false;
      if (!stillReferenced) {
        await params.deleteStorageObject(newlyUploadedPath).catch(() => {});
      }
    }
    throw commitError;
  }
}
