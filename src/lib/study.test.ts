import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanChannel, cleanCode, newStudyId, studyTasks } from './study.ts';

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
  assert.deepEqual(done, { before: true, scan: false, typed: true, family: true, alerts: true, confirm: false, activity: false, after: false });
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
