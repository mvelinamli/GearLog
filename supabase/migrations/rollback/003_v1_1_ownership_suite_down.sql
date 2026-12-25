-- GearLog v1.1 Reversal Script (003_v1_1_ownership_suite_down.sql)
-- Restores schema to v1.0.1 state cleanly.
-- WARNING: NEVER run this destructive down migration after real v1.1 user writes exist!
-- Because 003_v1_1_ownership_suite.sql is strictly additive and backwards-compatible with
-- v1.0.1 clients, if you need to roll back the mobile app binary to v1.0.1, PRESERVE the
-- v1.1 schema so no user data is lost. Use this script ONLY on empty/test databases.

-- 1. Drop RPCs and mileage sync triggers
drop trigger if exists trg_fuel_sync_mileage on public.fuel_logs;
drop trigger if exists trg_maintenance_sync_mileage on public.maintenance_records;
drop function if exists public.sync_vehicle_mileage_from_fuel();
drop function if exists public.sync_vehicle_mileage_from_maintenance();
drop function if exists public.correct_vehicle_mileage(uuid, integer, text, integer);
drop function if exists public.advance_vehicle_mileage(uuid, integer);

-- 2. Restore original v1.0.1 updated_at triggers
drop trigger if exists trg_vehicles_updated_at on public.vehicles;
create trigger trg_vehicles_updated_at
before update on public.vehicles
for each row
execute function public.set_updated_at();

drop trigger if exists trg_maintenance_records_updated_at on public.maintenance_records;
create trigger trg_maintenance_records_updated_at
before update on public.maintenance_records
for each row
execute function public.set_updated_at();

-- 3. Drop new v1.1 tables
drop table if exists public.mileage_audit_logs;
drop table if exists public.service_templates;
drop table if exists public.fuel_logs;
drop table if exists public.vehicle_documents;

-- 4. Drop additive columns & indexes on v1.0.1 tables
drop index if exists public.idx_maintenance_vehicle_category;
drop index if exists public.idx_maintenance_user_client_req;
drop index if exists public.idx_vehicles_user_client_req;

alter table public.maintenance_records
  drop column if exists service_category_id,
  drop column if exists cost_category,
  drop column if exists provider,
  drop column if exists parts,
  drop column if exists client_request_id,
  drop column if exists last_mutation_id,
  drop column if exists version;

alter table public.vehicles
  drop column if exists version,
  drop column if exists client_request_id,
  drop column if exists last_mutation_id;

drop function if exists public.bump_version_and_updated_at();
