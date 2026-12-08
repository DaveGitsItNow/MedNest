-- MedNest database tests: permissions, consent, dose records and the scheduler.
-- Fictional people only. Runs against the local Supabase stand-in.
\set tom   '''11111111-1111-1111-1111-111111111111'''
\set dave  '''22222222-2222-2222-2222-222222222222'''
\set mike  '''33333333-3333-3333-3333-333333333333'''
\set eve   '''44444444-4444-4444-4444-444444444444'''
\set rose  '''55555555-5555-5555-5555-555555555555'''

-- Sign-up creates profiles from metadata ------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  (:tom,  'tom@example.test',  '{"display_name":"Tom","role":"patient","timezone":"America/New_York"}'),
  (:dave, 'dave@example.test', '{"display_name":"Dave","role":"caregiver","timezone":"America/Los_Angeles"}'),
  (:mike, 'mike@example.test', '{"display_name":"Mike","role":"caregiver","timezone":"America/Chicago"}'),
  (:eve,  'eve@example.test',  '{"display_name":"Eve","role":"caregiver","timezone":"Not/AZone"}'),
  (:rose, 'rose@example.test', '{"display_name":"Rose","role":"patient"}');

select t_eq((select count(*) from profiles), 5, 'a profile is created for each sign-up');
select t_eq((select count(*) from profiles where id = :tom and role = 'patient' and timezone = 'America/New_York'), 1, 'role and time zone come from sign-up');
select t_eq((select count(*) from profiles where id = :eve and timezone = 'America/Los_Angeles'), 1, 'a bad time zone falls back safely');

-- Signed-out visitors see nothing ------------------------------------------
set role anon;
select t_fails('select * from medications');
select t_fails('select * from profiles');
reset role;

-- Tom adds a medicine; nobody else can add one for him -----------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into medications (patient_id, name, strength, dose_times, quantity_on_hand)
  values (:tom, '  Lisinopril ', '10 mg', array['08:00','08:00']::time[], 30);
select t_eq((select count(*) from medications where name = 'Lisinopril' and cardinality(dose_times) = 1 and created_by = :tom), 1, 'medicine saved, name trimmed, duplicate time removed');
select t_fails($$insert into medications (patient_id, name, dose_times) values ('55555555-5555-5555-5555-555555555555', 'X', array['09:00']::time[])$$);
select t_fails($$insert into medications (patient_id, name, dose_times) values ('11111111-1111-1111-1111-111111111111', 'X', array[]::time[])$$);
select t_fails($$update profiles set id = '55555555-5555-5555-5555-555555555555' where id = auth.uid()$$);
select t_eq((select count(*) from medication_versions where change = 'created'), 1, 'a schedule version is recorded when a medicine is added');
reset role;
update medication_versions set effective_from = now() - interval '2 days';
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

-- Eve, a stranger, sees nothing of Tom's -------------------------------------
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select t_eq((select count(*) from medications), 0, 'a stranger sees no medicines');
select t_eq((select count(*) from profiles), 1, 'a stranger sees only their own profile');

-- Invite and consent ------------------------------------------------------
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select create_invite() as code \gset
select t_eq((select count(*) from invites where code = :'code'), 1, 'patient creates an invite');

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_eq((select count(*) from invites), 0, 'caregivers cannot list invites');
select accept_invite(lower(:'code')) is not null as accepted \gset
select t_eq((select count(*) from care_links where caregiver_id = :dave and status = 'pending'), 1, 'invite creates a pending request');
select t_eq((select count(*) from medications), 0, 'pending caregiver sees no medicines');
select t_eq((select count(*) from profiles where id = :tom), 1, 'pending caregiver sees the patient''s name');
select t_fails($$update care_links set status = 'active'$$);
select t_fails($$insert into care_links (patient_id, caregiver_id, status) values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'active')$$);

set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select t_fails(format('select accept_invite(%L)', :'code'));

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t_fails(format('select accept_invite(%L)', :'code'));
select t_eq((select count(*) from notifications where kind = 'circle'), 1, 'patient is told about the request');
select approve_caregiver(:dave, true, false);

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_eq((select count(*) from medications), 1, 'approved caregiver sees medicines');
select t_eq((select count(*) from notifications where kind = 'circle'), 1, 'caregiver is told about approval');
select t_fails($$insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time) select patient_id, id, current_date, '08:00' from medications$$);
select t_fails($$select set_caregiver_permissions('22222222-2222-2222-2222-222222222222', true, true)$$);
select set_my_alerts(:tom, false);
select t_eq((select count(*) from care_links where receives_alerts = false), 1, 'caregiver can silence own alerts');
select set_my_alerts(:tom, true);

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select set_caregiver_permissions(:dave, true, true);
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_eq((select count(*) from circle_people('11111111-1111-1111-1111-111111111111')), 2, 'caregiver sees the names of everyone in the circle');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into medications (patient_id, name, dose_times) values (:tom, 'Vitamin D3', array['08:00']::time[]);
select t_fails($$update medications set patient_id = '55555555-5555-5555-5555-555555555555'$$);
reset role;
update medication_versions set effective_from = now() - interval '2 days';
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select set_caregiver_permissions(:dave, true, false);

