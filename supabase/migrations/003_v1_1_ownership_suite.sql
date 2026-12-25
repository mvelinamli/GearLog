-- GearLog v1.1 Additive Ownership Suite Migration
-- Fully backwards-compatible with GearLog v1.0.1 iOS clients.
-- Reversal script: supabase/migrations/rollback/003_v1_1_ownership_suite_down.sql

-- 1. Optimistic concurrency version + updated_at trigger helper
create or replace function public.bump_version_and_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  new.version = coalesce(old.version, 1) + 1;
  return new;
end;
$$;

-- 2. Additive columns on existing tables (nullable or defaulted for v1.0.1 compatibility)
alter table public.vehicles
  add column if not exists version integer not null default 1,
  add column if not exists client_request_id text check (client_request_id is null or char_length(client_request_id) <= 120),
  add column if not exists last_mutation_id text check (last_mutation_id is null or char_length(last_mutation_id) <= 120);

create unique index if not exists idx_vehicles_user_client_req
  on public.vehicles (user_id, client_request_id)
  where client_request_id is not null;

drop trigger if exists trg_vehicles_updated_at on public.vehicles;
create trigger trg_vehicles_updated_at
before update on public.vehicles
for each row
execute function public.bump_version_and_updated_at();

alter table public.maintenance_records
  add column if not exists service_category_id text check (service_category_id is null or char_length(service_category_id) <= 80),
  add column if not exists cost_category text not null default 'maintenance'
    check (cost_category in ('maintenance', 'repair', 'tires', 'insurance', 'inspection', 'tax', 'accessory', 'other')),
  add column if not exists provider text check (provider is null or char_length(provider) <= 120),
  add column if not exists parts text check (parts is null or char_length(parts) <= 1000),
  add column if not exists client_request_id text check (client_request_id is null or char_length(client_request_id) <= 120),
  add column if not exists last_mutation_id text check (last_mutation_id is null or char_length(last_mutation_id) <= 120),
  add column if not exists version integer not null default 1;

create index if not exists idx_maintenance_vehicle_category
  on public.maintenance_records (vehicle_id, service_category_id, maintenance_date desc);

create unique index if not exists idx_maintenance_user_client_req
  on public.maintenance_records (user_id, client_request_id)
  where client_request_id is not null;

drop trigger if exists trg_maintenance_records_updated_at on public.maintenance_records;
create trigger trg_maintenance_records_updated_at
before update on public.maintenance_records
for each row
execute function public.bump_version_and_updated_at();

-- 3. Vehicle documents table (inspection, insurance, kasko, warranty, etc.)
create table if not exists public.vehicle_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  doc_type text not null check (doc_type in ('inspection', 'insurance', 'kasko', 'warranty', 'registration', 'other')),
  title text not null check (char_length(trim(title)) > 0 and char_length(title) <= 120),
  provider text check (provider is null or char_length(provider) <= 120),
  policy_number text check (policy_number is null or char_length(policy_number) <= 80),
  start_date date,
  expiry_date date,
  cost numeric(12, 2) not null default 0 check (cost >= 0),
  include_in_tco boolean not null default true,
  document_path text check (document_path is null or char_length(document_path) <= 500),
  notes text check (notes is null or char_length(notes) <= 2000),
  client_request_id text check (client_request_id is null or char_length(client_request_id) <= 120),
  last_mutation_id text check (last_mutation_id is null or char_length(last_mutation_id) <= 120),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expiry_date is null or start_date is null or expiry_date >= start_date)
);

create index if not exists idx_vehicle_documents_user_id on public.vehicle_documents(user_id);
create index if not exists idx_vehicle_documents_vehicle_id on public.vehicle_documents(vehicle_id);
create index if not exists idx_vehicle_documents_expiry on public.vehicle_documents(expiry_date);
create unique index if not exists idx_vehicle_documents_user_client_req
  on public.vehicle_documents (user_id, client_request_id)
  where client_request_id is not null;

drop trigger if exists trg_vehicle_documents_updated_at on public.vehicle_documents;
create trigger trg_vehicle_documents_updated_at
before update on public.vehicle_documents
for each row
execute function public.bump_version_and_updated_at();

-- 4. Fuel logs table (full / partial tank tracking)
create table if not exists public.fuel_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  fill_date date not null,
  odometer_km integer not null check (odometer_km >= 0 and odometer_km <= 10000000),
  liters numeric(10, 3) not null check (liters > 0 and liters <= 1000),
  total_cost numeric(12, 2) not null default 0 check (total_cost >= 0),
  price_per_liter numeric(10, 3) check (price_per_liter is null or price_per_liter >= 0),
  is_full_tank boolean not null default true,
  station text check (station is null or char_length(station) <= 120),
  notes text check (notes is null or char_length(notes) <= 1000),
  client_request_id text check (client_request_id is null or char_length(client_request_id) <= 120),
  last_mutation_id text check (last_mutation_id is null or char_length(last_mutation_id) <= 120),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_fuel_logs_user_id on public.fuel_logs(user_id);
