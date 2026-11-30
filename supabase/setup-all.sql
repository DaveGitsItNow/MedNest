-- MedNest database setup. Paste all of this into Supabase → SQL Editor → New query, then click Run.
-- Safe to run again; it only adds or updates MedNest's own tables and functions.

-- MedNest core schema: accounts, care circles, medications, doses, notifications.
-- Every table has row-level security. Anything that crosses between people
-- (invites, approvals, nudges, alerts) goes through SECURITY DEFINER functions
-- that check the caller first.

-- ---------------------------------------------------------------------------
-- Profiles: one per signed-up person
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  role text not null check (role in ('patient', 'caregiver')),
  timezone text not null default 'America/Los_Angeles',
  grace_minutes integer not null default 60 check (grace_minutes between 15 and 240),
  reminders_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function public.valid_timezone(tz text) returns boolean
language sql stable set search_path = pg_catalog as $$
  select exists (select 1 from pg_timezone_names where name = tz)
$$;

create or replace function public.profiles_guard() returns trigger
language plpgsql set search_path = public, pg_catalog as $$
begin
  if not public.valid_timezone(new.timezone) then
    raise exception 'Unknown time zone: %', new.timezone using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.created_at := old.created_at;
  end if;
  new.display_name := btrim(new.display_name);
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before insert or update on public.profiles
  for each row execute function public.profiles_guard();

-- Create the profile from sign-up metadata.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_role text := coalesce(new.raw_user_meta_data ->> 'role', 'patient');
  v_name text := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
                          split_part(coalesce(new.email, 'MedNest user'), '@', 1));
  v_tz   text := coalesce(new.raw_user_meta_data ->> 'timezone', 'America/Los_Angeles');
begin
  if v_role not in ('patient', 'caregiver') then v_role := 'patient'; end if;
  if not public.valid_timezone(v_tz) then v_tz := 'America/Los_Angeles'; end if;
  insert into public.profiles (id, display_name, role, timezone)
  values (new.id, left(v_name, 80), v_role, v_tz)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Care links: who can see / be alerted about whom. The patient approves.
-- ---------------------------------------------------------------------------
create table if not exists public.care_links (
  patient_id uuid not null references public.profiles(id) on delete cascade,
  caregiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active')),
  can_view boolean not null default true,
  receives_alerts boolean not null default true,
  can_manage_meds boolean not null default false,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  primary key (patient_id, caregiver_id),
  check (patient_id <> caregiver_id)
);
create index if not exists care_links_caregiver_idx on public.care_links (caregiver_id);

create table if not exists public.invites (
  code text primary key,
  patient_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references public.profiles(id) on delete set null,
  used_at timestamptz
);
create index if not exists invites_patient_idx on public.invites (patient_id);

-- ---------------------------------------------------------------------------
-- Medications and dose records
-- ---------------------------------------------------------------------------
create table if not exists public.medications (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  strength text check (char_length(strength) <= 120),
  instructions text check (char_length(instructions) <= 300),
  dose_times time[] not null check (cardinality(dose_times) between 1 and 6),
  quantity_on_hand numeric check (quantity_on_hand >= 0 and quantity_on_hand < 100000),
  units_per_dose numeric not null default 1 check (units_per_dose > 0 and units_per_dose <= 50),
  quantity_set_at timestamptz,
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists medications_patient_idx on public.medications (patient_id) where active;

create or replace function public.medications_guard() returns trigger
language plpgsql set search_path = public, pg_catalog as $$
begin
  new.name := btrim(new.name);
  -- one entry per time, sorted, so schedules compare cleanly
  new.dose_times := (select array_agg(distinct t order by t) from unnest(new.dose_times) t);
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.patient_id := old.patient_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if new.quantity_on_hand is distinct from old.quantity_on_hand then
      new.quantity_set_at := now();
    end if;
  else
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
    if new.quantity_on_hand is not null then new.quantity_set_at := now(); end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists medications_guard on public.medications;
create trigger medications_guard before insert or update on public.medications
  for each row execute function public.medications_guard();

create table if not exists public.dose_events (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles(id) on delete cascade,
  medication_id uuid not null references public.medications(id) on delete cascade,
  scheduled_date date not null,
  scheduled_time time not null,
  status text not null default 'taken' check (status in ('taken', 'skipped')),
  recorded_at timestamptz not null default now(),
  recorded_by uuid references public.profiles(id) on delete set null,
  unique (medication_id, scheduled_date, scheduled_time)
);
create index if not exists dose_events_patient_date_idx on public.dose_events (patient_id, scheduled_date);

create or replace function public.dose_events_guard() returns trigger
language plpgsql set search_path = public, pg_catalog as $$
declare v_med public.medications;
begin
  select * into v_med from public.medications where id = new.medication_id;
  if v_med.id is null or v_med.patient_id <> new.patient_id then
    raise exception 'Medication does not belong to this person' using errcode = '42501';
  end if;
  if not (new.scheduled_time = any (v_med.dose_times)) then
    raise exception 'That time is not on this medication''s schedule' using errcode = '22023';
  end if;
  if new.scheduled_date > ((now() at time zone (select timezone from public.profiles where id = new.patient_id))::date) then
    raise exception 'Cannot confirm a future day' using errcode = '22023';
  end if;
  new.recorded_by := coalesce(auth.uid(), new.recorded_by);
  new.recorded_at := now();
  return new;
end $$;

drop trigger if exists dose_events_guard on public.dose_events;
create trigger dose_events_guard before insert on public.dose_events
  for each row execute function public.dose_events_guard();

-- ---------------------------------------------------------------------------
-- Notifications (in-app inbox; also the queue for push delivery)
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  patient_id uuid references public.profiles(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('dose_due', 'missed_dose', 'late_confirm', 'nudge', 'circle')),
  title text not null,
  body text not null,
  dedupe_key text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  push_sent_at timestamptz,
  push_error text,
  unique (recipient_id, dedupe_key)
);
create index if not exists notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
create index if not exists notifications_push_queue_idx on public.notifications (created_at) where push_sent_at is null;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  patient_id uuid references public.profiles(id) on delete cascade,
  action text not null,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists audit_log_patient_idx on public.audit_log (patient_id, at desc);

