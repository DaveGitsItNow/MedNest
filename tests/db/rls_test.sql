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
select t_fails($$insert into medications (patient_id, name, dose_times) values ('11111111-1111-1111-1111-111111111111', 'Aspirin', array['09:00']::time[])$$);
select t_eq(t_rows($$update medications set name = 'Changed'$$), 0, 'view-only caregiver cannot edit medicines');
select t_fails($$insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time) select patient_id, id, current_date, '08:00' from medications$$);
select t_fails($$select set_caregiver_permissions('22222222-2222-2222-2222-222222222222', true, true)$$);
select set_my_alerts(:tom, false);
select t_eq((select count(*) from care_links where receives_alerts = false), 1, 'caregiver can silence own alerts');
select set_my_alerts(:tom, true);

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select set_caregiver_permissions(:dave, true, true);
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
insert into medications (patient_id, name, dose_times) values (:tom, 'Vitamin D3', array['08:00']::time[]);
select t_eq((select count(*) from medications where created_by = :dave), 1, 'managing caregiver can add a medicine');
select t_fails($$update medications set patient_id = '55555555-5555-5555-5555-555555555555'$$);
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select set_caregiver_permissions(:dave, true, false);

-- Dose confirmation and undo ------------------------------------------------
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select (now() at time zone 'America/New_York')::date as today \gset
insert into dose_events (patient_id, medication_id, scheduled_date, scheduled_time)
  select :tom, id, :'today', '08:00' from medications where name = 'Lisinopril';
select t_eq((select count(*) from dose_events where recorded_by = :tom), 1, 'patient confirms a dose');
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
alter table medications disable trigger medications_guard;
update medications set created_at = now() - interval '2 days';
alter table medications enable trigger medications_guard;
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
alter table medications disable trigger medications_guard;
update medications set created_at = now();
alter table medications enable trigger medications_guard;
delete from notifications;
select t_eq(process_schedule(:'t905'::timestamptz), 0, 'medicines added after the dose time are not missed');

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