create index if not exists idx_fuel_logs_vehicle_odometer on public.fuel_logs(vehicle_id, odometer_km asc, fill_date asc);
create unique index if not exists idx_fuel_logs_user_client_req
  on public.fuel_logs (user_id, client_request_id)
  where client_request_id is not null;

drop trigger if exists trg_fuel_logs_updated_at on public.fuel_logs;
create trigger trg_fuel_logs_updated_at
before update on public.fuel_logs
for each row
execute function public.bump_version_and_updated_at();

-- 5. User-configurable service templates (motorcycle & car; user-defined intervals only)
create table if not exists public.service_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  vehicle_type text not null check (vehicle_type in ('car', 'motorcycle')),
  service_category_id text not null check (char_length(trim(service_category_id)) > 0 and char_length(service_category_id) <= 80),
  name text not null check (char_length(trim(name)) > 0 and char_length(name) <= 100),
  interval_km integer check (interval_km is null or (interval_km > 0 and interval_km <= 500000)),
  interval_days integer check (interval_days is null or (interval_days > 0 and interval_days <= 3650)),
  default_notes text check (default_notes is null or char_length(default_notes) <= 1000),
  client_request_id text check (client_request_id is null or char_length(client_request_id) <= 120),
  last_mutation_id text check (last_mutation_id is null or char_length(last_mutation_id) <= 120),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_service_templates_user_id on public.service_templates(user_id);
create unique index if not exists idx_service_templates_user_client_req
  on public.service_templates (user_id, client_request_id)
  where client_request_id is not null;

drop trigger if exists trg_service_templates_updated_at on public.service_templates;
create trigger trg_service_templates_updated_at
before update on public.service_templates
for each row
execute function public.bump_version_and_updated_at();

-- 6. Explicit mileage correction audit log
create table if not exists public.mileage_audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  previous_mileage integer not null check (previous_mileage >= 0 and previous_mileage <= 10000000),
  new_mileage integer not null check (new_mileage >= 0 and new_mileage <= 10000000),
  reason text not null check (char_length(trim(reason)) > 0 and char_length(reason) <= 300),
  created_at timestamptz not null default now()
);

create index if not exists idx_mileage_audit_vehicle_id on public.mileage_audit_logs(vehicle_id, created_at desc);

-- 7. Atomic monotonic mileage sync triggers on maintenance_records and fuel_logs
create or replace function public.sync_vehicle_mileage_from_maintenance()
returns trigger
language plpgsql
as $$
begin
  if new.mileage_at_service is not null then
    update public.vehicles
    set mileage = greatest(mileage, new.mileage_at_service)
    where id = new.vehicle_id
      and user_id = new.user_id
      and mileage < new.mileage_at_service;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_maintenance_sync_mileage on public.maintenance_records;
create trigger trg_maintenance_sync_mileage
after insert or update of mileage_at_service on public.maintenance_records
for each row
execute function public.sync_vehicle_mileage_from_maintenance();

create or replace function public.sync_vehicle_mileage_from_fuel()
returns trigger
language plpgsql
as $$
begin
  if new.odometer_km is not null then
    update public.vehicles
    set mileage = greatest(mileage, new.odometer_km)
    where id = new.vehicle_id
      and user_id = new.user_id
      and mileage < new.odometer_km;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_fuel_sync_mileage on public.fuel_logs;
create trigger trg_fuel_sync_mileage
after insert or update of odometer_km on public.fuel_logs
for each row
execute function public.sync_vehicle_mileage_from_fuel();

-- 8. Atomic monotonic mileage advance & explicit correction RPCs (SECURITY INVOKER -> respects RLS)
create or replace function public.advance_vehicle_mileage(
  p_vehicle_id uuid,
  p_candidate_mileage integer
)
returns public.vehicles
language plpgsql
security invoker
as $$
declare
  v_row public.vehicles;
begin
  if p_candidate_mileage is null or p_candidate_mileage < 0 or p_candidate_mileage > 10000000 then
    raise exception 'Kilometre 0 ile 10.000.000 arasında olmalıdır.';
  end if;

  update public.vehicles
  set mileage = greatest(mileage, p_candidate_mileage)
  where id = p_vehicle_id
    and user_id = auth.uid()
  returning * into v_row;

  if not found then
    raise exception 'Araç bulunamadı veya yetkiniz yok.';
  end if;

  return v_row;
end;
$$;

create or replace function public.correct_vehicle_mileage(
  p_vehicle_id uuid,
  p_new_mileage integer,
  p_reason text,
  p_expected_version integer default null
)
returns public.vehicles
language plpgsql
security invoker
as $$
declare
  v_old_mileage integer;
  v_row public.vehicles;