create or replace function public.audit() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_patient uuid := (v_row ->> 'patient_id')::uuid;
begin
  if not exists (select 1 from public.profiles where id = v_patient) then
    return coalesce(new, old);  -- patient being deleted; nothing to log against
  end if;
  insert into public.audit_log (actor_id, patient_id, action, detail)
  values (auth.uid(), v_patient, tg_table_name || '.' || lower(tg_op),
          case tg_table_name
            when 'medications' then jsonb_build_object('medication_id', v_row ->> 'id', 'name', v_row ->> 'name', 'active', v_row -> 'active')
            when 'dose_events' then jsonb_build_object('medication_id', v_row ->> 'medication_id', 'date', v_row ->> 'scheduled_date', 'time', v_row ->> 'scheduled_time', 'status', v_row ->> 'status')
            when 'care_links' then jsonb_build_object('caregiver_id', v_row ->> 'caregiver_id', 'status', v_row ->> 'status',
                                                      'receives_alerts', v_row -> 'receives_alerts', 'can_manage_meds', v_row -> 'can_manage_meds')
            else '{}'::jsonb end);
  return coalesce(new, old);
end $$;

drop trigger if exists audit_medications on public.medications;
create trigger audit_medications after insert or update on public.medications
  for each row execute function public.audit();
drop trigger if exists audit_dose_events on public.dose_events;
create trigger audit_dose_events after insert or delete on public.dose_events
  for each row execute function public.audit();
drop trigger if exists audit_care_links on public.care_links;
create trigger audit_care_links after insert or update or delete on public.care_links
  for each row execute function public.audit();

-- ---------------------------------------------------------------------------
-- Permission helpers (SECURITY DEFINER so policies can read care_links)
-- ---------------------------------------------------------------------------
create or replace function public.can_view_patient(p_patient uuid) returns boolean
language sql stable security definer set search_path = public, pg_catalog as $$
  select auth.uid() is not null and (
    auth.uid() = p_patient or exists (
      select 1 from public.care_links l
      where l.patient_id = p_patient and l.caregiver_id = auth.uid()
        and l.status = 'active' and l.can_view))
$$;

create or replace function public.can_manage_patient(p_patient uuid) returns boolean
language sql stable security definer set search_path = public, pg_catalog as $$
  select auth.uid() is not null and (
    auth.uid() = p_patient or exists (
      select 1 from public.care_links l
      where l.patient_id = p_patient and l.caregiver_id = auth.uid()
        and l.status = 'active' and l.can_view and l.can_manage_meds))
$$;

create or replace function public.is_linked(p_other uuid) returns boolean
language sql stable security definer set search_path = public, pg_catalog as $$
  select exists (
    select 1 from public.care_links l
    where (l.patient_id = auth.uid() and l.caregiver_id = p_other)
       or (l.caregiver_id = auth.uid() and l.patient_id = p_other))
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.care_links enable row level security;
alter table public.invites enable row level security;
alter table public.medications enable row level security;
alter table public.dose_events enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.audit_log enable row level security;