-- Dose confirmation and undo ------------------------------------------------
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select (now() at time zone 'America/New_York')::date as today \gset
insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time)
  select :tom, id, :'today', '08:00' from medications where name = 'Lisinopril';
select t_eq((select count(*) from dose_events where recorded_by = :tom and recorded_by_name = 'Tom'), 1, 'patient confirms a dose, with his name kept on the record');
select t_fails(format($$insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time) select %L, id, %L, '08:00' from medications where name = 'Lisinopril'$$, :tom, :'today'));
select t_fails(format($$insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time) select %L, id, %L, '09:30' from medications where name = 'Lisinopril'$$, :tom, :'today'));
select t_fails(format($$insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time) select %L, id, %L::date + 2, '08:00' from medications where name = 'Lisinopril'$$, :tom, :'today'));

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_eq((select count(*) from dose_events), 1, 'caregiver sees the confirmation');
select t_eq(t_rows('delete from dose_events'), 0, 'view-only caregiver cannot undo it');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select t_eq((select count(*) from dose_events), 0, 'a stranger sees no confirmations');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t_eq(t_rows('delete from dose_events'), 1, 'patient can undo');
select t_eq((select count(*) from audit_log where action = 'dose_events.delete'), 1, 'undo is in the audit log');

-- The scheduler cannot be run by app users ----------------------------------
select t_fails('select process_schedule()');
select t_fails($$select notify('22222222-2222-2222-2222-222222222222', null, 'nudge', 'x', 'y')$$);
reset role;

-- Scheduler: reminders, missed-dose alerts, de-duplication, late confirmation
-- Pretend both medicines were added two days ago, then replay yesterday at 8:05 and 9:05 Tom's time.
update medication_versions set effective_from = now() - interval '2 days';
select ((now() at time zone 'America/New_York')::date - 1) as yday \gset
select (((:'yday')::date + time '08:05') at time zone 'America/New_York') as t805 \gset
select (((:'yday')::date + time '09:05') at time zone 'America/New_York') as t905 \gset

delete from notifications;
select t_eq(process_schedule(:'t805'::timestamptz), 1, '8:05: one reminder to the patient, no alert yet');
select t_eq((select count(*) from notifications where recipient_id = :tom and kind = 'dose_due'), 1, 'reminder goes to the patient');
select t_eq(process_schedule(:'t805'::timestamptz), 0, 'running again sends nothing new');
select t_eq(process_schedule(:'t905'::timestamptz), 1, '9:05: past the 60-minute grace, one alert');
select t_eq((select count(*) from notifications where recipient_id = :dave and kind = 'missed_dose'), 1, 'alert goes to the approved caregiver');
select t_eq((select count(*) from notifications where title ~* 'lisinopril|vitamin'), 0, 'no notification names a medicine');
select t_eq(process_schedule(:'t905'::timestamptz + interval '1 hour'), 0, 'the alert is not repeated');

-- one of two medicines confirmed: still incomplete, no "confirmed" message yet
insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time, recorded_by)
  select :tom, id, :'yday', '08:00', :tom from medications where name = 'Lisinopril';
select t_eq((select count(*) from notifications where kind = 'late_confirm'), 0, 'partial confirmation sends nothing');
insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time, recorded_by)
  select :tom, id, :'yday', '08:00', :tom from medications where name = 'Vitamin D3';
select t_eq((select count(*) from notifications where recipient_id = :dave and kind = 'late_confirm'), 1, 'late confirmation tells the caregiver');

-- caregivers who turned alerts off, or are only pending, get nothing
delete from notifications;
delete from dose_events;
update care_links set receives_alerts = false where caregiver_id = :dave;
select t_eq(process_schedule(:'t905'::timestamptz), 0, 'no alert when the only caregiver has alerts off');
update care_links set receives_alerts = true where caregiver_id = :dave;

-- a medicine added after the dose time does not count as missed
update medication_versions set effective_from = now();
delete from notifications;
select t_eq(process_schedule(:'t905'::timestamptz), 0, 'medicines added after the dose time are not missed');
update medication_versions set effective_from = now() - interval '2 days';

-- History is kept when a medicine is edited or removed (P0-2) -----------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
update medications set dose_times = array['20:00']::time[], strength = '20 mg' where name = 'Lisinopril';
update medications set active = false where name = 'Vitamin D3';
reset role;
select t_eq((select count(*) from medication_versions where change in ('edited', 'removed')), 2, 'edits and removals are recorded as new versions');
select t_eq((select count(*) from medication_slots(:tom, :'yday', :'yday') s join medications m on m.id = s.medication_id
              where s.dose_time = '08:00'), 2, 'yesterday still shows both 8:00 doses as they were');
