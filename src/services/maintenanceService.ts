import { SupabaseClient } from '@supabase/supabase-js';
import {
  inferCostCategory,
  resolveServiceCategoryId,
} from '../constants/maintenance';
import { MaintenanceInput, MaintenanceRecord } from '../types/models';
import { validateMaintenanceInput } from '../utils/validators';
import { deleteInvoicePhoto } from './storageService';

function normalizeMaintenancePayload(input: MaintenanceInput) {
  const categoryId = resolveServiceCategoryId(
    input.service_category_id,
    input.maintenance_type
  );
  const costCategory = inferCostCategory(input.cost_category, categoryId);

  const payload: Record<string, unknown> = {
    vehicle_id: input.vehicle_id,
    maintenance_date: input.maintenance_date.trim(),
    maintenance_type: input.maintenance_type.trim(),
    service_category_id: categoryId,
    cost_category: costCategory,
    cost: Number(input.cost.toFixed(2)),
    mileage_at_service: input.mileage_at_service ?? null,
    provider: input.provider?.trim() ? input.provider.trim() : null,
    parts: input.parts?.trim() ? input.parts.trim() : null,
    notes: input.notes?.trim() ? input.notes.trim() : null,
    next_service_date: input.next_service_date?.trim()
      ? input.next_service_date.trim()
      : null,
    next_service_km: input.next_service_km ?? null,
    invoice_path: input.invoice_path?.trim() ? input.invoice_path.trim() : null,
  };

  if (input.id) payload.id = input.id;
  if (input.client_request_id) payload.client_request_id = input.client_request_id;
  if (input.last_mutation_id) payload.last_mutation_id = input.last_mutation_id;

  return payload;
}

export async function listMaintenanceRecords(
  client: SupabaseClient,
  vehicleId?: string
): Promise<MaintenanceRecord[]> {
  let query = client
    .from('maintenance_records')
    .select('*')
    .order('maintenance_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (vehicleId) {
    query = query.eq('vehicle_id', vehicleId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Bakım kayıtları yüklenemedi: ${error.message}`);
  }

  return ((data ?? []) as MaintenanceRecord[]).map((row) => ({
    ...row,
    cost: Number(row.cost) || 0,
  }));
}

export async function getMaintenanceRecordById(
  client: SupabaseClient,
  recordId: string
): Promise<MaintenanceRecord | null> {
  const { data, error } = await client
    .from('maintenance_records')
    .select('*')
    .eq('id', recordId)
    .maybeSingle();

  if (error) {
    throw new Error(`Bakım kaydı alınamadı: ${error.message}`);
  }
  if (!data) return null;
  const rec = data as MaintenanceRecord;
  return { ...rec, cost: Number(rec.cost) || 0 };
}

export async function createMaintenanceRecord(
  client: SupabaseClient,
  userId: string,
  input: MaintenanceInput
): Promise<MaintenanceRecord> {
  const validation = validateMaintenanceInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError ?? 'Bakım bilgileri geçersiz.');
  }

  const { data, error } = await client
    .from('maintenance_records')
    .insert({
      user_id: userId,
      ...normalizeMaintenancePayload(input),
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      if (input.client_request_id) {
        const existing = await client
          .from('maintenance_records')
          .select('*')
          .eq('user_id', userId)
          .eq('client_request_id', input.client_request_id)
          .maybeSingle();
        if (existing.data) {
          const rec = existing.data as MaintenanceRecord;
          return { ...rec, cost: Number(rec.cost) || 0 };
        }
      }
      if (input.id) {
        const byId = await getMaintenanceRecordById(client, input.id);
        if (byId) return byId;
      }
    }
    throw new Error(`Bakım kaydı eklenemedi: ${error.message}`);
  }

  const created = data as MaintenanceRecord;
  return { ...created, cost: Number(created.cost) || 0 };
}

export async function updateMaintenanceRecord(
  client: SupabaseClient,
  userId: string,
  recordId: string,
  input: MaintenanceInput
): Promise<MaintenanceRecord> {
  const validation = validateMaintenanceInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError ?? 'Bakım bilgileri geçersiz.');
  }

  const payload = normalizeMaintenancePayload({
    ...input,
    id: undefined,
    last_mutation_id: input.last_mutation_id ?? input.client_request_id ?? null,
  });

  let query = client
    .from('maintenance_records')
    .update(payload)
    .eq('id', recordId)
    .eq('user_id', userId);

  if (input.expected_version !== undefined) {
    query = query.eq('version', input.expected_version);
  }

  const { data, error } = await query.select().maybeSingle();

  if (error) {
    throw new Error(`Bakım kaydı güncellenemedi: ${error.message}`);
  }
  if (!data) {
    const mutationId = input.last_mutation_id ?? input.client_request_id;
    if (mutationId) {
      const current = await getMaintenanceRecordById(client, recordId).catch(
        () => null
      );
      if (current && current.last_mutation_id === mutationId) {
        return current;
      }
    }
    throw new Error(
      'VERSION_CONFLICT: Bakım kaydı başka bir cihazda güncellenmiş. Lütfen çakışmayı çözün.'
    );
  }

  const updated = data as MaintenanceRecord;
  return { ...updated, cost: Number(updated.cost) || 0 };
}

export async function deleteMaintenanceRecord(
  client: SupabaseClient,
  userId: string,
  recordId: string,
  invoicePath?: string | null,
  expectedVersion?: number
): Promise<void> {
  if (expectedVersion !== undefined) {
    const { data, error } = await client
      .from('maintenance_records')
      .delete()
      .eq('id', recordId)
      .eq('user_id', userId)
      .eq('version', expectedVersion)
      .select('id');

    if (error) {
      throw new Error(`Bakım kaydı silinemedi: ${error.message}`);
    }
    if (!data || data.length === 0) {
      const stillThere = await getMaintenanceRecordById(client, recordId).catch(
        () => null
      );
      if (stillThere) {
        throw new Error(
          'VERSION_CONFLICT: Bakım kaydı başka bir cihazda güncellendiği için silme durduruldu.'
        );
      }
      return;
    }
  } else {
    const { error } = await client
      .from('maintenance_records')
      .delete()
      .eq('id', recordId)
      .eq('user_id', userId);

    if (error) {
      throw new Error(`Bakım kaydı silinemedi: ${error.message}`);
    }
  }

  if (invoicePath) {
    try {
      await deleteInvoicePhoto(client, invoicePath, userId);
    } catch {
      // Best-effort cleanup of the deleted record's own invoice file
    }
  }
}
