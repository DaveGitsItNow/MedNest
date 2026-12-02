-- The testing round now runs Thursday Dec 3 to Sunday Dec 6, so the one after-survey
-- alert goes at 10:00 AM Sunday Dec 6 in each tester's own time zone. Re-runnable.
insert into public.app_config (key, value) values ('study_after_survey_at', '2026-12-06 10:00')
  on conflict (key) do update set value = excluded.value;
