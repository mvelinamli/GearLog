import { SupabaseClient } from '@supabase/supabase-js';
import { MaintenanceInput, MaintenanceRecord } from '../types/models';
import { validateMaintenanceInput } from '../utils/validators';
import { deleteInvoicePhoto } from './storageService';

function normalizeMaintenancePayload(input: MaintenanceInput) {
  return {
    vehicle_id: input.vehicle_id,
    maintenance_date: input.maintenance_date.trim(),
    maintenance_type: input.maintenance_type.trim(),
    cost: Number(input.cost.toFixed(2)),
    mileage_at_service: input.mileage_at_service ?? null,
    notes: input.notes?.trim() ? input.notes.trim() : null,
    next_service_date: input.next_service_date?.trim()
      ? input.next_service_date.trim()
      : null,
    next_service_km: input.next_service_km ?? null,
    invoice_path: input.invoice_path?.trim() ? input.invoice_path.trim() : null,
  };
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

  const { data, error } = await client
    .from('maintenance_records')
    .update(normalizeMaintenancePayload(input))
    .eq('id', recordId)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) {
    throw new Error(`Bakım kaydı güncellenemedi: ${error.message}`);
  }

  const updated = data as MaintenanceRecord;
  return { ...updated, cost: Number(updated.cost) || 0 };
}

export async function deleteMaintenanceRecord(
  client: SupabaseClient,
  userId: string,
  recordId: string,
  invoicePath?: string | null
): Promise<void> {
  const { error } = await client
    .from('maintenance_records')
    .delete()
    .eq('id', recordId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Bakım kaydı silinemedi: ${error.message}`);
  }

  if (invoicePath) {
    try {
      await deleteInvoicePhoto(client, invoicePath);
    } catch {
      // Best-effort cleanup of orphaned invoice file
    }
  }
}
