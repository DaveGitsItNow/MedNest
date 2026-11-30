-- Optional pilot survey (2 minutes). Anonymous: no account link, no names,
-- no health or medication information. Anyone can submit; nobody can read
-- answers through the app. The owner reads totals with the survey-results
-- workflow (service role). Additive and re-runnable.

create table if not exists public.pilot_feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  role text check (role in ('patient', 'caregiver', 'both')),
  device text check (device in ('iphone', 'android', 'computer', 'other')),
  ease smallint check (ease between 1 and 5),
  clarity smallint check (clarity between 1 and 5),
  confidence smallint check (confidence between 1 and 5),
  peace_of_mind smallint check (peace_of_mind between 1 and 5),
  likely_to_use smallint check (likely_to_use between 1 and 5),
  comment text check (char_length(comment) <= 280)
);

alter table public.pilot_feedback enable row level security;
revoke all on public.pilot_feedback from anon, authenticated;
grant insert (role, device, ease, clarity, confidence, peace_of_mind, likely_to_use, comment)
  on public.pilot_feedback to anon, authenticated;
grant select, insert, update, delete on public.pilot_feedback to service_role;

drop policy if exists pilot_feedback_insert on public.pilot_feedback;
create policy pilot_feedback_insert on public.pilot_feedback for insert to anon, authenticated
  with check (
    -- at least one answer, and a modest overall rate limit against floods
    coalesce(ease, clarity, confidence, peace_of_mind, likely_to_use) is not null
    or nullif(trim(comment), '') is not null
  );

create or replace function public.pilot_feedback_limit() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if (select count(*) from public.pilot_feedback where created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Too many responses right now. Please try again in a minute.' using errcode = '54000';
  end if;
  return new;
end $$;
revoke all on function public.pilot_feedback_limit() from public, anon, authenticated;
drop trigger if exists pilot_feedback_limit on public.pilot_feedback;
create trigger pilot_feedback_limit before insert on public.pilot_feedback
  for each row execute function public.pilot_feedback_limit();
