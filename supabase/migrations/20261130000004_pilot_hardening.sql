-- Pilot hardening (MVP build brief, Nov 30): additive changes only.
--  P0-2  Schedule versions so edits and removals never rewrite history
--  P0-3  Revocation enforced in follow-up alerts, inboxes and push delivery
--  P0-4  Attribution kept with each confirmation, names for the whole circle
--  P0-5  Only the patient changes medicines; full before/after record
--  P1-6  Per-device push outcomes, bounded retries, test notification
--  P1-7  Explicit refill action that restarts the supply estimate

-- ---------------------------------------------------------------------------
-- P0-2  Medication schedule versions
-- ---------------------------------------------------------------------------
create table if not exists public.medication_versions (
  id bigint generated always as identity primary key,
  medication_id uuid not null references public.medications(id) on delete cascade,
  patient_id uuid not null references public.profiles(id) on delete cascade,
  effective_from timestamptz not null,
  name text not null,
  strength text,
  instructions text,
  dose_times time[] not null,
  units_per_dose numeric not null,
  active boolean not null,
  changed_by uuid,
  changed_by_name text,
  change text not null check (change in ('created', 'edited', 'removed', 'restored', 'recorded'))
);
create index if not exists medication_versions_patient_idx on public.medication_versions (patient_id, effective_from);
create index if not exists medication_versions_med_idx on public.medication_versions (medication_id, effective_from, id);

create or replace function public.record_medication_version() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if tg_op = 'INSERT'
     or new.name is distinct from old.name or new.strength is distinct from old.strength
     or new.instructions is distinct from old.instructions or new.dose_times is distinct from old.dose_times
     or new.units_per_dose is distinct from old.units_per_dose or new.active is distinct from old.active then
    insert into public.medication_versions
      (medication_id, patient_id, effective_from, name, strength, instructions, dose_times, units_per_dose, active,
       changed_by, changed_by_name, change)
    values
      (new.id, new.patient_id, case when tg_op = 'INSERT' then new.created_at else now() end,
       new.name, new.strength, new.instructions, new.dose_times, new.units_per_dose, new.active,
       auth.uid(), (select display_name from public.profiles where id = auth.uid()),
       case when tg_op = 'INSERT' then 'created'
            when new.active is distinct from old.active then case when new.active then 'restored' else 'removed' end
            else 'edited' end);
  end if;
  return new;
end $$;

drop trigger if exists medication_versions_trg on public.medications;
create trigger medication_versions_trg after insert or update on public.medications
  for each row execute function public.record_medication_version();

-- Medicines that existed before versioning get one version from their creation,
-- with their current details. Earlier edits cannot be reconstructed, so none are invented.
insert into public.medication_versions
  (medication_id, patient_id, effective_from, name, strength, instructions, dose_times, units_per_dose, active, changed_by, change)
select m.id, m.patient_id, m.created_at, m.name, m.strength, m.instructions, m.dose_times, m.units_per_dose, m.active, m.created_by, 'recorded'
  from public.medications m
 where not exists (select 1 from public.medication_versions v where v.medication_id = m.id);

-- Every dose slot one patient had between two dates, using the schedule that was
-- in force at each slot's moment (in the patient's time zone).
create or replace function public.medication_slots(p_patient uuid, p_from date, p_to date)
returns table (medication_id uuid, local_date date, dose_time time, scheduled_at timestamptz)
language sql stable security definer set search_path = public, pg_catalog as $$
  with p as (select timezone from public.profiles where id = p_patient),
  v as (
    select mv.medication_id, mv.dose_times, mv.active, mv.effective_from,
           lead(mv.effective_from) over (partition by mv.medication_id order by mv.effective_from, mv.id) as next_from
      from public.medication_versions mv
     where mv.patient_id = p_patient
  )
  select v.medication_id, d::date, t, ((d::date + t) at time zone p.timezone)
    from v
    cross join p
    cross join lateral generate_series(p_from, p_to, interval '1 day') d
    cross join lateral unnest(v.dose_times) t
   where v.active
     and ((d::date + t) at time zone p.timezone) >= v.effective_from
     and (v.next_from is null or ((d::date + t) at time zone p.timezone) < v.next_from)
$$;

-- Confirmations: the slot must have been on the schedule at that time; keep the
-- reporter's name with the record so attribution survives later changes.
alter table public.dose_events add column if not exists recorded_by_name text;

