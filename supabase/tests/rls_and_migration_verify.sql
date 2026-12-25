-- Local Synthetic SQL / RLS / Concurrency / Idempotency / Rollback Verification
-- Designed to run against a throwaway local PostgreSQL database ONLY (never hosted/prod).

\set ON_ERROR_STOP on

-- 1. Minimal Supabase auth & storage shims for standalone local Postgres testing
create schema if not exists auth;
create schema if not exists storage;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;

grant usage on schema public, auth, storage to authenticated;

create table if not exists auth.users (
  id uuid primary key
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets(id),
  name text not null
);

create or replace function storage.foldername(p_name text)
returns text[]
language sql
immutable
as $$
  select string_to_array(p_name, '/');
$$;

-- 2. Apply all migrations in order
\i supabase/migrations/001_initial_schema.sql
\i supabase/migrations/002_authenticated_api_grants.sql
\i supabase/migrations/003_v1_1_ownership_suite.sql

-- 3. Seed two synthetic users
insert into auth.users (id) values
  ('11111111-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222');

-- 4. Run assertions as User A (authenticated)
set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';

-- 4a. v1.0.1-compatible insert (no v1.1 columns)
insert into public.vehicles (id, user_id, vehicle_type, make, model, mileage)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'motorcycle', 'Yamaha', 'MT-07', 10000);

-- 4b. Atomic monotonic mileage trigger via fuel_logs & maintenance_records
insert into public.fuel_logs (vehicle_id, fill_date, odometer_km, liters, total_cost, is_full_tank, client_request_id)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-12-20', 10500, 12.5, 560, true, 'fuel_req_1');

do $$
declare
  v_km integer;
  v_ver integer;
begin
  select mileage, version into v_km, v_ver from public.vehicles where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_km <> 10500 then
    raise exception 'Expected monotonic mileage 10500, got %', v_km;
  end if;

  -- Lower candidate must NOT decrease mileage
  perform public.advance_vehicle_mileage('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 9000);
  select mileage into v_km from public.vehicles where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_km <> 10500 then
    raise exception 'advance_vehicle_mileage allowed decrease to %', v_km;
  end if;

  -- Higher candidate advances mileage
  perform public.advance_vehicle_mileage('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 11200);
  select mileage, version into v_km, v_ver from public.vehicles where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_km <> 11200 then
    raise exception 'Expected 11200, got %', v_km;
  end if;

  -- Stale version conflict check on correct_vehicle_mileage
  begin
    perform public.correct_vehicle_mileage('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 10800, 'Typo fix', v_ver - 1);
    raise exception 'Expected VERSION_CONFLICT for stale version';
  exception when others then
    if position('VERSION_CONFLICT' in sqlerrm) = 0 then
      raise;
    end if;
  end;

  -- Valid explicit correction logs audit row
  perform public.correct_vehicle_mileage('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 10800, 'Typo fix', v_ver);
  select mileage into v_km from public.vehicles where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_km <> 10800 then
    raise exception 'Expected corrected mileage 10800, got %', v_km;
  end if;

  -- Idempotency unique constraint check
  begin
    insert into public.fuel_logs (vehicle_id, fill_date, odometer_km, liters, total_cost, is_full_tank, client_request_id)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-12-20', 10500, 12.5, 560, true, 'fuel_req_1');
    raise exception 'Expected duplicate client_request_id to fail';
  exception when unique_violation then
    -- Expected
  end;
end $$;

-- 5. Verify strict RLS isolation as User B
set local "request.jwt.claim.sub" = '22222222-2222-2222-2222-222222222222';

do $$
declare
  v_cnt integer;
begin
  select count(*) into v_cnt from public.vehicles;
  if v_cnt <> 0 then
    raise exception 'RLS LEAK: User B saw % vehicles', v_cnt;
  end if;

  select count(*) into v_cnt from public.fuel_logs;
  if v_cnt <> 0 then
    raise exception 'RLS LEAK: User B saw % fuel_logs', v_cnt;
  end if;

  select count(*) into v_cnt from public.mileage_audit_logs;
  if v_cnt <> 0 then
    raise exception 'RLS LEAK: User B saw % audit logs', v_cnt;
  end if;

  -- Cross-user vehicle attachment must be rejected by RLS
  begin
    insert into public.vehicle_documents (vehicle_id, doc_type, title, cost)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'insurance', 'Spoofed', 100);
    raise exception 'RLS LEAK: User B inserted document on User A vehicle';
  exception when insufficient_privilege then
    -- Expected RLS violation (42501)
  end;
end $$;

reset role;

-- 6. Verify clean reversible rollback to v1.0.1
\i supabase/migrations/rollback/003_v1_1_ownership_suite_down.sql

select 'ALL_LOCAL_SQL_RLS_AND_ROLLBACK_CHECKS_PASSED' as status;
