import { SupabaseClient } from '@supabase/supabase-js';
import { Vehicle, VehicleInput } from '../types/models';
import { validateVehicleInput } from '../utils/validators';

function normalizeVehiclePayload(input: VehicleInput) {
  return {
    vehicle_type: input.vehicle_type,
    make: input.make.trim(),
    model: input.model.trim(),
    year: input.year ?? null,
    plate: input.plate?.trim() ? input.plate.trim().toUpperCase() : null,
    mileage: input.mileage,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };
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

  const { data, error } = await client
    .from('vehicles')
    .update(normalizeVehiclePayload(input))
    .eq('id', vehicleId)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) {
    throw new Error(`Araç güncellenemedi: ${error.message}`);
  }
  return data as Vehicle;
}

export async function deleteVehicle(
  client: SupabaseClient,
  userId: string,
  vehicleId: string
): Promise<void> {
  const { error } = await client
    .from('vehicles')
    .delete()
    .eq('id', vehicleId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Araç silinemedi: ${error.message}`);
  }
}
