import { SupabaseClient } from '@supabase/supabase-js';
import { Vehicle, VehicleInput } from '../types/models';
import { validateVehicleInput } from '../utils/validators';

function normalizeVehiclePayload(input: VehicleInput) {
  const base: Record<string, unknown> = {
    vehicle_type: input.vehicle_type,
    make: input.make.trim(),
    model: input.model.trim(),
    year: input.year ?? null,
    plate: input.plate?.trim() ? input.plate.trim().toUpperCase() : null,
    mileage: input.mileage,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };
  if (input.id) base.id = input.id;
  if (input.client_request_id) base.client_request_id = input.client_request_id;
  if (input.last_mutation_id) base.last_mutation_id = input.last_mutation_id;
  return base;
}

export async function listVehicles(client: SupabaseClient): Promise<Vehicle[]> {
  const { data, error } = await client
    .from('vehicles')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Araçlar yüklenemedi: ${error.message}`);
  }
  return (data ?? []) as Vehicle[];
}

export async function getVehicleById(
  client: SupabaseClient,
  vehicleId: string
): Promise<Vehicle | null> {
  const { data, error } = await client
    .from('vehicles')
    .select('*')
    .eq('id', vehicleId)
    .maybeSingle();

  if (error) {
    throw new Error(`Araç bilgisi alınamadı: ${error.message}`);
  }
  return (data as Vehicle | null) ?? null;
}

export async function createVehicle(
  client: SupabaseClient,
  userId: string,
  input: VehicleInput
): Promise<Vehicle> {
  const validation = validateVehicleInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError ?? 'Araç bilgileri geçersiz.');
  }

  const { data, error } = await client
    .from('vehicles')
    .insert({
      user_id: userId,
      ...normalizeVehiclePayload(input),
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      if (input.client_request_id) {
        const existing = await client
          .from('vehicles')
          .select('*')
          .eq('user_id', userId)
          .eq('client_request_id', input.client_request_id)
          .maybeSingle();
        if (existing.data) return existing.data as Vehicle;
      }
      if (input.id) {
        const byId = await getVehicleById(client, input.id);
        if (byId) return byId;
      }
    }
    throw new Error(`Araç eklenemedi: ${error.message}`);
  }
  return data as Vehicle;
}

export async function updateVehicle(
  client: SupabaseClient,
  userId: string,
  vehicleId: string,
  input: VehicleInput
): Promise<Vehicle> {
  const validation = validateVehicleInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError ?? 'Araç bilgileri geçersiz.');
  }

  const payload = normalizeVehiclePayload({
    ...input,
    id: undefined,
    last_mutation_id: input.last_mutation_id ?? input.client_request_id ?? null,
  });

  let query = client
    .from('vehicles')
    .update(payload)
    .eq('id', vehicleId)
    .eq('user_id', userId);

  if (input.expected_version !== undefined) {
    query = query.eq('version', input.expected_version);
  }

  const { data, error } = await query.select().maybeSingle();

  if (error) {
    throw new Error(`Araç güncellenemedi: ${error.message}`);
  }
  if (!data) {
    // Check if our own update already committed (response-lost retry idempotency)
    const mutationId = input.last_mutation_id ?? input.client_request_id;
    if (mutationId) {
      const current = await getVehicleById(client, vehicleId).catch(() => null);
      if (current && current.last_mutation_id === mutationId) {
        return current;
      }
    }
    throw new Error(
      'VERSION_CONFLICT: Araç başka bir cihazda güncellenmiş. Lütfen çakışmayı çözün.'
    );
  }
  return data as Vehicle;
}

export async function advanceVehicleMileage(
  client: SupabaseClient,
  vehicleId: string,
  candidateMileage: number
): Promise<Vehicle> {
  if (
    !Number.isInteger(candidateMileage) ||
    candidateMileage < 0 ||
    candidateMileage > 10_000_000
  ) {
    throw new Error('Kilometre 0 ile 10.000.000 arasında tam sayı olmalıdır.');
  }

  const { data, error } = await client.rpc('advance_vehicle_mileage', {
    p_vehicle_id: vehicleId,
    p_candidate_mileage: candidateMileage,
  });

  if (error) {
    throw new Error(`Kilometre güncellenemedi: ${error.message}`);
  }
  return data as Vehicle;
}

export async function correctVehicleMileage(
  client: SupabaseClient,
  vehicleId: string,
  newMileage: number,
  reason: string,
  expectedVersion?: number
): Promise<Vehicle> {
  if (
    !Number.isInteger(newMileage) ||
    newMileage < 0 ||
    newMileage > 10_000_000
  ) {
    throw new Error('Kilometre 0 ile 10.000.000 arasında tam sayı olmalıdır.');
  }
  if (!reason.trim()) {
    throw new Error('Kilometre düzeltme açıklaması zorunludur.');
  }

  const { data, error } = await client.rpc('correct_vehicle_mileage', {
    p_vehicle_id: vehicleId,
    p_new_mileage: newMileage,
    p_reason: reason.trim(),
    p_expected_version: expectedVersion ?? null,
  });

  if (error) {
    throw new Error(`Kilometre düzeltilemedi: ${error.message}`);
  }
  return data as Vehicle;
}

export async function deleteVehicle(
  client: SupabaseClient,
  userId: string,
  vehicleId: string,
  expectedVersion?: number
): Promise<void> {
  if (expectedVersion !== undefined) {
    const { data, error } = await client
      .from('vehicles')
      .delete()
      .eq('id', vehicleId)
      .eq('user_id', userId)
      .eq('version', expectedVersion)
      .select('id');

    if (error) {
      throw new Error(`Araç silinemedi: ${error.message}`);
    }
    if (!data || data.length === 0) {
      const stillThere = await getVehicleById(client, vehicleId).catch(() => null);
      if (stillThere) {
        throw new Error(
          'VERSION_CONFLICT: Araç başka bir cihazda güncellendiği için silme işlemi durduruldu.'
        );
      }
      // Already deleted -> idempotent success
    }
    return;
  }

  const { error } = await client
    .from('vehicles')
    .delete()
    .eq('id', vehicleId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Araç silinemedi: ${error.message}`);
  }
}