-- Nothing is readable without signing in.
revoke all on public.profiles, public.care_links, public.invites, public.medications,
  public.dose_events, public.notifications, public.push_subscriptions, public.audit_log from anon;
revoke all on public.profiles, public.care_links, public.invites, public.medications,
  public.dose_events, public.notifications, public.push_subscriptions, public.audit_log from authenticated;

grant select on public.profiles to authenticated;
grant update (display_name, role, timezone, grace_minutes, reminders_enabled) on public.profiles to authenticated;
grant select, delete on public.care_links to authenticated;
grant select, delete on public.invites to authenticated;
grant select, insert (patient_id, name, strength, instructions, dose_times, quantity_on_hand, units_per_dose),
  update (name, strength, instructions, dose_times, quantity_on_hand, units_per_dose, active)
  on public.medications to authenticated;
grant select, insert (patient_id, medication_id, scheduled_date, scheduled_time, status), delete
  on public.dose_events to authenticated;
grant select, update (read_at) on public.notifications to authenticated;
grant select, insert (user_id, endpoint, p256dh, auth, user_agent), delete on public.push_subscriptions to authenticated;
grant select on public.audit_log to authenticated;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_linked(id));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists care_links_select on public.care_links;
create policy care_links_select on public.care_links for select to authenticated
  using (patient_id = auth.uid() or caregiver_id = auth.uid());
drop policy if exists care_links_delete on public.care_links;
create policy care_links_delete on public.care_links for delete to authenticated
  using (patient_id = auth.uid() or caregiver_id = auth.uid());

drop policy if exists invites_select on public.invites;
create policy invites_select on public.invites for select to authenticated
  using (patient_id = auth.uid());
drop policy if exists invites_delete on public.invites;
create policy invites_delete on public.invites for delete to authenticated
  using (patient_id = auth.uid());

drop policy if exists medications_select on public.medications;
create policy medications_select on public.medications for select to authenticated
  using (public.can_view_patient(patient_id));
drop policy if exists medications_insert on public.medications;
create policy medications_insert on public.medications for insert to authenticated
  with check (public.can_manage_patient(patient_id));
drop policy if exists medications_update on public.medications;
create policy medications_update on public.medications for update to authenticated
  using (public.can_manage_patient(patient_id)) with check (public.can_manage_patient(patient_id));

drop policy if exists dose_events_select on public.dose_events;
create policy dose_events_select on public.dose_events for select to authenticated
  using (public.can_view_patient(patient_id));
drop policy if exists dose_events_insert on public.dose_events;
create policy dose_events_insert on public.dose_events for insert to authenticated
  with check (public.can_manage_patient(patient_id));
drop policy if exists dose_events_delete on public.dose_events;
create policy dose_events_delete on public.dose_events for delete to authenticated
  using (public.can_manage_patient(patient_id) and recorded_at > now() - interval '24 hours');

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = auth.uid());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

drop policy if exists push_subscriptions_select on public.push_subscriptions;
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid());
drop policy if exists push_subscriptions_insert on public.push_subscriptions;
create policy push_subscriptions_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists push_subscriptions_delete on public.push_subscriptions;
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log for select to authenticated
  using (patient_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Functions people call from the app
-- ---------------------------------------------------------------------------
create or replace function public.fmt_time(t time) returns text
language sql immutable as $$ select ltrim(to_char(t, 'HH12:MI AM'), '0') $$;

create or replace function public.notify(p_recipient uuid, p_patient uuid, p_kind text,
  p_title text, p_body text, p_dedupe text default null, p_sender uuid default null)
returns boolean language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  insert into public.notifications (recipient_id, patient_id, sender_id, kind, title, body, dedupe_key)
  values (p_recipient, p_patient, p_sender, p_kind, p_title, p_body, p_dedupe)
  on conflict (recipient_id, dedupe_key) do nothing;
  return found;
end $$;

create or replace function public.create_invite() returns text
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_code text;
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  i int;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if (select count(*) from public.invites
      where patient_id = auth.uid() and used_at is null and expires_at > now()) >= 10 then
    raise exception 'You have 10 open invites. Delete one before making another.' using errcode = '54000';
  end if;
  loop
    v_code := '';
    for i in 1..8 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.invites where code = v_code);
  end loop;
  insert into public.invites (code, patient_id) values (v_code, auth.uid());
  return v_code;
end $$;

