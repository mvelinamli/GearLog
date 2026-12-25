import { SupabaseClient } from '@supabase/supabase-js';
import { VehicleDocument, VehicleDocumentInput } from '../types/models';
import { validateDocumentInput } from '../utils/validators';
import { deleteInvoicePhoto } from './storageService';

function normalizeDocumentPayload(input: VehicleDocumentInput) {
  const payload: Record<string, unknown> = {
    vehicle_id: input.vehicle_id,
    doc_type: input.doc_type,
    title: input.title.trim(),
    provider: input.provider?.trim() ? input.provider.trim() : null,
    policy_number: input.policy_number?.trim() ? input.policy_number.trim() : null,
    start_date: input.start_date?.trim() ? input.start_date.trim() : null,
    expiry_date: input.expiry_date?.trim() ? input.expiry_date.trim() : null,
    cost: Number((input.cost ?? 0).toFixed(2)),
    include_in_tco: input.include_in_tco ?? true,
    document_path: input.document_path?.trim() ? input.document_path.trim() : null,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };
  if (input.id) payload.id = input.id;
  if (input.client_request_id) payload.client_request_id = input.client_request_id;
  if (input.last_mutation_id) payload.last_mutation_id = input.last_mutation_id;
  return payload;
}

export async function listVehicleDocuments(
  client: SupabaseClient,
  vehicleId?: string
): Promise<VehicleDocument[]> {
  let query = client
    .from('vehicle_documents')
    .select('*')
    .order('expiry_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (vehicleId) {
    query = query.eq('vehicle_id', vehicleId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Belgeler yüklenemedi: ${error.message}`);
  }
  return ((data ?? []) as VehicleDocument[]).map((d) => ({
    ...d,
    cost: Number(d.cost) || 0,
  }));
}

export async function getVehicleDocumentById(
  client: SupabaseClient,
  docId: string
): Promise<VehicleDocument | null> {
  const { data, error } = await client
    .from('vehicle_documents')
    .select('*')
    .eq('id', docId)
    .maybeSingle();

  if (error) throw new Error(`Belge alınamadı: ${error.message}`);
  if (!data) return null;
  const doc = data as VehicleDocument;
  return { ...doc, cost: Number(doc.cost) || 0 };
}

export async function createVehicleDocument(
  client: SupabaseClient,
  userId: string,
  input: VehicleDocumentInput
): Promise<VehicleDocument> {
  const validation = validateDocumentInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError ?? 'Belge bilgileri geçersiz.');
  }

  const { data, error } = await client
    .from('vehicle_documents')
    .insert({
      user_id: userId,
      ...normalizeDocumentPayload(input),
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      if (input.client_request_id) {
        const existing = await client
          .from('vehicle_documents')
          .select('*')
          .eq('user_id', userId)
          .eq('client_request_id', input.client_request_id)
          .maybeSingle();
        if (existing.data) {
          const doc = existing.data as VehicleDocument;
          return { ...doc, cost: Number(doc.cost) || 0 };
        }
      }
      if (input.id) {
        const byId = await getVehicleDocumentById(client, input.id);
        if (byId) return byId;
      }
    }
    throw new Error(`Belge eklenemedi: ${error.message}`);
  }

  const created = data as VehicleDocument;
  return { ...created, cost: Number(created.cost) || 0 };
}

export async function updateVehicleDocument(
  client: SupabaseClient,
  userId: string,
  docId: string,
  input: VehicleDocumentInput
): Promise<VehicleDocument> {
  const validation = validateDocumentInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError ?? 'Belge bilgileri geçersiz.');
  }

  const payload = normalizeDocumentPayload({
    ...input,
    id: undefined,
    last_mutation_id: input.last_mutation_id ?? input.client_request_id ?? null,
  });

  let query = client
    .from('vehicle_documents')
    .update(payload)
    .eq('id', docId)
    .eq('user_id', userId);

  if (input.expected_version !== undefined) {
    query = query.eq('version', input.expected_version);
  }

  const { data, error } = await query.select().maybeSingle();
  if (error) {
    throw new Error(`Belge güncellenemedi: ${error.message}`);
  }
  if (!data) {
    const mutationId = input.last_mutation_id ?? input.client_request_id;
    if (mutationId) {
      const current = await getVehicleDocumentById(client, docId).catch(() => null);
      if (current && current.last_mutation_id === mutationId) {
        return current;
      }
    }
    throw new Error(
      'VERSION_CONFLICT: Belge başka bir cihazda güncellenmiş. Lütfen çakışmayı çözün.'
    );
  }

  const updated = data as VehicleDocument;
  return { ...updated, cost: Number(updated.cost) || 0 };
}

export async function deleteVehicleDocument(
  client: SupabaseClient,
  userId: string,
  docId: string,
  documentPath?: string | null,
  expectedVersion?: number
): Promise<void> {
  if (expectedVersion !== undefined) {
    const { data, error } = await client
      .from('vehicle_documents')
      .delete()
      .eq('id', docId)
      .eq('user_id', userId)
      .eq('version', expectedVersion)
      .select('id');

    if (error) {
      throw new Error(`Belge silinemedi: ${error.message}`);
    }
    if (!data || data.length === 0) {
      const stillThere = await getVehicleDocumentById(client, docId).catch(() => null);
      if (stillThere) {
        throw new Error(
          'VERSION_CONFLICT: Belge başka bir cihazda güncellendiği için silme durduruldu.'
        );
      }
      return;
    }
  } else {
    const { error } = await client
      .from('vehicle_documents')
      .delete()
      .eq('id', docId)
      .eq('user_id', userId);

    if (error) {
      throw new Error(`Belge silinemedi: ${error.message}`);
    }
  }

  if (documentPath) {
    try {
      await deleteInvoicePhoto(client, documentPath, userId);
    } catch {
      // Best-effort cleanup
    }
  }
}
