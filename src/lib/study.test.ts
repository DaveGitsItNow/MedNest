import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanChannel, cleanCode, inviteeChannel, newStudyId, OWN_MEDICINES_ENABLED, readStudy, setReal, startStudy, studyTasks } from './study.ts';

test('participant codes from the link are cleaned, odd ones dropped', () => {
  assert.equal(cleanCode(' p07 '), 'P07');
  assert.equal(cleanCode('FAM-12'), 'FAM-12');
  assert.equal(cleanCode('<script>'), null);
  assert.equal(cleanCode(''), null);
  assert.equal(cleanCode(undefined), null);
  assert.equal(cleanCode('X'.repeat(21)), null);
});

test('anonymous study IDs are readable and fit the database check', () => {
  let i = 0;
  const id = newStudyId(() => (i++ % 32) / 32);
  assert.match(id, /^S-[A-HJ-NP-Z2-9]{6}$/);
  assert.match(newStudyId(), /^[A-Za-z0-9-]{1,24}$/);
});

test('solo testers skip the family steps', () => {
  const facts = { hasFamily: false, testSent: false };
  const fam = studyTasks('patient', { solo: false, flags: {} }, facts).map((t) => t.key);
  const solo = studyTasks('patient', { solo: true, flags: {} }, facts).map((t) => t.key);
  assert.ok(fam.includes('family'));
  assert.ok(!solo.includes('family'));
  assert.deepEqual(solo, ['before', 'scan', 'typed', 'alerts', 'confirm', 'activity', 'after']);
  const cg = studyTasks('caregiver', { solo: true, flags: {} }, facts).map((t) => t.key);
  assert.deepEqual(cg, ['before', 'alerts', 'after']);
});

test('steps tick from what the app saw, or by hand', () => {
  const t = studyTasks('patient', { solo: false, flags: { before: true, 'manual:typed': true } }, { hasFamily: true, testSent: true });
  const done = Object.fromEntries(t.map((x) => [x.key, x.done]));
  assert.deepEqual(done, { before: true, scan: false, typed: true, family: true, alerts: true, confirm: false, missed: false, reminder_received: false, late_confirm: false, activity: false, after: false });
});

test('scan steps point to practice labels unless the tester opted into real medicines', () => {
  const facts = { hasFamily: false, testSent: false };
  const off = studyTasks('patient', { solo: true, flags: {} }, facts).find((t) => t.key === 'scan')!;
  const on = studyTasks('patient', { solo: true, real: true, flags: {} }, facts).find((t) => t.key === 'scan')!;
  assert.match(off.sub, /practice label/i);
  assert.doesNotMatch(off.sub, /own bottle/i);
  assert.match(on.sub, /own bottle/i);
});

test('a channel in the link prefixes a private ID, so many people can share one link', () => {
  assert.equal(cleanChannel(' josie '), 'JOSIE');
  assert.equal(cleanChannel('S'), null);
  assert.equal(cleanChannel('has-dash'), null);
  assert.equal(cleanChannel('NINECHARS'), null);
  const a = newStudyId(Math.random, 'JOSIE');
  assert.match(a, /^JOSIE-[A-HJ-NP-Z2-9]{6}$/);
  assert.match(a, /^[A-Za-z0-9-]{1,24}$/);
  assert.notEqual(a, newStudyId(Math.random, 'JOSIE'));
});

test('the missed-dose sequence is in the task lists, in order, and needs a family member', () => {
  const facts = { hasFamily: true, testSent: true };
  const patient = studyTasks('patient', { solo: false, flags: {} }, facts).map((t) => t.key);
  assert.deepEqual(patient.slice(patient.indexOf('confirm'), patient.indexOf('activity')), ['confirm', 'missed', 'reminder_received', 'late_confirm']);
  const cg = studyTasks('caregiver', { solo: false, flags: {} }, facts).map((t) => t.key);
  assert.deepEqual(cg.slice(cg.indexOf('family_edit'), cg.indexOf('activity')), ['family_edit', 'missed_alert', 'reminder_sent', 'late_seen']);
  for (const role of ['patient', 'caregiver'] as const) {
    const solo = studyTasks(role, { solo: true, flags: {} }, facts).map((t) => t.key);
    for (const k of ['missed', 'reminder_received', 'late_confirm', 'missed_alert', 'reminder_sent', 'late_seen']) assert.ok(!solo.includes(k), `${k} is skipped when testing alone`);
  }
});