begin
  if p_new_mileage is null or p_new_mileage < 0 or p_new_mileage > 10000000 then
    raise exception 'Kilometre 0 ile 10.000.000 arasında olmalıdır.';
  end if;

  if p_reason is null or char_length(trim(p_reason)) = 0 then
    raise exception 'Kilometre düzeltme açıklaması zorunludur.';
  end if;

  select mileage into v_old_mileage
  from public.vehicles
  where id = p_vehicle_id
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Araç bulunamadı veya yetkiniz yok.';
  end if;

  update public.vehicles
  set mileage = p_new_mileage
  where id = p_vehicle_id
    and user_id = auth.uid()
    and (p_expected_version is null or version = p_expected_version)
  returning * into v_row;

  if not found then
    raise exception 'VERSION_CONFLICT: Araç başka bir cihazda güncellenmiş.';
  end if;

  insert into public.mileage_audit_logs (user_id, vehicle_id, previous_mileage, new_mileage, reason)
  values (auth.uid(), p_vehicle_id, v_old_mileage, p_new_mileage, trim(p_reason));

  return v_row;
end;
$$;

-- 9. Forced Row Level Security (RLS) on all new tables
alter table public.vehicle_documents enable row level security;
alter table public.vehicle_documents force row level security;

drop policy if exists "vehicle_documents_select_own" on public.vehicle_documents;
create policy "vehicle_documents_select_own"
on public.vehicle_documents for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "vehicle_documents_insert_own" on public.vehicle_documents;
create policy "vehicle_documents_insert_own"
on public.vehicle_documents for insert to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.vehicles v
    where v.id = vehicle_id and v.user_id = auth.uid()
  )
);

drop policy if exists "vehicle_documents_update_own" on public.vehicle_documents;
create policy "vehicle_documents_update_own"
on public.vehicle_documents for update to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.vehicles v
    where v.id = vehicle_id and v.user_id = auth.uid()
  )
);

drop policy if exists "vehicle_documents_delete_own" on public.vehicle_documents;
create policy "vehicle_documents_delete_own"
on public.vehicle_documents for delete to authenticated
using (auth.uid() = user_id);

alter table public.fuel_logs enable row level security;
alter table public.fuel_logs force row level security;

drop policy if exists "fuel_logs_select_own" on public.fuel_logs;
create policy "fuel_logs_select_own"
on public.fuel_logs for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "fuel_logs_insert_own" on public.fuel_logs;
create policy "fuel_logs_insert_own"
on public.fuel_logs for insert to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.vehicles v
    where v.id = vehicle_id and v.user_id = auth.uid()
  )
);

drop policy if exists "fuel_logs_update_own" on public.fuel_logs;
create policy "fuel_logs_update_own"
on public.fuel_logs for update to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.vehicles v
    where v.id = vehicle_id and v.user_id = auth.uid()
  )
);

drop policy if exists "fuel_logs_delete_own" on public.fuel_logs;
create policy "fuel_logs_delete_own"
on public.fuel_logs for delete to authenticated
using (auth.uid() = user_id);

alter table public.service_templates enable row level security;
alter table public.service_templates force row level security;

drop policy if exists "service_templates_select_own" on public.service_templates;
create policy "service_templates_select_own"
on public.service_templates for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "service_templates_insert_own" on public.service_templates;
create policy "service_templates_insert_own"
on public.service_templates for insert to authenticated
with check (auth.uid() = user_id);

drop policy if exists "service_templates_update_own" on public.service_templates;
create policy "service_templates_update_own"
on public.service_templates for update to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "service_templates_delete_own" on public.service_templates;
create policy "service_templates_delete_own"
on public.service_templates for delete to authenticated
using (auth.uid() = user_id);

alter table public.mileage_audit_logs enable row level security;
alter table public.mileage_audit_logs force row level security;

drop policy if exists "mileage_audit_select_own" on public.mileage_audit_logs;
create policy "mileage_audit_select_own"
on public.mileage_audit_logs for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "mileage_audit_insert_own" on public.mileage_audit_logs;
create policy "mileage_audit_insert_own"
on public.mileage_audit_logs for insert to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.vehicles v
    where v.id = vehicle_id and v.user_id = auth.uid()
  )
);

-- 10. Explicit authenticated grants (matching 002_authenticated_api_grants.sql)
grant select, insert, update, delete on
  public.vehicle_documents,
  public.fuel_logs,
  public.service_templates
to authenticated;

grant select, insert on public.mileage_audit_logs to authenticated;

grant execute on function public.advance_vehicle_mileage(uuid, integer) to authenticated;
grant execute on function public.correct_vehicle_mileage(uuid, integer, text, integer) to authenticated;
