// Server-side check of accounts, consent, live updates and the every-minute
// scheduler, against the real Supabase project. Three fictional accounts:
// Tom (patient), Dave (approved caregiver), Eve (stranger). All deleted at the end.
import { createClient } from '@supabase/supabase-js';
import { env, log, result, save, sleep, zoned, hhmm, clock, runTag } from './common.mjs';

const URL = env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const tag = runTag();
const PASSWORD = `Test-${tag}-pw!`;
const mk = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: true } });
const people = {
  tom: { db: mk(), name: 'Tom', role: 'patient', tz: 'America/Los_Angeles' },
  dave: { db: mk(), name: 'Dave', role: 'caregiver', tz: 'America/New_York' },
  eve: { db: mk(), name: 'Eve', role: 'caregiver', tz: 'America/Chicago' },
};
const { tom, dave, eve } = people;

function check(name, ok, detail = '') {
  result(name, !!ok, detail);
  return !!ok;
}
async function waitFor(fn, timeoutMs, everyMs = 5000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(everyMs);
  }
  return null;
}
const fmtDelay = (ms) => `${Math.round(ms / 1000)}s`;

try {
  for (const [key, p] of Object.entries(people)) {
    const { data, error } = await p.db.auth.signUp({
      email: `${key}.api.${tag}@example.com`,
      password: PASSWORD,
      options: { data: { display_name: p.name, role: p.role, timezone: p.tz } },
    });
    if (error || !data.session) throw new Error(`sign-up ${p.name}: ${error?.message ?? 'no session (is Confirm email off?)'}`);
    p.id = data.user.id;
  }
  check('Three separate accounts created and signed in', true);

  const { data: prof } = await tom.db.from('profiles').select('*').eq('id', tom.id).single();
  check('Profile created with role and time zone from sign-up', prof?.role === 'patient' && prof?.timezone === tom.tz, `${prof?.role}, ${prof?.timezone}`);
  await tom.db.from('profiles').update({ grace_minutes: 15 }).eq('id', tom.id);

  // A dose time two minutes from now, in Tom's time zone
  const t1 = new Date(Math.floor(Date.now() / 60000) * 60000 + 2 * 60000);
  const local = zoned(tom.tz, t1);
  const { error: me } = await tom.db.from('medications').insert([
    { patient_id: tom.id, name: 'Testamol (fictional)', strength: '10 mg', dose_times: [hhmm(local.minutes)] },
    { patient_id: tom.id, name: 'Placebrin (fictional)', strength: '5 mg', dose_times: [hhmm(local.minutes)] },
  ]);
  check('Patient saves two medicines', !me, me?.message ?? `both at ${clock(local.minutes)} Tom's time`);
  const { data: ic } = await tom.db.from('interaction_checks').select('status, medicines').eq('patient_id', tom.id).maybeSingle();
  check('An interaction check is requested automatically for the new list', ic?.medicines?.length === 2,
    ic ? `${ic.status} (${ic.medicines.length} medicines; no licensed source connected yet)` : 'no request recorded');

  const { data: code, error: ie } = await tom.db.rpc('create_invite');
  check('Patient creates an invite', !ie && /^[A-Z2-9]{8}$/.test(code), ie?.message ?? code);
  const { error: ae } = await dave.db.rpc('accept_invite', { p_code: code });
  check('Caregiver accepts the invite', !ae, ae?.message);
  const { data: pre } = await dave.db.from('medications').select('id');
  check('Before approval the caregiver sees no medicines', pre?.length === 0, `${pre?.length} rows`);
  const { error: re } = await eve.db.rpc('accept_invite', { p_code: code });
  check('The same invite cannot be used twice', !!re, re?.message);
  const { error: ape } = await tom.db.rpc('approve_caregiver', { p_caregiver: dave.id, p_receives_alerts: true, p_can_manage_meds: false });
  check('Patient approves the caregiver', !ape, ape?.message);
  const { data: post } = await dave.db.from('medications').select('id');
  check('After approval the caregiver sees the medicines', post?.length === 2, `${post?.length} rows`);
  const { data: evem } = await eve.db.from('medications').select('id');
  check('A stranger sees none of them', evem?.length === 0, `${evem?.length} rows`);
  const { error: en } = await eve.db.rpc('send_nudge', { p_patient: tom.id });
  check('A stranger cannot message the patient', !!en, en?.message);
  const { error: dm } = await eve.db.from('medications').insert({ patient_id: tom.id, name: 'X', dose_times: ['09:00:00'] });
  check('Someone outside the circle cannot add medicines', !!dm, dm?.message);

  // Live notification feeds
  const inbox = { tom: [], dave: [] };
  for (const k of ['tom', 'dave']) {
    const p = people[k];
    await new Promise((resolve) => {
      p.db
        .channel(`n-${k}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${p.id}` }, (m) =>
          inbox[k].push({ ...m.new, heardAt: Date.now() }),
        )
        .subscribe((s) => s === 'SUBSCRIBED' && resolve());
      setTimeout(resolve, 15000);
    });
  }
  const doseFeed = [];
  await new Promise((resolve) => {
    dave.db
      .channel('doses')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dose_events', filter: `patient_id=eq.${tom.id}` }, (m) =>
        doseFeed.push({ ...m.new, heardAt: Date.now() }),
      )
      .subscribe((s) => s === 'SUBSCRIBED' && resolve());
    setTimeout(resolve, 15000);
  });

  const { error: ne } = await dave.db.rpc('send_nudge', { p_patient: tom.id });
  const nudge = await waitFor(() => inbox.tom.find((n) => n.kind === 'nudge'), 20000, 500);
  check('Caregiver reminder reaches the patient live', !ne && nudge, ne?.message ?? (nudge ? 'heard over the live connection' : 'not heard'));

  // 1. Dose-time reminder to the patient (server scheduler, every minute)
  log(`Waiting for the ${clock(local.minutes)} dose time (${t1.toISOString()})…`);
  const due = await waitFor(async () => {
    const { data } = await tom.db.from('notifications').select('*').eq('kind', 'dose_due');
    return data?.[0];
  }, t1.getTime() - Date.now() + 3 * 60000, 10000);
  check('Server sends the patient a reminder at the dose time', due, due ? `created ${fmtDelay(Date.parse(due.created_at) - t1)} after the dose time: "${due.title}"` : 'none within 3 minutes');

  // 2. Missed-dose alert to the caregiver after the 15-minute grace window
  const alertAt = t1.getTime() + 15 * 60000;
  log(`Not confirming. Waiting for the missed-dose alert due ${new Date(alertAt).toISOString()}…`);
  const missed = await waitFor(async () => {
    const { data } = await dave.db.from('notifications').select('*').eq('kind', 'missed_dose');
    return data?.[0];
  }, alertAt - Date.now() + 4 * 60000, 15000);
  check('Server alerts the caregiver when the dose is not confirmed', missed,
    missed ? `created ${fmtDelay(Date.parse(missed.created_at) - alertAt)} after the grace window ended: "${missed.title}"` : 'none within 4 minutes of the window');
  const heard = inbox.dave.find((n) => n.kind === 'missed_dose');
  check('The alert reaches the caregiver’s open app live', heard, heard ? 'heard over the live connection' : 'not heard live (app would show it within 30s by polling)');
  const { data: patientMissed } = await tom.db.from('notifications').select('id').eq('kind', 'missed_dose');
  check('The patient cannot read the caregiver’s alerts', (patientMissed ?? []).length === 0);

  // 3. Late confirmation
  const today = zoned(tom.tz, t1).date;
  const { data: meds } = await tom.db.from('medications').select('id');
  const c0 = Date.now();
  const { error: ce } = await tom.db.from('dose_events').insert(
    meds.map((m) => ({ patient_id: tom.id, medication_id: m.id, scheduled_date: today, scheduled_time: hhmm(local.minutes) })),
  );
  check('Patient confirms (late) with one tap', !ce, ce?.message);
  const liveDose = await waitFor(() => doseFeed.length >= 2 && doseFeed, 15000, 300);
  check('Caregiver’s app hears the confirmation live', liveDose, liveDose ? `${fmtDelay(liveDose[1].heardAt - c0)} after the tap` : 'not heard');
  const late = await waitFor(async () => {
    const { data } = await dave.db.from('notifications').select('*').eq('kind', 'late_confirm');
    return data?.[0];
  }, 20000, 1000);
  check('Caregiver is told it was confirmed after the alert', late, late ? `"${late.title}"` : 'none');

  const { data: all } = await dave.db.from('notifications').select('title, body, push_sent_at, push_error');
  const { data: allTom } = await tom.db.from('notifications').select('title, body, push_sent_at, push_error');
  const every = [...(all ?? []), ...(allTom ?? [])];
  check('No notification text names a medicine', !every.some((n) => /testamol|placebrin/i.test(n.title + n.body)), `${every.length} checked`);
  const pushed = every.filter((n) => n.push_sent_at && !n.push_error).length;
  log(`Closed-app push delivery: ${pushed ? `${pushed} sent` : 'not set up yet (notifications are in-app and live only)'}`);

  // 4. Pilot regressions against the live database
  const med = meds[0].id;
  const { error: rfe } = await tom.db.rpc('record_refill', { p_medication: med, p_quantity: 30 });
  const { data: q1 } = await tom.db.from('medications').select('quantity_set_at').eq('id', med).single();
  await new Promise((r) => setTimeout(r, 1500));
  await tom.db.rpc('record_refill', { p_medication: med, p_quantity: 30 });
  const { data: q2 } = await tom.db.from('medications').select('quantity_set_at').eq('id', med).single();
  check('Refilling 30 → 30 restarts the supply estimate', !rfe && q2?.quantity_set_at > q1?.quantity_set_at, rfe?.message ?? `${q1?.quantity_set_at} → ${q2?.quantity_set_at}`);

  const { data: dEdit, error: de } = await dave.db.from('medications').update({ strength: '20 mg' }).eq('id', med).select('id');
  check('Anyone in the circle can change a medicine', !de && (dEdit ?? []).length === 1, de?.message);
  const told = await waitFor(async () => {
    const { data } = await tom.db.from('notifications').select('title, body').eq('kind', 'med_change');
    return data?.[0];
  }, 15000, 1000);
  check('The patient is alerted when someone else changes their medicines', told && !/testamol|placebrin/i.test(told.title + told.body), told ? `"${told.title}"` : 'none');
  const { data: trail } = await tom.db.from('medication_versions').select('changed_by_name').eq('medication_id', med).eq('change', 'edited');
  const { data: refillLog } = await dave.db.from('audit_log').select('actor_name, action').eq('action', 'medications.refill');
  check('Every change is traceable to a person', (trail ?? []).some((t) => t.changed_by_name === 'Dave') && (refillLog ?? []).length >= 2,
    `edit by ${(trail ?? []).map((t) => t.changed_by_name).join(', ')}; ${refillLog?.length ?? 0} refills logged, visible to the circle`);

  await tom.db.from('medications').update({ dose_times: ['23:58:00'] }).eq('id', med);
  const { data: vers } = await dave.db.from('medication_versions').select('change, dose_times').eq('medication_id', med).order('effective_from');
  check('Editing a medicine keeps the earlier schedule as history', (vers ?? []).length >= 2, (vers ?? []).map((v) => `${v.change} ${v.dose_times}`).join(' → '));
  const { data: kept } = await tom.db.from('dose_events').select('id').eq('medication_id', med);
  check('The earlier confirmation is still on record after the edit', (kept ?? []).length === 1);

  const { data: before } = await dave.db.from('notifications').select('id').eq('patient_id', tom.id);
  await tom.db.from('care_links').delete().match({ patient_id: tom.id, caregiver_id: dave.id });
  const [{ data: n }, { data: m }, { data: v }, { data: d }] = await Promise.all([
    dave.db.from('notifications').select('id').eq('patient_id', tom.id),
    dave.db.from('medications').select('id'),
    dave.db.from('medication_versions').select('id'),
    dave.db.from('dose_events').select('id'),
  ]);
  check('Removing a caregiver ends access and clears their alerts at once',
    [n, m, v, d].every((x) => (x ?? []).length === 0), `alerts ${before?.length ?? 0} → ${n?.length}, medicines ${m?.length}, history ${v?.length}, doses ${d?.length}`);
} catch (e) {
  result('Run completed', false, e.message);
} finally {
  for (const p of [eve, dave, tom]) {
    if (!p.id) continue;
    const { error } = await p.db.rpc('delete_my_account');
    check(`${p.name}'s test account deleted`, !error, error?.message);
  }
  save('server-results');
  process.exit(0);
}