create or replace function public.dose_events_guard() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_tz text;
begin
  select timezone into v_tz from public.profiles where id = new.patient_id;
  if not exists (select 1 from public.medications where id = new.medication_id and patient_id = new.patient_id) then
    raise exception 'Medication does not belong to this person' using errcode = '42501';
  end if;
  if new.scheduled_date > (now() at time zone v_tz)::date then
    raise exception 'Cannot confirm a future day' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.medication_slots(new.patient_id, new.scheduled_date, new.scheduled_date) s
     where s.medication_id = new.medication_id and s.dose_time = new.scheduled_time
  ) then
    raise exception 'That dose time was not on this medicine''s schedule' using errcode = '22023';
  end if;
  new.recorded_by := coalesce(auth.uid(), new.recorded_by);
  new.recorded_by_name := coalesce((select display_name from public.profiles where id = new.recorded_by), new.recorded_by_name);
  new.recorded_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- P0-5  Only the patient adds, edits or removes medicines during the pilot.
-- Approved caregivers may still confirm doses on the patient's behalf.
-- ---------------------------------------------------------------------------
drop policy if exists medications_insert on public.medications;
create policy medications_insert on public.medications for insert to authenticated
  with check (patient_id = auth.uid());
drop policy if exists medications_update on public.medications;
create policy medications_update on public.medications for update to authenticated
  using (patient_id = auth.uid()) with check (patient_id = auth.uid());

alter table public.medication_versions enable row level security;
revoke all on public.medication_versions from anon, authenticated;
grant select on public.medication_versions to authenticated;
grant select, insert, update, delete on public.medication_versions to service_role;
drop policy if exists medication_versions_select on public.medication_versions;
create policy medication_versions_select on public.medication_versions for select to authenticated
  using (public.can_view_patient(patient_id));

-- ---------------------------------------------------------------------------
-- P0-4  Names of everyone currently in a circle, for attribution
-- ---------------------------------------------------------------------------
create or replace function public.circle_people(p_patient uuid)
returns table (id uuid, display_name text, relation text)
language sql stable security definer set search_path = public, pg_catalog as $$
  select p.id, p.display_name, 'patient' from public.profiles p
   where p.id = p_patient and public.can_view_patient(p_patient)
  union all
  select c.id, c.display_name, 'family'
    from public.care_links l join public.profiles c on c.id = l.caregiver_id
   where l.patient_id = p_patient and l.status = 'active' and public.can_view_patient(p_patient)
$$;

