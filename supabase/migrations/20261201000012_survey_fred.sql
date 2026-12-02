-- Two more before-survey questions from Prof. Heim's advice (Nov 30):
--  * "pain beneath the pain": have people tried a medicine app, and why did they stop or never start?
--  * how the tester knows whoever invited them, so close-network and arm's-length testers
--    can be counted separately.
-- Still anonymous and insert-only. Additive and re-runnable.

alter table public.pilot_feedback
  add column if not exists tried_app text,
  add column if not exists app_barrier text,
  add column if not exists invite_relation text;

alter table public.pilot_feedback drop constraint if exists pilot_feedback_fred;
alter table public.pilot_feedback add constraint pilot_feedback_fred check (
  coalesce(tried_app, 'never') in ('using', 'stopped', 'never')
  and coalesce(app_barrier, 'other') in ('too_complicated', 'too_many_alerts', 'didnt_help', 'family_didnt_use', 'privacy', 'cost', 'forgot', 'no_need', 'other')
  and coalesce(invite_relation, 'found') in ('family', 'close_friend', 'acquaintance', 'found'));

grant insert (tried_app, app_barrier, invite_relation) on public.pilot_feedback to anon, authenticated;

drop policy if exists pilot_feedback_insert on public.pilot_feedback;
create policy pilot_feedback_insert on public.pilot_feedback for insert to anon, authenticated
  with check (
    coalesce(ease, clarity, confidence, peace_of_mind, likely_to_use, organize_difficulty, coordinate_difficulty, invite_more, tech_comfort) is not null
    or nullif(trim(comment), '') is not null
    or coalesce(age_band, family_distance, missed_frequency, independent, scan_vs_typing, pay_199, pay_399, pay_599, discount_choice,
                tried_app, app_barrier, invite_relation) is not null
    or coalesce(array_length(current_methods, 1), 0) > 0
    or (study_id is not null and coalesce(role, device) is not null)
  );
