-- Hosted projects may disable automatic API grants. Only signed-in users need CRUD access; RLS still enforces ownership.
grant select, insert, update, delete on public.vehicles, public.maintenance_records to authenticated;
