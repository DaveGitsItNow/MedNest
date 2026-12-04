-- One optional after-survey question so results can be read honestly: did the tester try the family steps with a real
-- person, play both roles themselves, or skip them? Additive and re-runnable.

alter table public.pilot_feedback add column if not exists tried_with text;

alter table public.pilot_feedback drop constraint if exists pilot_feedback_tried_with;
alter table public.pilot_feedback add constraint pilot_feedback_tried_with check (
  coalesce(tried_with, 'real_person') in ('real_person', 'played_both', 'skipped')
);

grant insert (tried_with) on public.pilot_feedback to anon, authenticated;

drop policy if exists pilot_feedback_insert on public.pilot_feedback;
create policy pilot_feedback_insert on public.pilot_feedback for insert to anon, authenticated
  with check (
    coalesce(ease, clarity, confidence, peace_of_mind, likely_to_use, organize_difficulty, coordinate_difficulty, invite_more, tech_comfort) is not null
    or nullif(trim(comment), '') is not null
    or coalesce(age_band, family_distance, missed_frequency, independent, scan_vs_typing, pay_199, pay_399, pay_599, discount_choice,
                tried_app, app_barrier, invite_relation, max_price, who_pays, zip_code, time_spent, alert_receipt, missed_steps, tried_with) is not null
    or nullif(trim(pay_other), '') is not null
    or coalesce(array_length(current_methods, 1), 0) > 0
    or coalesce(array_length(pay_structures, 1), 0) > 0
    or (study_id is not null and coalesce(role, device) is not null)
  );
