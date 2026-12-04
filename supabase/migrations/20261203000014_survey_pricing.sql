-- Pricing questions from the Dec 2 class (Prof. Heim): testers can pick more than one
-- payment structure (or write in another way), say the highest monthly price they would consider (including $0),
-- and say who should pay. Still anonymous and insert-only. Additive and re-runnable.

alter table public.pilot_feedback
  add column if not exists pay_structures text[],
  add column if not exists max_price text,
  add column if not exists who_pays text,
  add column if not exists pay_other text;

alter table public.pilot_feedback drop constraint if exists pilot_feedback_pricing;
alter table public.pilot_feedback add constraint pilot_feedback_pricing check (
  coalesce(pay_structures, '{}') <@ array['individual', 'household', 'organization', 'other']::text[]
  and coalesce(array_length(pay_structures, 1), 0) <= 4
  and char_length(coalesce(pay_other, '')) <= 140
  and coalesce(max_price, '0') in ('0', '1_99', '3_99', '5_99', 'more')
  and coalesce(who_pays, 'person') in ('person', 'family_helper', 'split', 'organization', 'nobody'));

grant insert (pay_structures, max_price, who_pays, pay_other) on public.pilot_feedback to anon, authenticated;

drop policy if exists pilot_feedback_insert on public.pilot_feedback;
create policy pilot_feedback_insert on public.pilot_feedback for insert to anon, authenticated
  with check (
    coalesce(ease, clarity, confidence, peace_of_mind, likely_to_use, organize_difficulty, coordinate_difficulty, invite_more, tech_comfort) is not null
    or nullif(trim(comment), '') is not null
    or coalesce(age_band, family_distance, missed_frequency, independent, scan_vs_typing, pay_199, pay_399, pay_599, discount_choice,
                tried_app, app_barrier, invite_relation, max_price, who_pays) is not null
    or nullif(trim(pay_other), '') is not null
    or coalesce(array_length(current_methods, 1), 0) > 0
    or coalesce(array_length(pay_structures, 1), 0) > 0
    or (study_id is not null and coalesce(role, device) is not null)
  );