test('each step of the sequence ticks from what the app saw', () => {
  const facts = { hasFamily: true, testSent: true };
  const p = studyTasks('patient', { solo: false, flags: { missed: true, reminder_received: true, late_confirm: true } }, facts);
  assert.deepEqual(p.filter((t) => ['missed', 'reminder_received', 'late_confirm'].includes(t.key)).map((t) => t.done), [true, true, true]);
  const c = studyTasks('caregiver', { solo: false, flags: { missed_alert: true, reminder_sent: true } }, facts);
  assert.deepEqual(c.filter((t) => ['missed_alert', 'reminder_sent', 'late_seen'].includes(t.key)).map((t) => t.done), [true, true, false]);
});

test('entering real medicines is switched off for this beta, even if a phone has it saved as on', () => {
  assert.equal(OWN_MEDICINES_ENABLED, false);
  const mem = new Map<string, string>();
  (globalThis as any).window = { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) } };
  try {
    startStudy('E2E-T1');
    setReal(true);
    assert.equal(readStudy()!.real, false);
    mem.set('mednest-study', JSON.stringify({ id: 'E2E-T1', joinedAt: 'x', solo: false, real: true, ended: false, flags: {} }));
    assert.equal(readStudy()!.real, false);
  } finally {
    delete (globalThis as any).window;
  }
});

test('the quick path is short, ends with the survey, and leaves the missed-dose steps optional', () => {
  const facts = { hasFamily: true, testSent: true };
  const core = (role: 'patient' | 'caregiver', solo: boolean) =>
    studyTasks(role, { solo, flags: {} }, facts).filter((t) => t.core).map((t) => t.key);
  assert.deepEqual(core('patient', false), ['before', 'scan', 'family', 'alerts', 'confirm', 'after']);
  assert.deepEqual(core('patient', true), ['before', 'scan', 'alerts', 'confirm', 'after']);
  assert.deepEqual(core('caregiver', false), ['before', 'family', 'alerts', 'scan', 'after']);
  for (const role of ['patient', 'caregiver'] as const) {
    for (const solo of [false, true]) {
      const all = studyTasks(role, { solo, flags: {} }, facts);
      assert.ok(all.filter((t) => t.core).length <= 6, 'the quick path stays at six steps or fewer');
      assert.ok(all.find((t) => t.key === 'after')!.core, 'the survey is on the quick path');
      for (const k of ['missed', 'reminder_received', 'late_confirm', 'missed_alert', 'reminder_sent', 'late_seen', 'activity']) {
        assert.ok(!all.find((t) => t.key === k)?.core, `${k} is an optional extra`);
      }
    }
  }
});

test('an invited family member inherits the inviter’s recruiting channel; test accounts stay test accounts', () => {
  assert.equal(inviteeChannel('JOSIE-ABC234'), 'JOSIE');
  assert.equal(inviteeChannel('S-ABC234'), null);
  assert.equal(inviteeChannel('P07'), null);
  assert.equal(inviteeChannel('E2E-DAVE-REVIEW'), 'E2E');
  assert.equal(inviteeChannel('E2E-ABC234'), 'E2E');
  assert.equal(inviteeChannel(null), null);
  assert.ok(cleanChannel(inviteeChannel('JOSIE-ABC234')) === 'JOSIE' && cleanChannel(inviteeChannel('E2E-X')) === 'E2E', 'inherited channels pass the link check');
});