select t_eq((select count(*) from medication_slots(:tom, (:'yday')::date + 1, (:'yday')::date + 1) s
              where s.scheduled_at > now()), (select count(*) from medication_slots(:tom, (:'yday')::date + 1, (:'yday')::date + 1) s
              where s.scheduled_at > now() and s.dose_time = '20:00'), 'from now on only the new 8:00 PM time is scheduled');
select t_eq(process_schedule(:'t905'::timestamptz), 1, 'yesterday''s missed 8:00 alert still fires from the old schedule');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time)
  select :tom, id, :'yday', '08:00' from medications where name = 'Vitamin D3';
select t_eq((select count(*) from dose_events where scheduled_date = :'yday'), 1, 'a removed medicine''s past dose can still be confirmed');

-- The missed-dose study sequence, including a dose that goes missed after midnight ----
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into medications (patient_id, name, dose_times) values (:tom, 'Midnight Test', array['23:30']::time[]);
reset role;
update medication_versions set effective_from = now() - interval '2 days'
 where medication_id = (select id from medications where name = 'Midnight Test');
select (((:'yday')::date + 1 + time '00:40') at time zone 'America/New_York') as t_midnight \gset
select process_schedule(:'t_midnight'::timestamptz) as ran_after_midnight \gset
select t_eq((select count(*) from notifications where recipient_id = :dave and kind = 'missed_dose' and dedupe_key like 'missed:%T23:30%'), 1,
            'a 11:30 PM dose still unconfirmed at 12:40 AM the next day alerts the caregiver');
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select send_nudge(:tom);
reset role;
select t_eq((select count(*) from notifications where recipient_id = :tom and kind = 'nudge'), 1, 'the caregiver''s reminder reaches the patient');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time)
  select :tom, id, :'yday', '23:30' from medications where name = 'Midnight Test';
reset role;
select t_eq((select count(*) from notifications where recipient_id = :dave and kind = 'late_confirm' and dedupe_key like 'late:%T23:30%'), 1,
            'confirming it after midnight counts for the original day and tells the caregiver');
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_eq((select count(*) from dose_events e join medications m on m.id = e.medication_id
              where m.name = 'Midnight Test' and e.scheduled_date = :'yday'), 1, 'the caregiver sees the dose as confirmed');
reset role;

-- Two people editing the same medicine: the app saves only if the "last changed" stamp it loaded is unchanged
select id as mid, updated_at as stamp from medications where name = 'Midnight Test' \gset
update medications set strength = '5 mg' where id = :'mid';
select t_eq(t_rows(format('update medications set strength = ''9 mg'' where id = %L and updated_at = %L', :'mid', :'stamp')), 0,
            'a second save made from the old copy changes nothing');
select t_eq(t_rows(format('update medications set strength = ''9 mg'' where id = %L and updated_at = (select updated_at from medications where id = %L)', :'mid', :'mid')), 1,
            'a save made from the latest copy goes through');

-- clean up so the checks below are unaffected
delete from notifications where dedupe_key like '%T23:30%' or (kind = 'nudge' and recipient_id = :tom);
delete from medications where name = 'Midnight Test';
select t_eq((select count(*) from dose_events where scheduled_time = '23:30'), 0, 'test dose removed with its medicine');

-- Revocation stops follow-ups and clears copies (P0-3) -------------------------
reset role;
select t_eq((select count(*) from notifications where recipient_id = :dave and kind = 'missed_dose'), 1, 'Dave has the missed-dose alert');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
delete from care_links where caregiver_id = :dave;
insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time)
  select :tom, id, :'yday', '08:00' from medications where name = 'Lisinopril';
reset role;
select t_eq((select count(*) from notifications where recipient_id = :dave), 0, 'after removal Dave has no alerts about Tom and gets no late confirmation');
insert into notifications (recipient_id, patient_id, kind, title, body) values (:dave, :tom, 'missed_dose', 'queued before removal', 'x');
select t_eq((select count(*) from push_batch(100) b where b.recipient_id = :dave), 0, 'push sender skips anyone who lost access');
select t_eq((select count(*) from notifications where recipient_id = :dave and push_error = 'access revoked'), 1, 'and records why');
delete from notifications where recipient_id = :dave;
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_eq((select count(*) from medications), 0, 'and Dave can no longer see the medicines');
select t_eq((select count(*) from medication_versions), 0, 'or their history');
-- reconnect Dave for the rest of the tests
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select create_invite() as code4 \gset
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select accept_invite(:'code4') is not null as ok4 \gset
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select approve_caregiver(:dave, true, true);

