-- How people add medicines, for the testing round: scanning vs typing.
-- Anonymous by design: no account, no medicine names or label text, no photo.
-- Only timings, how clearly each field was read, and whether the person kept or
-- corrected it. The app can add rows but nobody can read them through the app;
-- the owner reads totals with the read-only results workflow. Additive, re-runnable.

create table if not exists public.entry_metrics (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  method text not null check (method in ('scan', 'manual')),
  outcome text not null check (outcome in ('saved', 'test_only')),
  kind text check (kind in ('prescription', 'supplement', 'unknown')),
  device text check (device in ('iphone', 'android', 'computer', 'other')),
  ocr_ms integer check (ocr_ms between 0 and 600000),
  total_ms integer check (total_ms between 0 and 7200000),
  confidence smallint check (confidence between 0 and 100),
  -- per field: how it was read ('found' | 'check' | 'missing') and what the person did ('kept' | 'corrected' | 'filled' | 'empty')
  name_read text, name_result text,
  strength_read text, strength_result text,
  directions_read text, directions_result text,
  units_read text, units_result text,
  times_read text, times_result text,
  constraint entry_metrics_reads check (
    coalesce(name_read, 'found') in ('found', 'check', 'missing') and coalesce(strength_read, 'found') in ('found', 'check', 'missing')
    and coalesce(directions_read, 'found') in ('found', 'check', 'missing') and coalesce(units_read, 'found') in ('found', 'check', 'missing')
    and coalesce(times_read, 'found') in ('found', 'check', 'missing')),
  constraint entry_metrics_results check (
    coalesce(name_result, 'kept') in ('kept', 'corrected', 'filled', 'empty') and coalesce(strength_result, 'kept') in ('kept', 'corrected', 'filled', 'empty')
    and coalesce(directions_result, 'kept') in ('kept', 'corrected', 'filled', 'empty') and coalesce(units_result, 'kept') in ('kept', 'corrected', 'filled', 'empty')
    and coalesce(times_result, 'kept') in ('kept', 'corrected', 'filled', 'empty'))
);

alter table public.entry_metrics enable row level security;
revoke all on public.entry_metrics from anon, authenticated;
grant insert (method, outcome, kind, device, ocr_ms, total_ms, confidence, name_read, name_result, strength_read, strength_result,
              directions_read, directions_result, units_read, units_result, times_read, times_result)
  on public.entry_metrics to authenticated;
grant select, insert, update, delete on public.entry_metrics to service_role;
drop policy if exists entry_metrics_insert on public.entry_metrics;
create policy entry_metrics_insert on public.entry_metrics for insert to authenticated with check (true);

create or replace function public.entry_metrics_limit() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if (select count(*) from public.entry_metrics where created_at > now() - interval '1 minute') >= 60 then
    raise exception 'Too many at once. Please try again in a minute.' using errcode = '54000';
  end if;
  return new;
end $$;
revoke all on function public.entry_metrics_limit() from public, anon, authenticated;
drop trigger if exists entry_metrics_limit on public.entry_metrics;
create trigger entry_metrics_limit before insert on public.entry_metrics for each row execute function public.entry_metrics_limit();