-- ---------------------------------------------------------------------------
-- Scheduler uses the versioned schedule
-- ---------------------------------------------------------------------------
create or replace function public.process_schedule(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_count int := 0;
  r record;
  c record;
begin
  for r in
    with pt as (
      select p.id, (p_now at time zone p.timezone)::date as today
        from public.profiles p
       where exists (select 1 from public.medication_versions v where v.patient_id = p.id)
    ), slots as (
      select pt.id as patient_id, s.*
        from pt cross join lateral public.medication_slots(pt.id, pt.today - 1, pt.today) s
    ), agg as (
      select sl.patient_id, sl.local_date, sl.dose_time, sl.scheduled_at,
             count(*) as due_count,
             count(*) filter (where exists (
               select 1 from public.dose_events e
                where e.medication_id = sl.medication_id and e.scheduled_date = sl.local_date
                  and e.scheduled_time = sl.dose_time)) as done_count
        from slots sl
       group by 1, 2, 3, 4
    )
    select a.*, p.display_name, p.grace_minutes, p.reminders_enabled
      from agg a join public.profiles p on p.id = a.patient_id
     where a.done_count < a.due_count
       and a.scheduled_at <= p_now and a.scheduled_at > p_now - interval '12 hours'
  loop
    if r.reminders_enabled and p_now < r.scheduled_at + interval '15 minutes' then
      if public.notify(r.patient_id, r.patient_id, 'dose_due',
           'Time for your ' || public.fmt_time(r.dose_time) || ' medicines',
           'Open MedNest and tap once when you have taken them.',
           'due:' || r.local_date || 'T' || r.dose_time) then
        v_count := v_count + 1;
      end if;
    end if;

    if p_now >= r.scheduled_at + make_interval(mins => r.grace_minutes) then
      for c in
        select l.caregiver_id from public.care_links l
         where l.patient_id = r.patient_id and l.status = 'active' and l.can_view and l.receives_alerts
      loop
        if public.notify(c.caregiver_id, r.patient_id, 'missed_dose',
             r.display_name || ' hasn''t confirmed the ' || public.fmt_time(r.dose_time) || ' medicines',
             'Due ' || public.fmt_time(r.dose_time) || ' (' || r.display_name || '''s time). '
               || (r.due_count - r.done_count) || ' of ' || r.due_count || ' still unconfirmed.',
             'missed:' || r.patient_id || ':' || r.local_date || 'T' || r.dose_time) then
          v_count := v_count + 1;
        end if;
      end loop;
    end if;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- P0-3  Late confirmations reach only people who still have access
-- ---------------------------------------------------------------------------
create or replace function public.after_dose_event() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_p public.profiles;
  v_key text;
  v_remaining int;
  r record;
begin
  select * into v_p from public.profiles where id = new.patient_id;
  v_key := 'missed:' || new.patient_id || ':' || new.scheduled_date || 'T' || new.scheduled_time;
  select count(*) into v_remaining
    from public.medication_slots(new.patient_id, new.scheduled_date, new.scheduled_date) s
   where s.dose_time = new.scheduled_time
     and not exists (select 1 from public.dose_events e
                      where e.medication_id = s.medication_id and e.scheduled_date = new.scheduled_date
                        and e.scheduled_time = new.scheduled_time);
  if v_remaining = 0 then
    for r in
      select n.recipient_id
        from public.notifications n
        join public.care_links l on l.patient_id = new.patient_id and l.caregiver_id = n.recipient_id
       where n.dedupe_key = v_key and l.status = 'active' and l.can_view and l.receives_alerts
    loop
      perform public.notify(r.recipient_id, new.patient_id, 'late_confirm',
        v_p.display_name || ' confirmed the ' || public.fmt_time(new.scheduled_time) || ' medicines',
        'Confirmed at ' || public.fmt_time((now() at time zone v_p.timezone)::time) || ' (' || v_p.display_name || '''s time).',
        'late:' || new.patient_id || ':' || new.scheduled_date || 'T' || new.scheduled_time);
    end loop;
  end if;
  return new;
end $$;

-- When someone leaves or is removed, their copies of that person's alerts go too.
create or replace function public.on_care_link_removed() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  delete from public.notifications where recipient_id = old.caregiver_id and patient_id = old.patient_id;
  return old;
end $$;
drop trigger if exists care_links_cleanup on public.care_links;
create trigger care_links_cleanup after delete on public.care_links
  for each row execute function public.on_care_link_removed();

-- ---------------------------------------------------------------------------
-- P1-7  Explicit refill: restarts the estimate even when the count is the same
-- ---------------------------------------------------------------------------
create or replace function public.record_refill(p_medication uuid, p_quantity numeric) returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if p_quantity is null or p_quantity < 0 or p_quantity >= 100000 then
    raise exception 'Enter the amount on hand as a number.' using errcode = '22023';
  end if;
  update public.medications set quantity_on_hand = p_quantity, quantity_set_at = now()
   where id = p_medication and patient_id = auth.uid() and active;
  if not found then
    raise exception 'Only the person who takes this medicine can update its count.' using errcode = '42501';
  end if;
  insert into public.audit_log (actor_id, patient_id, action, detail)
  values (auth.uid(), auth.uid(), 'medications.refill', jsonb_build_object('medication_id', p_medication, 'quantity', p_quantity));
end $$;

-- ---------------------------------------------------------------------------
-- P1-6  Push delivery tracking, retries and a test notification
-- ---------------------------------------------------------------------------
alter table public.notifications add column if not exists push_attempts integer not null default 0;
alter table public.notifications add column if not exists push_next_attempt_at timestamptz;
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('dose_due', 'missed_dose', 'late_confirm', 'nudge', 'circle', 'test', 'med_change'));  -- med_change: see 20261130000007