-- A caregiver allowed to confirm doses can, with attribution
-- (pin the edit to just after midnight today so the test does not depend on the hour it runs)
reset role;
select (now() at time zone 'America/New_York')::date as today2 \gset
update medication_versions set effective_from = ((:'today2')::date + time '00:01') at time zone 'America/New_York' where change = 'edited';
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_fails(format($$insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time) select %L, id, %L, '20:00' from medications where name = 'Lisinopril'$$, :tom, :'yday'));
select t_eq(t_rows(format($$insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time) select %L, id, %L, '20:00' from medications where name = 'Lisinopril'$$, :tom, :'today2')), 1,
  'a caregiver allowed to confirm can confirm today''s 8:00 PM dose');
select t_eq((select count(*) from dose_events where recorded_by_name = 'Dave'), 1, 'and the record says Dave reported it');
reset role;

-- Refills restart the estimate even with the same count (P1-7) ----------------
update medications set quantity_set_at = now() - interval '10 days' where name = 'Lisinopril';
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select record_refill(id, 30) from medications where name = 'Lisinopril';
select t_eq((select count(*) from medications where name = 'Lisinopril' and quantity_set_at > now() - interval '1 minute'), 1, 'refilling 30 to 30 restarts the estimate');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select t_fails($$select record_refill('00000000-0000-0000-0000-000000000000', 10)$$);
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_fails('select send_test_notification()');
reset role;
delete from notifications;
delete from dose_events;

-- Nudges -------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select send_nudge(:tom);
select t_fails($$select send_nudge('11111111-1111-1111-1111-111111111111')$$);
select t_eq((select count(*) from notifications), 0, 'caregiver cannot read the patient''s notifications');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select t_fails($$select send_nudge('11111111-1111-1111-1111-111111111111')$$);
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t_eq((select count(*) from notifications where kind = 'nudge'), 1, 'patient receives the nudge');
select t_eq(t_rows('update notifications set read_at = now()'), 1, 'patient marks it read');
select t_fails($$update notifications set title = 'x'$$);

-- Removing and leaving ------------------------------------------------------
select create_invite() as code2 \gset
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select accept_invite(:'code2') is not null as ok2 \gset
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select approve_caregiver(:mike, false, false);
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select t_eq((select count(*) from medications), 2, 'second caregiver sees medicines');
select t_eq(t_rows('delete from care_links'), 1, 'a caregiver can leave a circle');
select t_eq((select count(*) from medications), 0, 'after leaving, nothing is visible');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t_eq(t_rows($$delete from care_links where caregiver_id = '22222222-2222-2222-2222-222222222222'$$), 1, 'patient removes a caregiver');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_eq((select count(*) from medications), 0, 'removed caregiver loses access at once');

-- Account deletion ----------------------------------------------------------
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
select delete_my_account();
reset role;
select t_eq((select count(*) from profiles where id = :rose), 0, 'deleting an account removes the profile');
select t_eq((select count(*) from auth.users where id = :rose), 0, 'and the sign-in');

-- A patient cannot accept their own invite
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select create_invite() as code3 \gset
select t_fails(format('select accept_invite(%L)', :'code3'));
reset role;

-- Pilot survey: anonymous insert only, nobody reads answers through the API ----
set role anon;
insert into pilot_feedback (role, device, ease, clarity, confidence, peace_of_mind, likely_to_use, comment)
  values ('caregiver', 'iphone', 4, 5, 4, 5, 4, 'Clear and simple');
select t_fails('select * from pilot_feedback');
select t_fails($$insert into pilot_feedback (role) values ('patient')$$);
select t_fails($$insert into pilot_feedback (ease) values (9)$$);
select t_fails($$update pilot_feedback set comment = 'x'$$);
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t_fails('select * from pilot_feedback');
reset role;
select t_eq((select count(*) from pilot_feedback), 1, 'one anonymous survey answer stored, unreadable to app users');

-- A device moves to whoever turns notifications on there last ----------------
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select register_push_subscription('https://push.example.test/shared-device', 'k', 'a', 'test');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select register_push_subscription('https://push.example.test/shared-device', 'k2', 'a2', 'test');
reset role;
select t_eq((select count(*) from push_subscriptions where endpoint = 'https://push.example.test/shared-device'
              and user_id = '11111111-1111-1111-1111-111111111111'), 1, 'the shared device now belongs only to the last account that turned it on');
set role anon;
select t_fails($$select register_push_subscription('https://push.example.test/x', 'k', 'a')$$);
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t_fails($$select register_push_subscription('http://insecure.test/x', 'k', 'a')$$);
reset role;
delete from push_subscriptions where endpoint like 'https://push.example.test/%';