create or replace function public.accept_invite(p_code text) returns uuid
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_inv public.invites;
  v_me public.profiles;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.id is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select * into v_inv from public.invites
    where code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
    for update;
  if v_inv.code is null then
    raise exception 'That invite code was not found. Check it and try again.' using errcode = 'P0002';
  end if;
  if v_inv.used_at is not null then
    raise exception 'That invite has already been used. Ask for a new one.' using errcode = '22023';
  end if;
  if v_inv.expires_at <= now() then
    raise exception 'That invite has expired. Ask for a new one.' using errcode = '22023';
  end if;
  if v_inv.patient_id = v_me.id then
    raise exception 'This is your own invite. Send it to a family member instead.' using errcode = '22023';
  end if;
  insert into public.care_links (patient_id, caregiver_id) values (v_inv.patient_id, v_me.id)
    on conflict (patient_id, caregiver_id) do nothing;
  update public.invites set used_by = v_me.id, used_at = now() where code = v_inv.code;
  perform public.notify(v_inv.patient_id, v_inv.patient_id, 'circle',
    v_me.display_name || ' asked to join your care circle',
    'Open Care circle to approve or decline.', 'join:' || v_me.id, v_me.id);
  return v_inv.patient_id;
end $$;

create or replace function public.approve_caregiver(p_caregiver uuid, p_receives_alerts boolean default true,
  p_can_manage_meds boolean default false) returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_me public.profiles;
begin
  select * into v_me from public.profiles where id = auth.uid();
  update public.care_links
     set status = 'active', approved_at = coalesce(approved_at, now()), can_view = true,
         receives_alerts = coalesce(p_receives_alerts, true), can_manage_meds = coalesce(p_can_manage_meds, false)
   where patient_id = auth.uid() and caregiver_id = p_caregiver;
  if not found then raise exception 'No request from that person' using errcode = 'P0002'; end if;
  perform public.notify(p_caregiver, auth.uid(), 'circle',
    v_me.display_name || ' approved you',
    'You can now see ' || v_me.display_name || '''s medicines and confirmations.', 'approved:' || auth.uid(), auth.uid());
end $$;

create or replace function public.set_caregiver_permissions(p_caregiver uuid, p_receives_alerts boolean,
  p_can_manage_meds boolean) returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  update public.care_links
     set receives_alerts = p_receives_alerts, can_manage_meds = p_can_manage_meds
   where patient_id = auth.uid() and caregiver_id = p_caregiver and status = 'active';
  if not found then raise exception 'That person is not an active member of your circle' using errcode = 'P0002'; end if;
end $$;

-- A caregiver may silence (or restore) their own alerts, but never widen access.
create or replace function public.set_my_alerts(p_patient uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  update public.care_links set receives_alerts = p_on
   where patient_id = p_patient and caregiver_id = auth.uid() and status = 'active';
  if not found then raise exception 'You are not an active member of that circle' using errcode = 'P0002'; end if;
end $$;

create or replace function public.send_nudge(p_patient uuid) returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_me public.profiles;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.id is null or v_me.id = p_patient or not public.can_view_patient(p_patient) then
    raise exception 'You are not in this care circle' using errcode = '42501';
  end if;
  if exists (select 1 from public.notifications
             where kind = 'nudge' and sender_id = v_me.id and recipient_id = p_patient
               and created_at > now() - interval '10 minutes') then
    raise exception 'You sent a reminder in the last 10 minutes. Give it a little time.' using errcode = '54000';
  end if;
  perform public.notify(p_patient, p_patient, 'nudge', v_me.display_name || ' is checking in',
    'A reminder to confirm your medicines in MedNest.', null, v_me.id);
end $$;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth, pg_catalog as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- When a late confirmation completes a slot that already raised a missed-dose
-- alert, tell the same people it was confirmed.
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
    from public.medications m
   where m.patient_id = new.patient_id and m.active
     and new.scheduled_time = any (m.dose_times)
     and m.created_at <= ((new.scheduled_date + new.scheduled_time) at time zone v_p.timezone)
     and not exists (select 1 from public.dose_events e
                      where e.medication_id = m.id and e.scheduled_date = new.scheduled_date
                        and e.scheduled_time = new.scheduled_time);
  if v_remaining = 0 then
    for r in select recipient_id from public.notifications where dedupe_key = v_key loop
      perform public.notify(r.recipient_id, new.patient_id, 'late_confirm',
        v_p.display_name || ' confirmed the ' || public.fmt_time(new.scheduled_time) || ' medicines',
        'Confirmed at ' || public.fmt_time((now() at time zone v_p.timezone)::time) || ' (' || v_p.display_name || '''s time).',
        'late:' || new.patient_id || ':' || new.scheduled_date || 'T' || new.scheduled_time);
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists after_dose_event on public.dose_events;
create trigger after_dose_event after insert on public.dose_events
  for each row execute function public.after_dose_event();

