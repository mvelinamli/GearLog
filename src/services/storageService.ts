import { SupabaseClient } from '@supabase/supabase-js';
import { decode } from 'base64-arraybuffer';

export const INVOICE_BUCKET = 'invoices';

const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);

export function sanitizePathSegment(segment: string): string {
  return segment.replace(/[^a-zA-Z0-9_-]/g, '');
}

/**
 * Enforces strict per-user private storage path ownership on the client
 * (defense-in-depth alongside Supabase Storage RLS).
 */
export function assertUserOwnedStoragePath(
  userId: string,
  storagePath: string
): void {
  const safeUser = sanitizePathSegment(userId);
  if (
    !safeUser ||
    !storagePath ||
    storagePath.startsWith('/') ||
    storagePath.includes('..') ||
    !storagePath.startsWith(`${safeUser}/`)
  ) {
    throw new Error('Geçersiz veya yetkisiz özel dosya yolu.');
  }
}

export function resolveImageMetadata(
  uri: string,
  mimeType?: string | null
): { ext: string; contentType: string } {
  const cleanMime = (mimeType ?? '').toLowerCase().trim();
  if (cleanMime === 'image/png') return { ext: 'png', contentType: 'image/png' };
  if (cleanMime === 'image/webp') return { ext: 'webp', contentType: 'image/webp' };
  if (cleanMime === 'image/heic') return { ext: 'heic', contentType: 'image/heic' };
  if (cleanMime === 'image/heif') return { ext: 'heif', contentType: 'image/heif' };
  if (cleanMime === 'image/jpeg' || cleanMime === 'image/jpg') {
    return { ext: 'jpg', contentType: 'image/jpeg' };
  }

  const pathPart = uri.split('?')[0] ?? '';
  const rawExt = pathPart.split('.').pop()?.toLowerCase() ?? 'jpg';
  const ext = ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : 'jpg';
  const contentType = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;
  return { ext, contentType };
}

/**
 * Generates a strict per-user private storage path matching Supabase RLS:
 * (storage.foldername(name))[1] = auth.uid()::text
 * When `deterministicKey` (e.g. clientRequestId) is supplied, retries target the
 * exact same object path idempotently without creating duplicate orphan files.
 */
export function buildInvoiceStoragePath(
  userId: string,
  vehicleId: string,
  ext: string,
  nowMs: number = Date.now(),
  prefix: 'fatura' | 'belge' = 'fatura',
  deterministicKey?: string
): string {
  const safeUser = sanitizePathSegment(userId);
  const safeVehicle = sanitizePathSegment(vehicleId);
  if (deterministicKey) {
    const safeKey = sanitizePathSegment(deterministicKey).slice(0, 64);
    return `${safeUser}/${safeVehicle}/${prefix}-${safeKey}.${ext}`;
  }
  const rand = Math.random().toString(36).slice(2, 8);
  return `${safeUser}/${safeVehicle}/${prefix}-${nowMs}-${rand}.${ext}`;
}

export interface InvoiceUploadParams {
  userId: string;
  vehicleId: string;
  localUri: string;
  base64?: string | null;
  mimeType?: string | null;
  prefix?: 'fatura' | 'belge';
  deterministicKey?: string;
}

export async function uploadInvoicePhoto(
  client: SupabaseClient,
  params: InvoiceUploadParams
): Promise<string> {
  const { ext, contentType } = resolveImageMetadata(params.localUri, params.mimeType);
  const path = buildInvoiceStoragePath(
    params.userId,
    params.vehicleId,
    ext,
    Date.now(),
    params.prefix ?? 'fatura',
    params.deterministicKey
  );
  assertUserOwnedStoragePath(params.userId, path);

  let fileBody: ArrayBuffer;
  if (params.base64) {
    fileBody = decode(params.base64);
  } else {
    const response = await fetch(params.localUri);
    fileBody = await response.arrayBuffer();
  }

  const { error } = await client.storage
    .from(INVOICE_BUCKET)
    .upload(path, fileBody, {
      contentType,
      upsert: Boolean(params.deterministicKey),
    });

  if (error) {
    throw new Error(`Görsel yüklenemedi: ${error.message}`);
  }

  return path;
}

export async function getInvoiceSignedUrl(
  client: SupabaseClient,
  storagePath: string,
  expiresInSeconds = 3600,
  expectedUserId?: string
): Promise<string> {
  if (expectedUserId) {
    assertUserOwnedStoragePath(expectedUserId, storagePath);
  }

  const { data, error } = await client.storage
    .from(INVOICE_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(
      `Özel dosya bağlantısı oluşturulamadı: ${error?.message ?? 'Bilinmeyen hata'}`
    );
  }

  return data.signedUrl;
}

export async function deleteInvoicePhoto(
  client: SupabaseClient,
  storagePath: string,
  expectedUserId?: string
): Promise<void> {
  if (expectedUserId) {
    assertUserOwnedStoragePath(expectedUserId, storagePath);
  }

  const { error } = await client.storage.from(INVOICE_BUCKET).remove([storagePath]);
  if (error) {
    throw new Error(`Özel dosya silinemedi: ${error.message}`);
  }
}