-- Everyone in the nest can add and change medicines; the person is told --------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select create_invite() as code9 \gset
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select accept_invite(:'code9') is not null as ok9 \gset
select t_fails($$insert into medications (patient_id, name, dose_times) values ('11111111-1111-1111-1111-111111111111', 'X', array['09:00']::time[])$$);
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select approve_caregiver(:dave, true, false);
reset role;
delete from notifications;
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
insert into medications (patient_id, name, dose_times) values (:tom, 'Nestamol', array['21:00']::time[]);
update medications set strength = '5 mg' where name = 'Nestamol';
select t_eq((select count(*) from medication_versions where changed_by_name = 'Dave'), 2, 'a circle member can add and change a medicine, and each change keeps their name');
select record_refill(id, 20) from medications where name = 'Nestamol';
select t_eq((select count(*) from medications where name = 'Nestamol' and quantity_on_hand = 20), 1, 'a circle member can record a refill');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t_eq((select count(*) from notifications where kind = 'med_change' and title = 'Dave changed your medicines'), 1, 'the person is alerted (once a minute at most) when someone else changes their medicines');
select t_eq((select count(*) from notifications where kind = 'med_change' and body ilike '%nestamol%'), 0, 'and the alert does not name the medicine');
update medications set active = false where name = 'Nestamol';
select t_eq((select count(*) from notifications where kind = 'med_change'), 1, 'the person is not alerted about their own changes');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select t_fails($$insert into medications (patient_id, name, dose_times) values ('11111111-1111-1111-1111-111111111111', 'X', array['09:00']::time[])$$);
select t_eq(t_rows($$update medications set name = 'X' where patient_id = '11111111-1111-1111-1111-111111111111'$$), 0, 'someone outside the circle cannot change medicines');
reset role;

-- Traceability: names on every entry, readable by the whole nest ---------------
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_eq((select count(*) from audit_log where action = 'medications.refill' and actor_name = 'Dave'
              and detail ->> 'medication_name' = 'Nestamol'), 1, 'a refill is logged with who did it and which medicine');
select t_eq((select count(*) > 0 from audit_log where action = 'care_links.update' and actor_name = 'Tom'
              and detail -> 'was' ->> 'status' = 'pending' and detail ->> 'status' = 'active')::int, 1, 'approval is logged with before and after');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select t_eq((select count(*) from audit_log where patient_id = '11111111-1111-1111-1111-111111111111'), 0, 'someone outside the circle sees none of the trail');
reset role;

-- Interaction checks are requested automatically on every change ---------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into medications (patient_id, name, dose_times) values (:tom, 'Checkamol', array['10:00']::time[]);
select t_eq((select count(*) from interaction_checks where patient_id = :tom and status = 'not_connected'
              and medicines ? 'Checkamol'), 1, 'adding a medicine requests a check automatically; with no licensed source it says so');
select t_fails($$update interaction_checks set status = 'checked'$$);
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_eq((select count(*) from interaction_checks where patient_id = :tom), 1, 'the circle can see the check status');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select t_eq((select count(*) from interaction_checks where patient_id = :tom), 0, 'outsiders cannot');
reset role;
insert into app_config (key, value) values ('interaction_source', 'test-source') on conflict (key) do update set value = excluded.value;
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
update medications set active = false where name = 'Checkamol';
reset role;
select t_eq((select count(*) from interaction_checks where patient_id = :tom and status = 'pending' and source = 'test-source'
              and not medicines ? 'Checkamol'), 1, 'once a source is connected, any change (even by family) queues a fresh check of the current list');
delete from app_config where key = 'interaction_source';

-- Scan/typing measurements: anonymous, insert-only --------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into entry_metrics (method, outcome, kind, device, ocr_ms, total_ms, confidence, name_read, name_result)
  values ('scan', 'test_only', 'prescription', 'iphone', 4200, 31000, 88, 'found', 'kept');
select t_fails('select * from entry_metrics');
select t_fails($$insert into entry_metrics (method, outcome, name_read) values ('scan', 'saved', 'guessed')$$);
set role anon;
select t_fails($$insert into entry_metrics (method, outcome) values ('manual', 'saved')$$);
reset role;
select t_eq((select count(*) from entry_metrics), 1, 'scan measurements are stored without any medicine text, and unreadable from the app');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into entry_metrics (method, outcome, kind, device, ocr_ms, total_ms, confidence, name_read, name_result)
  values ('scan_picked', 'test_only', 'prescription', 'iphone', 3100, 9000, 95, 'found', 'kept');
select t_fails($$insert into entry_metrics (method, outcome) values ('scan_from_a_robot', 'saved')$$);
reset role;
select t_eq((select count(*) from entry_metrics where method = 'scan_picked'), 1, 'a practice label picked in the app is recorded as its own method; other methods are refused');
select t_eq((select count(*) from entry_metrics where method = 'scan'), 1, 'photo scans stay separate from picked practice labels');
delete from entry_metrics where method = 'scan_picked';