-- ---------------------------------------------------------------------------
-- The scheduler. Run every minute (see 20261129000002_schedule.sql).
-- 1. At each dose time, a reminder to the patient (if reminders are on).
-- 2. After the grace window with any medicine unconfirmed, an alert to every
--    active caregiver who receives alerts. Each fires once per dose time.
-- Notification text never names a medicine.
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
      select p.id, p.timezone, (p_now at time zone p.timezone)::date as today
        from public.profiles p
       where exists (select 1 from public.medications m where m.patient_id = p.id and m.active)
    ), med_slots as (
      select m.patient_id, d::date as local_date, t as dose_time, m.id as med_id, m.created_at,
             ((d::date + t) at time zone pt.timezone) as scheduled_at
        from public.medications m
        join pt on pt.id = m.patient_id
        cross join lateral generate_series(pt.today - 1, pt.today, interval '1 day') d
        cross join lateral unnest(m.dose_times) t
       where m.active
    ), slots as (
      select ms.patient_id, ms.local_date, ms.dose_time, ms.scheduled_at,
             count(*) filter (where ms.created_at <= ms.scheduled_at) as due_count,
             count(*) filter (where ms.created_at <= ms.scheduled_at and exists (
               select 1 from public.dose_events e
                where e.medication_id = ms.med_id and e.scheduled_date = ms.local_date
                  and e.scheduled_time = ms.dose_time)) as done_count
        from med_slots ms
       group by 1, 2, 3, 4
    )
    select s.*, p.display_name, p.grace_minutes, p.reminders_enabled
      from slots s join public.profiles p on p.id = s.patient_id
     where s.due_count > 0 and s.done_count < s.due_count
       and s.scheduled_at <= p_now and s.scheduled_at > p_now - interval '12 hours'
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
-- Who may run what
-- ---------------------------------------------------------------------------
revoke all on function public.process_schedule(timestamptz) from public, anon, authenticated;
revoke all on function public.notify(uuid, uuid, text, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.audit() from public, anon, authenticated;
revoke all on function public.after_dose_event() from public, anon, authenticated;

revoke all on function public.create_invite() from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
revoke all on function public.approve_caregiver(uuid, boolean, boolean) from public, anon;
revoke all on function public.set_caregiver_permissions(uuid, boolean, boolean) from public, anon;
revoke all on function public.set_my_alerts(uuid, boolean) from public, anon;
revoke all on function public.send_nudge(uuid) from public, anon;
revoke all on function public.delete_my_account() from public, anon;

grant execute on function public.create_invite() to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.approve_caregiver(uuid, boolean, boolean) to authenticated;
grant execute on function public.set_caregiver_permissions(uuid, boolean, boolean) to authenticated;
grant execute on function public.set_my_alerts(uuid, boolean) to authenticated;
grant execute on function public.send_nudge(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.can_view_patient(uuid) to authenticated;
grant execute on function public.can_manage_patient(uuid) to authenticated;
grant execute on function public.is_linked(uuid) to authenticated;
grant execute on function public.valid_timezone(text) to authenticated;
grant execute on function public.fmt_time(time) to authenticated;
-- The push sender (server-side, service role) reads the queue and device list.
grant select, insert, update, delete on all tables in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Live updates to signed-in apps (row-level security still applies)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.medications; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.dose_events; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.care_links; exception when duplicate_object then null; end;
  end if;
end $$;

-- Realtime needs whole old rows to deliver deletes (undo) through RLS filters.
alter table public.dose_events replica identity full;
alter table public.care_links replica identity full;

-- Every minute: create reminders and missed-dose alerts, then (if the push
-- sender is configured) hand new notifications to the send-push function.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function public.tick() returns integer
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_made integer;
  v_url text;
  v_secret text;
begin
  v_made := public.process_schedule();
  -- Push delivery is optional; failures here must never undo the alerts above.
  begin
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'mednest_push_url';
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'mednest_cron_secret';
    if v_url is not null and v_secret is not null and exists (
      select 1 from public.notifications where push_sent_at is null and created_at > now() - interval '30 minutes'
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

revoke all on function public.tick() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('mednest-process-schedule', 'mednest-tick');
  perform cron.schedule('mednest-tick', '* * * * *', 'select public.tick()');
end $$;

select 'MedNest database is ready' as result;
