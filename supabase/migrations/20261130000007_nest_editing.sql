-- Owner decision, Nov 30: everyone approved into a person's circle ("the nest")
-- can add and change that person's medicines. Safeguards that come with it:
--   * every change is kept as a dated version with who made it (medication_versions),
--     and the app lists each change as before -> after;
--   * the person is alerted whenever someone else changes their medicines
--     (alert text never names a medicine);
--   * pending or removed members can't change anything;
--   * confirming doses on the person's behalf stays a separate, per-person permission.
-- Additive and re-runnable.

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('dose_due', 'missed_dose', 'late_confirm', 'nudge', 'circle', 'test', 'med_change'));

drop policy if exists medications_insert on public.medications;
create policy medications_insert on public.medications for insert to authenticated
  with check (public.can_view_patient(patient_id));
drop policy if exists medications_update on public.medications;
create policy medications_update on public.medications for update to authenticated
  using (public.can_view_patient(patient_id)) with check (public.can_view_patient(patient_id));

create or replace function public.record_medication_version() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_actor_name text := (select display_name from public.profiles where id = auth.uid());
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
       auth.uid(), v_actor_name,
       case when tg_op = 'INSERT' then 'created'
            when new.active is distinct from old.active then case when new.active then 'restored' else 'removed' end
            else 'edited' end);
    -- Tell the person when someone else changed their medicines (at most once a minute per person changing).
    if auth.uid() is not null and auth.uid() <> new.patient_id then
      perform public.notify(new.patient_id, new.patient_id, 'med_change',
        coalesce(v_actor_name, 'Someone in your circle') || ' changed your medicines',
        'Open Medicines in MedNest to see exactly what changed.',
        'med_change:' || auth.uid() || ':' || to_char(now(), 'YYYYMMDDHH24MI'), auth.uid());
    end if;
  end if;
  return new;
end $$;
revoke all on function public.record_medication_version() from public, anon, authenticated;


-- ---------------------------------------------------------------------------
-- Traceability: every confirmation, undo, refill and circle change keeps who
-- did it (by name, so it survives them leaving), and everyone in the nest can
-- read the trail, not only the person.
-- ---------------------------------------------------------------------------
alter table public.audit_log add column if not exists actor_name text;

create or replace function public.audit() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  v_patient uuid := (v_row ->> 'patient_id')::uuid;
  v_detail jsonb;
begin
  if not exists (select 1 from public.profiles where id = v_patient) then
    return coalesce(new, old);  -- person being deleted; nothing to log against
  end if;
  v_detail := case tg_table_name
    when 'medications' then jsonb_build_object('medication_id', v_row ->> 'id', 'name', v_row ->> 'name', 'active', v_row -> 'active')
    when 'dose_events' then jsonb_build_object(
      'medication_id', v_row ->> 'medication_id', 'date', v_row ->> 'scheduled_date', 'time', v_row ->> 'scheduled_time',
      'status', v_row ->> 'status', 'recorded_by_name', v_row ->> 'recorded_by_name',
      'medication_name', (select name from public.medications where id = (v_row ->> 'medication_id')::uuid))
    when 'care_links' then jsonb_build_object(
      'caregiver_id', v_row ->> 'caregiver_id',
      'caregiver_name', (select display_name from public.profiles where id = (v_row ->> 'caregiver_id')::uuid),
      'status', v_row ->> 'status', 'receives_alerts', v_row -> 'receives_alerts', 'can_manage_meds', v_row -> 'can_manage_meds',
      'was', case when v_old is null then null else jsonb_build_object(
        'status', v_old ->> 'status', 'receives_alerts', v_old -> 'receives_alerts', 'can_manage_meds', v_old -> 'can_manage_meds') end)
    else '{}'::jsonb end;
  insert into public.audit_log (actor_id, actor_name, patient_id, action, detail)
  values (auth.uid(), (select display_name from public.profiles where id = auth.uid()), v_patient,
          tg_table_name || '.' || lower(tg_op), v_detail);
  return coalesce(new, old);
end $$;
revoke all on function public.audit() from public, anon, authenticated;

-- Refills: same trail, with the medicine's name.
create or replace function public.record_refill(p_medication uuid, p_quantity numeric) returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_patient uuid; v_name text;
begin
  if p_quantity is null or p_quantity < 0 or p_quantity >= 100000 then
    raise exception 'Enter the amount on hand as a number.' using errcode = '22023';
  end if;
  select patient_id, name into v_patient, v_name from public.medications where id = p_medication and active;
  if v_patient is null or not public.can_view_patient(v_patient) then
    raise exception 'Only the person and their family circle can update this medicine.' using errcode = '42501';
  end if;
  update public.medications set quantity_on_hand = p_quantity, quantity_set_at = now() where id = p_medication;
  insert into public.audit_log (actor_id, actor_name, patient_id, action, detail)
  values (auth.uid(), (select display_name from public.profiles where id = auth.uid()), v_patient, 'medications.refill',
          jsonb_build_object('medication_id', p_medication, 'medication_name', v_name, 'quantity', p_quantity));
end $$;
revoke all on function public.record_refill(uuid, numeric) from public, anon;
grant execute on function public.record_refill(uuid, numeric) to authenticated;

drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log for select to authenticated
  using (public.can_view_patient(patient_id));