-- Before/after survey with pricing ------------------------------------------------
set role anon;
insert into pilot_feedback (stage, role, organize_difficulty, coordinate_difficulty, current_methods, missed_frequency)
  values ('before', 'caregiver', 4, 5, array['alarms', 'family_calls'], 'weekly');
insert into pilot_feedback (stage, role, independent, scan_vs_typing, pay_199, pay_399, pay_599, discount_choice, invite_more, likely_to_use)
  values ('after', 'patient', 'yes', 'much_faster', 'yes', 'maybe', 'no', 'nest_size', 4, 5);
select t_fails($$insert into pilot_feedback (stage, current_methods) values ('before', array['carrier pigeon'])$$);
select t_fails($$insert into pilot_feedback (stage, pay_199) values ('after', 'definitely')$$);
select t_fails($$insert into pilot_feedback (stage) values ('after')$$);
reset role;
select t_eq((select count(*) from pilot_feedback where stage = 'before'), 1, 'before-survey answers are stored');
select t_eq((select count(*) from pilot_feedback where pay_199 = 'yes' and discount_choice = 'nest_size'), 1, 'pricing answers are stored');

-- Class pricing questions: several payment structures, a max monthly price (including $0), who pays.
set role anon;
insert into pilot_feedback (stage, pay_structures, max_price, who_pays)
  values ('after', array['individual', 'household'], '3_99', 'split');
insert into pilot_feedback (stage, max_price) values ('after', '0');   -- a maximum of $0 is a real answer
select t_fails($$insert into pilot_feedback (stage, pay_structures) values ('after', array['bitcoin'])$$);
select t_fails($$insert into pilot_feedback (stage, max_price) values ('after', '9_99')$$);
select t_fails($$insert into pilot_feedback (stage, who_pays) values ('after', 'the government')$$);
select t_fails($$insert into pilot_feedback (stage, pay_structures) values ('after', array['individual', 'household', 'organization', 'other', 'individual'])$$);
insert into pilot_feedback (stage, pay_structures, pay_other) values ('after', array['other'], 'Pay per family, billed yearly');
select t_fails($$insert into pilot_feedback (stage, pay_other) values ('after', repeat('x', 141))$$);
reset role;
select t_eq((select count(*) from pilot_feedback where max_price = '3_99' and who_pays = 'split' and pay_structures = array['individual', 'household']), 1,
            'payment structures, maximum price and who pays are stored');
select t_eq((select count(*) from pilot_feedback where max_price = '0'), 1, 'a maximum monthly price of $0 is accepted');
select t_eq((select count(*) from pilot_feedback where pay_other = 'Pay per family, billed yearly'), 1, 'a write-in way of paying is stored');
delete from pilot_feedback where max_price is not null or pay_other is not null;

-- Time taken, where an alert was first seen, and how far the missed-dose steps got: fixed answers only.
set role anon;
insert into pilot_feedback (stage, time_spent, alert_receipt, missed_steps) values ('after', '5_10', 'lock_screen', 'all');
insert into pilot_feedback (stage, alert_receipt) values ('after', 'not_tested');   -- each question stands alone
insert into pilot_feedback (stage, time_spent) values ('after', 'over_20');
select t_fails($$insert into pilot_feedback (stage, time_spent) values ('after', '3 minutes')$$);
select t_fails($$insert into pilot_feedback (stage, alert_receipt) values ('after', 'it came by email')$$);
select t_fails($$insert into pilot_feedback (stage, missed_steps) values ('after', 'maybe')$$);
reset role;
select t_eq((select count(*) from pilot_feedback where time_spent in ('5_10', 'over_20') or alert_receipt = 'not_tested'), 3, 'time taken and alert-receipt answers are stored');
delete from pilot_feedback where time_spent is not null or alert_receipt is not null or missed_steps is not null;

-- Who the tester tried the family steps with: fixed answers only.
set role anon;
insert into pilot_feedback (stage, tried_with) values ('after', 'played_both');
insert into pilot_feedback (stage, tried_with, time_spent) values ('after', 'real_person', '5_10');
select t_fails($$insert into pilot_feedback (stage, tried_with) values ('after', 'my dog')$$);
reset role;
select t_eq((select count(*) from pilot_feedback where tried_with in ('played_both', 'real_person')), 2, 'who the family steps were tried with is stored');
delete from pilot_feedback where tried_with is not null or time_spent is not null;

-- The one feature a tester would most like added: free text, at most 140 characters, counts as an answer on its own.
set role anon;
insert into pilot_feedback (stage, top_feature) values ('after', 'Refill reminders from the pharmacy');
select t_fails($$insert into pilot_feedback (stage, top_feature) values ('after', repeat('x', 141))$$);
select t_fails($$insert into pilot_feedback (stage, top_feature) values ('after', '   ')$$);
reset role;
select t_eq((select count(*) from pilot_feedback where top_feature is not null), 1, 'the one feature to add is stored; blank or over-long answers are refused');
delete from pilot_feedback where top_feature is not null;