create table if not exists public.push_deliveries (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  status text not null check (status in ('delivered', 'retry', 'failed')),
  http_status integer,
  attempts integer not null default 1,
  last_error text,
  updated_at timestamptz not null default now(),
  primary key (notification_id, subscription_id)
);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from anon, authenticated;
grant select on public.push_deliveries to authenticated;
grant select, insert, update, delete on public.push_deliveries to service_role;
drop policy if exists push_deliveries_select on public.push_deliveries;
create policy push_deliveries_select on public.push_deliveries for select to authenticated
  using (exists (select 1 from public.push_subscriptions s where s.id = subscription_id and s.user_id = auth.uid()));

-- What the push sender should work on now. Anything whose recipient no longer
-- has access is closed without sending.
create or replace function public.push_batch(p_limit integer default 100)
returns table (id uuid, recipient_id uuid, kind text, title text, body text, push_attempts integer)
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  update public.notifications n
     set push_sent_at = now(), push_error = 'access revoked'
   where n.push_sent_at is null
     and n.patient_id is not null and n.patient_id <> n.recipient_id
     and not exists (
       select 1 from public.care_links l
        where l.patient_id = n.patient_id and l.caregiver_id = n.recipient_id
          and l.status = 'active' and l.can_view
          and (n.kind not in ('missed_dose', 'late_confirm') or l.receives_alerts));
  -- A reminder that couldn't go out within two hours is no longer useful on a lock screen.
  update public.notifications n
     set push_sent_at = now(), push_error = 'expired', push_next_attempt_at = null
   where n.push_sent_at is null and n.created_at <= now() - interval '2 hours';
  return query
    select n.id, n.recipient_id, n.kind, n.title, n.body, n.push_attempts
      from public.notifications n
     where n.push_sent_at is null
       and n.created_at > now() - interval '2 hours'
       and coalesce(n.push_next_attempt_at, n.created_at) <= now()
     order by n.created_at
     limit p_limit;
end $$;

create or replace function public.send_test_notification() returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not exists (select 1 from public.push_subscriptions where user_id = auth.uid()) then
    raise exception 'Turn on notifications on this device first.' using errcode = '22023';
  end if;
  if exists (select 1 from public.notifications where recipient_id = auth.uid() and kind = 'test'
               and created_at > now() - interval '1 minute') then
    raise exception 'A test is already on its way. Give it a minute.' using errcode = '54000';
  end if;
  insert into public.notifications (recipient_id, kind, title, body)
  values (auth.uid(), 'test', 'MedNest test notification', 'If you can see this, notifications work on this device.');
end $$;

-- The every-minute job hands over retries as well as new notifications.
create or replace function public.tick() returns integer
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_made integer;
  v_url text;
  v_secret text;
begin
  v_made := public.process_schedule();
  begin
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'mednest_push_url';
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'mednest_cron_secret';
    if v_url is not null and v_secret is not null and exists (
      select 1 from public.notifications
       where push_sent_at is null and created_at > now() - interval '2 hours'
         and coalesce(push_next_attempt_at, created_at) <= now()
    ) then
      perform net.http_post(
        url := v_url,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
        body := '{}'::jsonb,
        timeout_milliseconds := 20000
      );
    end if;
  exception when others then
    raise warning 'MedNest push hand-off skipped: %', sqlerrm;
  end;
  return v_made;
end $$;

-- ---------------------------------------------------------------------------
-- Permissions for the new functions
-- ---------------------------------------------------------------------------
revoke all on function public.medication_slots(uuid, date, date) from public, anon, authenticated;
revoke all on function public.record_medication_version() from public, anon, authenticated;
revoke all on function public.on_care_link_removed() from public, anon, authenticated;
revoke all on function public.push_batch(integer) from public, anon, authenticated;
revoke all on function public.tick() from public, anon, authenticated;
revoke all on function public.process_schedule(timestamptz) from public, anon, authenticated;
revoke all on function public.after_dose_event() from public, anon, authenticated;
revoke all on function public.dose_events_guard() from public, anon, authenticated;
revoke all on function public.circle_people(uuid) from public, anon;
revoke all on function public.record_refill(uuid, numeric) from public, anon;
revoke all on function public.send_test_notification() from public, anon;
grant execute on function public.circle_people(uuid) to authenticated;
grant execute on function public.record_refill(uuid, numeric) to authenticated;
grant execute on function public.send_test_notification() to authenticated;
grant execute on function public.push_batch(integer) to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.medication_versions; exception when duplicate_object then null; end;
  end if;
end $$;
