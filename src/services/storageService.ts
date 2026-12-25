import { SupabaseClient } from '@supabase/supabase-js';
import { decode } from 'base64-arraybuffer';

export const INVOICE_BUCKET = 'invoices';

const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);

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
 */
export function buildInvoiceStoragePath(
  userId: string,
  vehicleId: string,
  ext: string,
  nowMs: number = Date.now()
): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeVehicle = vehicleId.replace(/[^a-zA-Z0-9_-]/g, '');
  const rand = Math.random().toString(36).slice(2, 8);
  return `${safeUser}/${safeVehicle}/fatura-${nowMs}-${rand}.${ext}`;
}

export interface InvoiceUploadParams {
  userId: string;
  vehicleId: string;
  localUri: string;
  base64?: string | null;
  mimeType?: string | null;
}

export async function uploadInvoicePhoto(
  client: SupabaseClient,
  params: InvoiceUploadParams
): Promise<string> {
  const { ext, contentType } = resolveImageMetadata(params.localUri, params.mimeType);
  const path = buildInvoiceStoragePath(params.userId, params.vehicleId, ext);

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
      upsert: false,
    });

  if (error) {
    throw new Error(`Fatura fotoğrafı yüklenemedi: ${error.message}`);
  }

  return path;
}

export async function getInvoiceSignedUrl(
  client: SupabaseClient,
  storagePath: string,
  expiresInSeconds = 3600
): Promise<string> {
  const { data, error } = await client.storage
    .from(INVOICE_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(
      `Fatura bağlantısı oluşturulamadı: ${error?.message ?? 'Bilinmeyen hata'}`
    );
  }

  return data.signedUrl;
}

export async function deleteInvoicePhoto(
  client: SupabaseClient,
  storagePath: string
): Promise<void> {
  const { error } = await client.storage.from(INVOICE_BUCKET).remove([storagePath]);
  if (error) {
    throw new Error(`Fatura fotoğrafı silinemedi: ${error.message}`);
  }
}
