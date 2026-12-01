-- Survey for the 20–25 person testing round: a short "before" survey (how hard
-- things are today, asked before people see MedNest) and the "after" survey
-- (usability, family value, adoption, scanning, and per-person pricing with three
-- nest-discount ideas). Still anonymous, insert-only. Additive and re-runnable.

alter table public.pilot_feedback
  add column if not exists stage text not null default 'after',
  add column if not exists organize_difficulty smallint,
  add column if not exists coordinate_difficulty smallint,
  add column if not exists current_methods text[],
  add column if not exists missed_frequency text,
  add column if not exists independent text,
  add column if not exists scan_vs_typing text,
  add column if not exists pay_199 text,
  add column if not exists pay_399 text,
  add column if not exists pay_599 text,
  add column if not exists discount_choice text,
  add column if not exists invite_more smallint;

alter table public.pilot_feedback drop constraint if exists pilot_feedback_measures;
alter table public.pilot_feedback add constraint pilot_feedback_measures check (
  stage in ('before', 'after')
  and coalesce(organize_difficulty, 1) between 1 and 5
  and coalesce(coordinate_difficulty, 1) between 1 and 5
  and coalesce(invite_more, 1) between 1 and 5
  and coalesce(current_methods, '{}') <@ array['pillbox', 'alarms', 'paper', 'app', 'family_calls', 'pharmacy', 'nothing']::text[]
  and coalesce(array_length(current_methods, 1), 0) <= 7
  and coalesce(missed_frequency, 'never') in ('never', 'rarely', 'monthly', 'weekly', 'more')
  and coalesce(independent, 'yes') in ('yes', 'some_help', 'no')
  and coalesce(scan_vs_typing, 'same') in ('much_faster', 'faster', 'same', 'slower', 'didnt_scan')
  and coalesce(pay_199, 'no') in ('yes', 'maybe', 'no')
  and coalesce(pay_399, 'no') in ('yes', 'maybe', 'no')
  and coalesce(pay_599, 'no') in ('yes', 'maybe', 'no')
  and coalesce(discount_choice, 'none') in ('nest_size', 'inviter_free', 'caregivers_free', 'none'));

alter table public.pilot_feedback drop constraint if exists pilot_feedback_role_check;
alter table public.pilot_feedback add constraint pilot_feedback_role_check check (role in ('patient', 'caregiver', 'both', 'professional'));

grant insert (stage, organize_difficulty, coordinate_difficulty, current_methods, missed_frequency, independent, scan_vs_typing,
              pay_199, pay_399, pay_599, discount_choice, invite_more)
  on public.pilot_feedback to anon, authenticated;

drop policy if exists pilot_feedback_insert on public.pilot_feedback;
create policy pilot_feedback_insert on public.pilot_feedback for insert to anon, authenticated
  with check (
    coalesce(ease, clarity, confidence, peace_of_mind, likely_to_use, organize_difficulty, coordinate_difficulty, invite_more) is not null
    or nullif(trim(comment), '') is not null
    or coalesce(missed_frequency, independent, scan_vs_typing, pay_199, pay_399, pay_599, discount_choice) is not null
    or coalesce(array_length(current_methods, 1), 0) > 0
  );