-- Optional ZIP code: exactly five digits, nothing else.
set role anon;
insert into pilot_feedback (stage, zip_code) values ('before', '97201');
insert into pilot_feedback (stage, zip_code) values ('before', '02134');   -- a leading zero is kept
select t_fails($$insert into pilot_feedback (stage, zip_code) values ('before', '9720')$$);
select t_fails($$insert into pilot_feedback (stage, zip_code) values ('before', '97201-1234')$$);
select t_fails($$insert into pilot_feedback (stage, zip_code) values ('before', '12 Main St')$$);
select t_fails($$insert into pilot_feedback (stage, zip_code) values ('before', '')$$);
reset role;
select t_eq((select count(*) from pilot_feedback where zip_code in ('97201', '02134')), 2, 'five-digit ZIP codes are stored, leading zero kept');
delete from pilot_feedback where zip_code is not null;

-- Study mode: anonymous study codes, private participation, one after-survey alert ----
set role anon;
insert into pilot_feedback (stage, study_id, role, age_band, device, tech_comfort, family_distance)
  values ('before', 'S-K7Q3XP', 'patient', '65_74', 'iphone', 3, 'far');
insert into pilot_feedback (stage, study_id, role) values ('before', 'P07', 'caregiver');  -- grouping question alone is enough
select t_fails($$insert into pilot_feedback (stage, study_id, role) values ('before', 'bad id!', 'patient')$$);
select t_fails($$insert into pilot_feedback (stage, role, age_band) values ('before', 'patient', '90s')$$);
select t_fails($$insert into pilot_feedback (stage, role, family_distance) values ('before', 'patient', 'moon')$$);
insert into pilot_feedback (stage, study_id, tried_app, app_barrier, invite_relation) values ('before', 'P08', 'stopped', 'too_many_alerts', 'acquaintance');
select t_fails($$insert into pilot_feedback (stage, study_id, tried_app) values ('before', 'P09', 'sometimes')$$);
select t_fails($$insert into pilot_feedback (stage, study_id, app_barrier) values ('before', 'P09', 'boredom')$$);
select t_fails($$insert into pilot_feedback (stage, study_id, invite_relation) values ('before', 'P09', 'stranger')$$);
insert into app_feedback (study_id, screen, device, kind, message) values ('S-K7Q3XP', '/today', 'iphone', 'confusing', 'Where is the undo?');
select t_fails($$insert into app_feedback (message) values ('   ')$$);
select t_fails($$insert into app_feedback (kind, message) values ('rant', 'x')$$);
select t_fails('select * from app_feedback');
select t_fails('select * from study_participants');
select t_fails('select join_study()');
reset role;
select t_eq((select count(*) from pilot_feedback where study_id = 'P08' and invite_relation = 'acquaintance'), 1, 'medicine-app history and how the tester knows the inviter are stored');
select t_eq((select count(*) from pilot_feedback where study_id = 'S-K7Q3XP' and age_band = '65_74' and family_distance = 'far'), 1,
            'grouping answers are stored with the anonymous study code');
select t_eq((select count(*) from app_feedback where screen = '/today'), 1, 'feedback notes are stored (and unreadable from the app)');

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into entry_metrics (study_id, method, outcome, device, total_ms) values ('S-K7Q3XP', 'manual', 'saved', 'iphone', 52000);
select join_study();
select join_study();  -- joining twice is harmless
select t_eq((select count(*) from study_participants), 1, 'a tester sees their own study row');
select t_fails($$update study_participants set after_survey_at = now()$$);
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t_eq((select count(*) from study_participants), 0, 'family cannot see who is in the study');
select join_study();
reset role;
select t_eq((select count(*) from study_participants), 2, 'both testers are in the study');
select t_eq((select count(*) from entry_metrics where study_id = 'S-K7Q3XP'), 1, 'scan/typing timings can carry the study code');

