-- Optional ZIP code in the before-survey (Prof. Heim / class feedback): where testers live.
-- Five digits only, still anonymous and insert-only. Additive and re-runnable.

alter table public.pilot_feedback add column if not exists zip_code text;

alter table public.pilot_feedback drop constraint if exists pilot_feedback_zip;
alter table public.pilot_feedback add constraint pilot_feedback_zip check (zip_code is null or zip_code ~ '^[0-9]{5}$');

grant insert (zip_code) on public.pilot_feedback to anon, authenticated;

drop policy if exists pilot_feedback_insert on public.pilot_feedback;
create policy pilot_feedback_insert on public.pilot_feedback for insert to anon, authenticated
  with check (
    coalesce(ease, clarity, confidence, peace_of_mind, likely_to_use, organize_difficulty, coordinate_difficulty, invite_more, tech_comfort) is not null
    or nullif(trim(comment), '') is not null
    or coalesce(age_band, family_distance, missed_frequency, independent, scan_vs_typing, pay_199, pay_399, pay_599, discount_choice,
                tried_app, app_barrier, invite_relation, max_price, who_pays, zip_code) is not null
    or nullif(trim(pay_other), '') is not null
    or coalesce(array_length(current_methods, 1), 0) > 0
    or coalesce(array_length(pay_structures, 1), 0) > 0
    or (study_id is not null and coalesce(role, device) is not null)
  );
