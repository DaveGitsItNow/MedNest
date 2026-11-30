-- Automatic interaction checks (owner: "interaction checking should always happen
-- automatically"). Every time a person's medicine list changes, a check of the whole
-- list is requested here, with no one having to ask.
--
-- Checks may only come from a licensed, clinically validated drug-interaction source
-- (owner directive, Nov 29). None is connected yet (NLM's free interaction API was
-- shut down on 2024-01-02), so each request is recorded as 'not_connected' and the
-- app says plainly that no check has run. Connecting a source later means: adding its
-- key as a server secret, adding and verifying its adapter against known interacting
-- pairs, then setting app_config 'interaction_source'. From then on requests are
-- 'pending' until the checker records 'checked' with findings, or 'error'.
-- Clients can read results for people they're allowed to see; only the server writes.
-- Additive and re-runnable.

create table if not exists public.interaction_checks (
  patient_id uuid primary key references public.profiles(id) on delete cascade,
  status text not null check (status in ('not_connected', 'pending', 'checked', 'error')),
  source text,
  medicines jsonb not null default '[]'::jsonb,  -- the active medicine names the request covers
  findings jsonb not null default '[]'::jsonb,   -- from the source only, never generated
  requested_at timestamptz not null default now(),
  checked_at timestamptz,
  error text
);
alter table public.interaction_checks enable row level security;
revoke all on public.interaction_checks from anon, authenticated;
grant select on public.interaction_checks to authenticated;
grant select, insert, update, delete on public.interaction_checks to service_role;
drop policy if exists interaction_checks_select on public.interaction_checks;
create policy interaction_checks_select on public.interaction_checks for select to authenticated
  using (public.can_view_patient(patient_id));

create or replace function public.request_interaction_check(p_patient uuid) returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_source text := (select value from public.app_config where key = 'interaction_source');
begin
  insert into public.interaction_checks as c (patient_id, status, source, medicines, findings, requested_at, checked_at, error)
  values (p_patient, case when v_source is null then 'not_connected' else 'pending' end, v_source,
          (select coalesce(jsonb_agg(m.name order by m.name), '[]'::jsonb)
             from public.medications m where m.patient_id = p_patient and m.active),
          '[]'::jsonb, now(), null, null)
  on conflict (patient_id) do update
    set status = excluded.status, source = excluded.source, medicines = excluded.medicines,
        findings = '[]'::jsonb, requested_at = now(), checked_at = null, error = null;
end $$;
revoke all on function public.request_interaction_check(uuid) from public, anon, authenticated;

create or replace function public.on_medicines_changed_check() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if tg_op = 'INSERT' or new.name is distinct from old.name or new.active is distinct from old.active
     or new.strength is distinct from old.strength then
    perform public.request_interaction_check(new.patient_id);
  end if;
  return new;
end $$;
revoke all on function public.on_medicines_changed_check() from public, anon, authenticated;
drop trigger if exists medications_interaction_check on public.medications;
create trigger medications_interaction_check after insert or update on public.medications
  for each row execute function public.on_medicines_changed_check();

-- Everyone who already has medicines gets their first request now.
select public.request_interaction_check(p.id)
  from public.profiles p
 where exists (select 1 from public.medications m where m.patient_id = p.id)
   and not exists (select 1 from public.interaction_checks c where c.patient_id = p.id);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.interaction_checks; exception when duplicate_object then null; end;
  end if;
end $$;
