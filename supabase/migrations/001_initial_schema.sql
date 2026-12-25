-- GearLog Initial Schema, RLS Policies, and Private Invoice Storage
-- Run this script in your Supabase project's SQL Editor or via Supabase CLI.

-- 1. Extensions
create extension if not exists pgcrypto;

-- 2. Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 3. Vehicles table
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  vehicle_type text not null check (vehicle_type in ('car', 'motorcycle')),
  make text not null check (char_length(trim(make)) > 0 and char_length(make) <= 80),
  model text not null check (char_length(trim(model)) > 0 and char_length(model) <= 80),
  year integer check (year is null or (year >= 1900 and year <= 2100)),
  plate text check (plate is null or char_length(plate) <= 20),
  mileage integer not null default 0 check (mileage >= 0 and mileage <= 10000000),
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_vehicles_user_id on public.vehicles(user_id);

drop trigger if exists trg_vehicles_updated_at on public.vehicles;
create trigger trg_vehicles_updated_at
before update on public.vehicles
for each row
execute function public.set_updated_at();

-- 4. Maintenance records table
create table if not exists public.maintenance_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  maintenance_date date not null,
  maintenance_type text not null check (char_length(trim(maintenance_type)) > 0 and char_length(maintenance_type) <= 80),
  cost numeric(12, 2) not null default 0 check (cost >= 0),
  mileage_at_service integer check (mileage_at_service is null or (mileage_at_service >= 0 and mileage_at_service <= 10000000)),
  notes text check (notes is null or char_length(notes) <= 2000),
  next_service_date date,
  next_service_km integer check (next_service_km is null or (next_service_km >= 0 and next_service_km <= 10000000)),
  invoice_path text check (invoice_path is null or char_length(invoice_path) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_maintenance_records_user_id on public.maintenance_records(user_id);
create index if not exists idx_maintenance_records_vehicle_id on public.maintenance_records(vehicle_id);
create index if not exists idx_maintenance_records_date on public.maintenance_records(maintenance_date desc);

drop trigger if exists trg_maintenance_records_updated_at on public.maintenance_records;
create trigger trg_maintenance_records_updated_at
before update on public.maintenance_records
for each row
execute function public.set_updated_at();

-- 5. Row Level Security (RLS) for vehicles
alter table public.vehicles enable row level security;
alter table public.vehicles force row level security;

drop policy if exists "vehicles_select_own" on public.vehicles;
create policy "vehicles_select_own"
on public.vehicles
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "vehicles_insert_own" on public.vehicles;
create policy "vehicles_insert_own"
on public.vehicles
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "vehicles_update_own" on public.vehicles;
create policy "vehicles_update_own"
on public.vehicles
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "vehicles_delete_own" on public.vehicles;
create policy "vehicles_delete_own"
on public.vehicles
for delete
to authenticated
using (auth.uid() = user_id);

-- 6. Row Level Security (RLS) for maintenance_records
alter table public.maintenance_records enable row level security;
alter table public.maintenance_records force row level security;

drop policy if exists "maintenance_select_own" on public.maintenance_records;
create policy "maintenance_select_own"
on public.maintenance_records
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "maintenance_insert_own" on public.maintenance_records;
create policy "maintenance_insert_own"
on public.maintenance_records
for insert
to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.vehicles v
    where v.id = vehicle_id
      and v.user_id = auth.uid()
  )
);

drop policy if exists "maintenance_update_own" on public.maintenance_records;
create policy "maintenance_update_own"
on public.maintenance_records
for update
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.vehicles v
    where v.id = vehicle_id
      and v.user_id = auth.uid()
  )
);

drop policy if exists "maintenance_delete_own" on public.maintenance_records;
create policy "maintenance_delete_own"
on public.maintenance_records
for delete
to authenticated
using (auth.uid() = user_id);

-- 7. Private Storage Bucket for Invoice Photos (per-user folder isolation)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'invoices',
  'invoices',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "invoices_select_own_folder" on storage.objects;
create policy "invoices_select_own_folder"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'invoices'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "invoices_insert_own_folder" on storage.objects;
create policy "invoices_insert_own_folder"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'invoices'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "invoices_update_own_folder" on storage.objects;
create policy "invoices_update_own_folder"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'invoices'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'invoices'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "invoices_delete_own_folder" on storage.objects;
create policy "invoices_delete_own_folder"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'invoices'
  and (storage.foldername(name))[1] = auth.uid()::text
);
