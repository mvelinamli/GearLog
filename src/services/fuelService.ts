import { SupabaseClient } from '@supabase/supabase-js';
import { FuelLog, FuelLogInput } from '../types/models';
import { validateFuelLogInput } from '../utils/validators';

function normalizeFuelPayload(input: FuelLogInput) {
  const computedPpl =
    input.price_per_liter !== undefined && input.price_per_liter !== null
      ? Number(input.price_per_liter.toFixed(3))
      : input.liters > 0 && input.total_cost > 0
      ? Number((input.total_cost / input.liters).toFixed(3))
      : null;

  const payload: Record<string, unknown> = {
    vehicle_id: input.vehicle_id,
    fill_date: input.fill_date.trim(),
    odometer_km: input.odometer_km,
    liters: Number(input.liters.toFixed(3)),
    total_cost: Number(input.total_cost.toFixed(2)),
    price_per_liter: computedPpl,
    is_full_tank: Boolean(input.is_full_tank),
    station: input.station?.trim() ? input.station.trim() : null,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };
  if (input.id) payload.id = input.id;
  if (input.client_request_id) payload.client_request_id = input.client_request_id;
  if (input.last_mutation_id) payload.last_mutation_id = input.last_mutation_id;
  return payload;
}

export async function listFuelLogs(
  client: SupabaseClient,
  vehicleId?: string
): Promise<FuelLog[]> {
  let query = client
    .from('fuel_logs')
    .select('*')
    .order('fill_date', { ascending: false })
    .order('odometer_km', { ascending: false });

  if (vehicleId) {
    query = query.eq('vehicle_id', vehicleId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Yakıt kayıtları yüklenemedi: ${error.message}`);
  }
  return ((data ?? []) as FuelLog[]).map((row) => ({
    ...row,
    liters: Number(row.liters) || 0,
    total_cost: Number(row.total_cost) || 0,
    price_per_liter:
      row.price_per_liter !== null ? Number(row.price_per_liter) : null,
  }));
}

export async function getFuelLogById(
  client: SupabaseClient,
  logId: string
): Promise<FuelLog | null> {
  const { data, error } = await client
    .from('fuel_logs')
    .select('*')
    .eq('id', logId)
    .maybeSingle();
  if (error) throw new Error(`Yakıt kaydı alınamadı: ${error.message}`);
  if (!data) return null;
  const row = data as FuelLog;
  return {
    ...row,
    liters: Number(row.liters) || 0,
    total_cost: Number(row.total_cost) || 0,
    price_per_liter:
      row.price_per_liter !== null ? Number(row.price_per_liter) : null,
  };
}

export async function createFuelLog(
  client: SupabaseClient,
  userId: string,
  input: FuelLogInput
): Promise<FuelLog> {
  const validation = validateFuelLogInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError ?? 'Yakıt bilgileri geçersiz.');
  }

  const { data, error } = await client
    .from('fuel_logs')
    .insert({
      user_id: userId,
      ...normalizeFuelPayload(input),
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      if (input.client_request_id) {
        const existing = await client
          .from('fuel_logs')
          .select('*')
          .eq('user_id', userId)
          .eq('client_request_id', input.client_request_id)
          .maybeSingle();
        if (existing.data) {
          const row = existing.data as FuelLog;
          return {
            ...row,
            liters: Number(row.liters) || 0,
            total_cost: Number(row.total_cost) || 0,
          };
        }
      }
      if (input.id) {
        const byId = await getFuelLogById(client, input.id);
        if (byId) return byId;
      }
    }
    throw new Error(`Yakıt kaydı eklenemedi: ${error.message}`);
  }

  const created = data as FuelLog;
  return {
    ...created,
    liters: Number(created.liters) || 0,
    total_cost: Number(created.total_cost) || 0,
  };
}

export async function updateFuelLog(
  client: SupabaseClient,
  userId: string,
  logId: string,
  input: FuelLogInput
): Promise<FuelLog> {
  const validation = validateFuelLogInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError ?? 'Yakıt bilgileri geçersiz.');
  }

  const payload = normalizeFuelPayload({
    ...input,
    id: undefined,
    last_mutation_id: input.last_mutation_id ?? input.client_request_id ?? null,
  });

  let query = client
    .from('fuel_logs')
    .update(payload)
    .eq('id', logId)
    .eq('user_id', userId);

  if (input.expected_version !== undefined) {
    query = query.eq('version', input.expected_version);
  }

  const { data, error } = await query.select().maybeSingle();
  if (error) {
    throw new Error(`Yakıt kaydı güncellenemedi: ${error.message}`);
  }
  if (!data) {
    const mutationId = input.last_mutation_id ?? input.client_request_id;
    if (mutationId) {
      const current = await getFuelLogById(client, logId).catch(() => null);
      if (current && current.last_mutation_id === mutationId) {
        return current;
      }
    }
    throw new Error(
      'VERSION_CONFLICT: Yakıt kaydı başka bir cihazda güncellenmiş. Lütfen çakışmayı çözün.'
    );
  }

  const updated = data as FuelLog;
  return {
    ...updated,
    liters: Number(updated.liters) || 0,
    total_cost: Number(updated.total_cost) || 0,
  };
}

export async function deleteFuelLog(
  client: SupabaseClient,
  userId: string,
  logId: string,
  expectedVersion?: number
): Promise<void> {
  if (expectedVersion !== undefined) {
    const { data, error } = await client
      .from('fuel_logs')
      .delete()
      .eq('id', logId)
      .eq('user_id', userId)
      .eq('version', expectedVersion)
      .select('id');

    if (error) {
      throw new Error(`Yakıt kaydı silinemedi: ${error.message}`);
    }
    if (!data || data.length === 0) {
      const stillThere = await getFuelLogById(client, logId).catch(() => null);
      if (stillThere) {
        throw new Error(
          'VERSION_CONFLICT: Yakıt kaydı başka bir cihazda güncellendiği için silme durduruldu.'
        );
      }
      return;
    }
    return;
  }

  const { error } = await client
    .from('fuel_logs')
    .delete()
    .eq('id', logId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Yakıt kaydı silinemedi: ${error.message}`);
  }
}
