-- Three optional one-tap after-survey questions: how long the whole test took, where an alert was first seen
-- (receipt, not just transmission), and whether the missed-dose steps were finished. Additive and re-runnable.

alter table public.pilot_feedback
  add column if not exists time_spent text,
  add column if not exists alert_receipt text,
  add column if not exists missed_steps text;

alter table public.pilot_feedback drop constraint if exists pilot_feedback_time_alerts;
alter table public.pilot_feedback add constraint pilot_feedback_time_alerts check (
  coalesce(time_spent, 'under_5') in ('under_5', '5_10', '10_20', 'over_20')
  and coalesce(alert_receipt, 'lock_screen') in ('lock_screen', 'in_app_only', 'never', 'not_tested')
  and coalesce(missed_steps, 'all') in ('all', 'part', 'skipped', 'no_time')
);

grant insert (time_spent, alert_receipt, missed_steps) on public.pilot_feedback to anon, authenticated;

drop policy if exists pilot_feedback_insert on public.pilot_feedback;
create policy pilot_feedback_insert on public.pilot_feedback for insert to anon, authenticated
  with check (
    coalesce(ease, clarity, confidence, peace_of_mind, likely_to_use, organize_difficulty, coordinate_difficulty, invite_more, tech_comfort) is not null
    or nullif(trim(comment), '') is not null
    or coalesce(age_band, family_distance, missed_frequency, independent, scan_vs_typing, pay_199, pay_399, pay_599, discount_choice,
                tried_app, app_barrier, invite_relation, max_price, who_pays, zip_code, time_spent, alert_receipt, missed_steps) is not null
    or nullif(trim(pay_other), '') is not null
    or coalesce(array_length(current_methods, 1), 0) > 0
    or coalesce(array_length(pay_structures, 1), 0) > 0
    or (study_id is not null and coalesce(role, device) is not null)
  );
