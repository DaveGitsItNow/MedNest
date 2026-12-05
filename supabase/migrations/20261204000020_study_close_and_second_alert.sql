-- The testing round now closes Monday, Dec 7 at 3 PM Pacific. The after-survey alert goes
-- twice: at 10:00 AM Sunday Dec 6 and again at 10:00 AM Monday Dec 7, each in the tester's own
-- time zone, and nobody is alerted after the close. Re-runnable.

alter table public.study_participants add column if not exists nudged2_at timestamptz;

-- Local wall times (each tester's own time zone) and the closing instant (with its own time zone).
insert into public.app_config (key, value) values ('study_after_survey_at', '2026-12-06 10:00')
  on conflict (key) do update set value = excluded.value;
insert into public.app_config (key, value) values ('study_after_survey_at_2', '2026-12-07 10:00')
  on conflict (key) do update set value = excluded.value;
insert into public.app_config (key, value) values ('study_closes_at', '2026-12-07 15:00 America/Los_Angeles')
  on conflict (key) do update set value = excluded.value;

-- Sends the survey alert at each configured local time (first, then second) to testers who joined at
-- least 20 hours earlier and haven't said the after-survey is done. A tester who was just sent the
-- first alert is not sent the second within 12 hours. Nothing is sent after the closing instant, and
-- an alert stops two days after its time. A mistyped first setting sends nothing rather than failing
-- the every-minute job; a missing or mistyped second setting or close simply skips that part.
create or replace function public.study_nudges(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_at timestamp;
  v_close timestamptz;
  v_made integer := 0;
  n integer;
  r record;
begin
  begin
    v_at := (select value from public.app_config where key = 'study_after_survey_at')::timestamp;
  exception when others then
    return 0;
  end;
  if v_at is null then return 0; end if;
  begin
    v_close := (select value from public.app_config where key = 'study_closes_at')::timestamptz;
  exception when others then
    v_close := null;
  end;
  if v_close is not null and p_now >= v_close then return 0; end if;

  for n in 1..2 loop
    if n = 2 then
      begin
        v_at := (select value from public.app_config where key = 'study_after_survey_at_2')::timestamp;
      exception when others then
        v_at := null;
      end;
      exit when v_at is null;
    end if;
    for r in
      select sp.user_id
        from public.study_participants sp
        join public.profiles p on p.id = sp.user_id
       where sp.after_survey_at is null
         and (case n when 1 then sp.nudged_at else sp.nudged2_at end) is null
         and (n = 1 or sp.nudged_at is null or sp.nudged_at <= p_now - interval '12 hours')
         and p_now >= greatest(v_at at time zone p.timezone, sp.joined_at + interval '20 hours')
         and p_now < (v_at at time zone p.timezone) + interval '2 days'
       for update of sp skip locked
    loop
      insert into public.notifications (recipient_id, kind, title, body)
      values (r.user_id, 'study', 'Thanks for testing MedNest',
              'One last step: a 3-minute survey about how it went. Tap to open it.');
      if n = 1 then
        update public.study_participants set nudged_at = p_now where user_id = r.user_id;
      else
        update public.study_participants set nudged2_at = p_now where user_id = r.user_id;
      end if;
      v_made := v_made + 1;
    end loop;
  end loop;
  return v_made;
end $$;

revoke all on function public.study_nudges(timestamptz) from public, anon, authenticated;
