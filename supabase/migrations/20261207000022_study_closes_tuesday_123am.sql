-- The testing round now closes Tuesday, Dec 8 at 1:23 AM Pacific (was Monday, Dec 7 at 8 PM). Only the
-- closing instant changes: the survey alerts stay at 10:00 AM Sunday and Monday in each tester's own
-- time zone, and nobody is alerted at or after the new close. Re-runnable.
insert into public.app_config (key, value) values ('study_closes_at', '2026-12-08 01:23 America/Los_Angeles')
  on conflict (key) do update set value = excluded.value;
