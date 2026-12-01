-- Study mode for the remote testing round (Fri Dec 4 to Mon Dec 7).
--
-- * Testers arrive through a study link. Their phone keeps an anonymous study
--   ID that pairs their before and after survey answers and scan timings. The
--   ID is never stored on their account, so answers stay unlinked from names.
-- * study_participants marks an account as "in the study" (private to that
--   person) so the server can send one gentle alert asking for the after-survey,
--   and stop once they say it's done.
-- * app_feedback holds "Send feedback" notes: anonymous, insert-only, read by
--   the owner with the results workflow.
-- Additive and re-runnable.

-- ---------------------------------------------------------------------------
-- Anonymous study ID and grouping ("bucket") questions on the surveys
-- ---------------------------------------------------------------------------
alter table public.pilot_feedback
  add column if not exists study_id text,
  add column if not exists age_band text,
  add column if not exists tech_comfort smallint,
  add column if not exists family_distance text;

alter table public.pilot_feedback drop constraint if exists pilot_feedback_study;
alter table public.pilot_feedback add constraint pilot_feedback_study check (
  coalesce(study_id, 'x') ~ '^[A-Za-z0-9-]{1,24}$'
  and coalesce(age_band, '18_34') in ('18_34', '35_49', '50_64', '65_74', '75_plus')
  and coalesce(tech_comfort, 1) between 1 and 5
  and coalesce(family_distance, 'na') in ('same_home', 'nearby', 'far', 'na'));

grant insert (study_id, age_band, tech_comfort, family_distance) on public.pilot_feedback to anon, authenticated;

-- A study tester's before-survey may be only the grouping questions, so with a
-- study code those count as answers. Without one, role or device alone still isn't.
drop policy if exists pilot_feedback_insert on public.pilot_feedback;
create policy pilot_feedback_insert on public.pilot_feedback for insert to anon, authenticated
  with check (
    coalesce(ease, clarity, confidence, peace_of_mind, likely_to_use, organize_difficulty, coordinate_difficulty, invite_more, tech_comfort) is not null
    or nullif(trim(comment), '') is not null
    or coalesce(age_band, family_distance, missed_frequency, independent, scan_vs_typing, pay_199, pay_399, pay_599, discount_choice) is not null
    or coalesce(array_length(current_methods, 1), 0) > 0
    or (study_id is not null and coalesce(role, device) is not null)
  );

alter table public.entry_metrics add column if not exists study_id text;
alter table public.entry_metrics drop constraint if exists entry_metrics_study;
alter table public.entry_metrics add constraint entry_metrics_study check (coalesce(study_id, 'x') ~ '^[A-Za-z0-9-]{1,24}$');
grant insert (study_id) on public.entry_metrics to authenticated;

-- ---------------------------------------------------------------------------
-- Who is in the study (each person sees only their own row)
-- ---------------------------------------------------------------------------
create table if not exists public.study_participants (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  after_survey_at timestamptz,
  nudged_at timestamptz
);

alter table public.study_participants enable row level security;
revoke all on public.study_participants from anon, authenticated;
grant select on public.study_participants to authenticated;
grant select, insert, update, delete on public.study_participants to service_role;
drop policy if exists study_participants_select on public.study_participants;
create policy study_participants_select on public.study_participants for select to authenticated
  using (user_id = auth.uid());

create or replace function public.join_study() returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  insert into public.study_participants (user_id) values (auth.uid()) on conflict (user_id) do nothing;
end $$;

create or replace function public.study_after_survey_done() returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  update public.study_participants set after_survey_at = coalesce(after_survey_at, now()) where user_id = auth.uid();
end $$;

-- ---------------------------------------------------------------------------
-- One gentle alert asking for the after-survey
-- ---------------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('dose_due', 'missed_dose', 'late_confirm', 'nudge', 'circle', 'test', 'med_change', 'study'));

-- Local wall time in each tester's own time zone. Change it with:
--   update public.app_config set value = '2026-12-07 10:00' where key = 'study_after_survey_at';
insert into public.app_config (key, value) values ('study_after_survey_at', '2026-12-07 10:00')
  on conflict (key) do nothing;

-- Sends the alert once, at the configured local time, to testers who joined at
-- least 20 hours earlier and haven't said the after-survey is done. Stops two
-- days after the configured time so a late joiner isn't pinged long afterwards.
create or replace function public.study_nudges(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_at timestamp;
  v_made integer := 0;
  r record;
begin
  begin
    v_at := (select value from public.app_config where key = 'study_after_survey_at')::timestamp;
  exception when others then
    return 0;
  end;
  if v_at is null then return 0; end if;
  for r in
    select sp.user_id
      from public.study_participants sp
      join public.profiles p on p.id = sp.user_id
     where sp.after_survey_at is null and sp.nudged_at is null
       and p_now >= greatest(v_at at time zone p.timezone, sp.joined_at + interval '20 hours')
       and p_now < (v_at at time zone p.timezone) + interval '2 days'
     for update of sp skip locked
  loop
    insert into public.notifications (recipient_id, kind, title, body)
    values (r.user_id, 'study', 'Thanks for testing MedNest',
            'One last step: a 3-minute survey about how it went. Tap to open it.');
    update public.study_participants set nudged_at = p_now where user_id = r.user_id;
    v_made := v_made + 1;
  end loop;
  return v_made;
end $$;

-- The every-minute job: doses and alerts as before, plus the study alert.
create or replace function public.tick() returns integer
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_made integer;
  v_url text;
  v_secret text;
begin
  v_made := public.process_schedule();
  begin
    v_made := v_made + public.study_nudges();
  exception when others then
    raise warning 'MedNest study alert skipped: %', sqlerrm;
  end;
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
-- "Send feedback" notes (anonymous, insert-only)
-- ---------------------------------------------------------------------------
create table if not exists public.app_feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  study_id text check (coalesce(study_id, 'x') ~ '^[A-Za-z0-9-]{1,24}$'),
  screen text check (char_length(screen) <= 80),
  device text check (device in ('iphone', 'android', 'computer', 'other')),
  kind text check (kind in ('confusing', 'broken', 'idea', 'other')),
  message text not null check (char_length(trim(message)) between 1 and 2000)
);

alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from anon, authenticated;
grant insert (study_id, screen, device, kind, message) on public.app_feedback to anon, authenticated;
grant select, insert, update, delete on public.app_feedback to service_role;
drop policy if exists app_feedback_insert on public.app_feedback;
create policy app_feedback_insert on public.app_feedback for insert to anon, authenticated with check (true);

create or replace function public.app_feedback_limit() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if (select count(*) from public.app_feedback where created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Too many at once. Please try again in a minute.' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists app_feedback_limit on public.app_feedback;
create trigger app_feedback_limit before insert on public.app_feedback for each row execute function public.app_feedback_limit();

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
revoke all on function public.join_study() from public, anon;
revoke all on function public.study_after_survey_done() from public, anon;
revoke all on function public.study_nudges(timestamptz) from public, anon, authenticated;
revoke all on function public.tick() from public, anon, authenticated;
revoke all on function public.app_feedback_limit() from public, anon, authenticated;
grant execute on function public.join_study() to authenticated;
grant execute on function public.study_after_survey_done() to authenticated;