-- The testing round closes Tuesday, Dec 8 at 1:23 AM Pacific (the migrations set this).
select t_eq((select count(*) from app_config where key = 'study_closes_at' and value = '2026-12-08 01:23 America/Los_Angeles'), 1, 'the study closes Tuesday Dec 8 at 1:23 AM Pacific');
-- The settings for the second alert and the closing time are tested further below; start from the first alert alone.
delete from app_config where key in ('study_after_survey_at_2', 'study_closes_at');
-- The alert goes at the configured local time, once, and not to someone who just joined.
update app_config set value = '2026-12-07 10:00' where key = 'study_after_survey_at';
update study_participants set joined_at = '2026-12-04 15:00+00';
update profiles set timezone = 'America/New_York' where id = :tom;
update profiles set timezone = 'America/Los_Angeles' where id = '22222222-2222-2222-2222-222222222222';
select t_eq(study_nudges('2026-12-07 14:59+00'), 0, 'not before 10:00 local');
select t_eq(study_nudges('2026-12-07 15:00+00'), 1, 'Tom (Eastern) gets it at 10:00 his time');
select t_eq(study_nudges('2026-12-07 15:30+00'), 0, 'only once');
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select study_after_survey_done();
reset role;
select t_eq(study_nudges('2026-12-07 18:00+00'), 0, 'Dave said the survey is done, so no alert at 10:00 Pacific');
select t_eq((select count(*) from notifications where kind = 'study' and recipient_id = :tom and title = 'Thanks for testing MedNest'), 1,
            'the alert is a normal notification, so it is pushed like the others');
update study_participants set nudged_at = null, after_survey_at = null, joined_at = '2026-12-07 14:00+00' where user_id = '22222222-2222-2222-2222-222222222222';
select t_eq(study_nudges('2026-12-07 18:00+00'), 0, 'someone who joined this morning is not pinged right away');
select t_eq(study_nudges('2026-12-08 10:00+00'), 1, 'they get it 20 hours after joining');
update study_participants set nudged_at = null where user_id = '22222222-2222-2222-2222-222222222222';
select t_eq(study_nudges('2026-12-10 12:00+00'), 0, 'nobody is pinged two days after the study ended');
update app_config set value = 'not a time' where key = 'study_after_survey_at';
select t_eq(study_nudges('2026-12-07 18:00+00'), 0, 'a mistyped setting sends nothing rather than failing the every-minute job');
update app_config set value = '2026-12-07 10:00' where key = 'study_after_survey_at';

-- A second alert on Monday, and nothing after the closing time.
update app_config set value = '2026-12-06 10:00' where key = 'study_after_survey_at';
insert into app_config (key, value) values ('study_after_survey_at_2', '2026-12-07 10:00')
  on conflict (key) do update set value = excluded.value;
insert into app_config (key, value) values ('study_closes_at', '2026-12-07 15:00 America/Los_Angeles')
  on conflict (key) do update set value = excluded.value;
delete from notifications where kind = 'study';
update study_participants set nudged_at = null, nudged2_at = null, after_survey_at = null, joined_at = '2026-12-04 15:00+00';
select t_eq(study_nudges('2026-12-06 14:59+00'), 0, 'first alert: not before 10:00 local (Tom, Eastern)');
select t_eq(study_nudges('2026-12-06 15:00+00'), 1, 'first alert: Tom gets it Sunday 10:00 Eastern');
select t_eq(study_nudges('2026-12-06 18:00+00'), 1, 'first alert: the Pacific tester gets it Sunday 10:00 his time');
select t_eq(study_nudges('2026-12-07 14:59+00'), 0, 'second alert: not before 10:00 local');
select t_eq(study_nudges('2026-12-07 15:00+00'), 1, 'second alert: Tom (Eastern) gets it Monday 10:00 his time');
select t_eq(study_nudges('2026-12-07 15:30+00'), 0, 'second alert: only once');
select t_eq(study_nudges('2026-12-07 18:00+00'), 1, 'second alert: the Pacific tester gets it Monday 10:00');
select t_eq((select count(*) from notifications where kind = 'study' and recipient_id = :tom), 2, 'Tom was asked on Sunday and again on Monday');
update study_participants set after_survey_at = now() where user_id = :tom;
update study_participants set nudged2_at = null where user_id = :tom;
select t_eq(study_nudges('2026-12-07 16:00+00'), 0, 'someone who has answered the survey gets no second alert');
update study_participants set after_survey_at = null, nudged_at = null, nudged2_at = null where user_id = :tom;
select t_eq(study_nudges('2026-12-07 16:00+00'), 1, 'a tester who has not had the first alert gets it now');
select t_eq((select count(*) from study_participants where user_id = :tom and nudged2_at is not null), 0, 'and is not sent the second one right after it');
update study_participants set nudged_at = null, nudged2_at = null where user_id = :tom;
select t_eq(study_nudges('2026-12-07 22:59+00'), 1, 'one minute before the close an alert can still go');
update study_participants set nudged_at = null, nudged2_at = null where user_id = :tom;
select t_eq(study_nudges('2026-12-07 23:00+00'), 0, 'nobody is alerted at 3 PM Pacific Monday or later');
update app_config set value = 'not a time' where key in ('study_after_survey_at_2', 'study_closes_at');
select t_eq(study_nudges('2026-12-07 16:00+00'), 1, 'a mistyped second time or close is skipped; the first alert still works');
delete from app_config where key in ('study_after_survey_at_2', 'study_closes_at');
update app_config set value = '2026-12-07 10:00' where key = 'study_after_survey_at';
