import { SupabaseClient } from '@supabase/supabase-js';
import { ServiceTemplate, ServiceTemplateInput } from '../types/models';
import { validateServiceTemplateInput } from '../utils/validators';

function normalizeTemplatePayload(input: ServiceTemplateInput) {
  const payload: Record<string, unknown> = {
    vehicle_type: input.vehicle_type,
    service_category_id: input.service_category_id.trim(),
    name: input.name.trim(),
    interval_km: input.interval_km ?? null,
    interval_days: input.interval_days ?? null,
    default_notes: input.default_notes?.trim() ? input.default_notes.trim() : null,
  };
  if (input.id) payload.id = input.id;
  if (input.client_request_id) payload.client_request_id = input.client_request_id;
  if (input.last_mutation_id) payload.last_mutation_id = input.last_mutation_id;
  return payload;
}

export async function listServiceTemplates(
  client: SupabaseClient
): Promise<ServiceTemplate[]> {
  const { data, error } = await client
    .from('service_templates')
    .select('*')
    .order('vehicle_type', { ascending: true })
    .order('name', { ascending: true });

  if (error) {
    throw new Error(`Bakım şablonları yüklenemedi: ${error.message}`);
  }
  return (data ?? []) as ServiceTemplate[];
}

export async function createServiceTemplate(
  client: SupabaseClient,
  userId: string,
  input: ServiceTemplateInput
): Promise<ServiceTemplate> {
  const validation = validateServiceTemplateInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError ?? 'Şablon bilgileri geçersiz.');
  }

  const { data, error } = await client
    .from('service_templates')
    .insert({
      user_id: userId,
      ...normalizeTemplatePayload(input),
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505' && input.client_request_id) {
      const existing = await client
        .from('service_templates')
        .select('*')
        .eq('user_id', userId)
        .eq('client_request_id', input.client_request_id)
        .maybeSingle();
      if (existing.data) return existing.data as ServiceTemplate;
    }
    throw new Error(`Şablon eklenemedi: ${error.message}`);
  }
  return data as ServiceTemplate;
}

export async function updateServiceTemplate(
  client: SupabaseClient,
  userId: string,
  templateId: string,
  input: ServiceTemplateInput
): Promise<ServiceTemplate> {
  const validation = validateServiceTemplateInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError ?? 'Şablon bilgileri geçersiz.');
  }

  const payload = normalizeTemplatePayload({
    ...input,
    id: undefined,
    last_mutation_id: input.last_mutation_id ?? input.client_request_id ?? null,
  });

  let query = client
    .from('service_templates')
    .update(payload)
    .eq('id', templateId)
    .eq('user_id', userId);

  if (input.expected_version !== undefined) {
    query = query.eq('version', input.expected_version);
  }

  const { data, error } = await query.select().maybeSingle();
  if (error) {
    throw new Error(`Şablon güncellenemedi: ${error.message}`);
  }
  if (!data) {
    throw new Error(
      'VERSION_CONFLICT: Şablon başka bir cihazda güncellenmiş. Lütfen çakışmayı çözün.'
    );
  }
  return data as ServiceTemplate;
}

export async function deleteServiceTemplate(
  client: SupabaseClient,
  userId: string,
  templateId: string
): Promise<void> {
  const { error } = await client
    .from('service_templates')
    .delete()
    .eq('id', templateId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Şablon silinemedi: ${error.message}`);
  }
}
