import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDay, nextSlot, scheduledOn, zoneCity, zoneName, type SlotView } from './day.ts';
import type { DoseEvent, MedicationVersion } from './types.ts';

const tz = 'America/New_York';
const patient = { timezone: tz, grace_minutes: 60 };
let id = 0;
const v = (p: Partial<MedicationVersion>): MedicationVersion => ({
  id: ++id,
  medication_id: 'm1',
  patient_id: 'p1',
  effective_from: '2026-11-01T12:00:00Z',
  name: 'Testamol',
  strength: '10 mg',
  instructions: null,
  dose_times: ['08:00:00'],
  units_per_dose: 1,
  active: true,
  changed_by: null,
  changed_by_name: null,
  change: 'created',
  ...p,
});
const ev = (p: Partial<DoseEvent>): DoseEvent => ({
  id: 'e' + ++id,
  patient_id: 'p1',
  medication_id: 'm1',
  scheduled_date: '2026-11-28',
  scheduled_time: '08:00:00',
  status: 'taken',
  recorded_at: '2026-11-28T13:05:00Z',
  recorded_by: 'u-tom',
  recorded_by_name: 'Tom',
  ...p,
});

test('editing the time today leaves yesterday as it was', () => {
  const versions = [
    v({}),
    v({ effective_from: '2026-11-29T15:00:00Z', dose_times: ['20:00:00'], strength: '20 mg', change: 'edited' }), // 10 AM NY Nov 29
  ];
  const y = scheduledOn('2026-11-28', versions, tz);
  assert.deepEqual(y.map((s) => [s.time, s.med.strength]), [['08:00:00', '10 mg']]);
  const t = scheduledOn('2026-11-29', versions, tz);
  // 8:00 today was before the 10 AM edit, so it still belongs to the old schedule; 8 PM is new.
  assert.deepEqual(t.map((s) => [s.time, s.med.strength]), [['08:00:00', '10 mg'], ['20:00:00', '20 mg']]);
  assert.deepEqual(scheduledOn('2026-11-30', versions, tz).map((s) => s.time), ['20:00:00']);
});

test('removing a medicine stops future doses but keeps past ones and their confirmations', () => {
  const versions = [v({}), v({ effective_from: '2026-11-29T15:00:00Z', active: false, change: 'removed' })];
  const now = { date: '2026-11-30', minutes: 9 * 60 };
  const past = buildDay('2026-11-28', versions, [ev({})], patient, now);
  assert.equal(past.length, 1);
  assert.equal(past[0].status, 'taken');
  assert.equal(past[0].recordedByName, 'Tom');
  assert.equal(buildDay('2026-11-30', versions, [], patient, now).length, 0);
});

test('a medicine added after a dose time does not have that dose', () => {
  const versions = [v({ effective_from: '2026-11-29T13:30:30Z' })]; // 8:30:30 AM NY
  assert.equal(scheduledOn('2026-11-29', versions, tz).length, 0);
  assert.equal(scheduledOn('2026-11-30', versions, tz).length, 1);
});

test('the same minute with seconds rounds the way the server does', () => {
  // Added at 8:00:30 AM: the 8:00:00 dose was before it, so it is not scheduled.
  assert.equal(scheduledOn('2026-11-29', [v({ effective_from: '2026-11-29T13:00:30Z' })], tz).length, 0);
  // Added at exactly 8:00:00: the dose counts.
  assert.equal(scheduledOn('2026-11-29', [v({ effective_from: '2026-11-29T13:00:00Z' })], tz).length, 1);
});

test('partial confirmation and attribution', () => {
  const versions = [v({}), v({ medication_id: 'm2', name: 'Placebrin' })];
  const now = { date: '2026-11-28', minutes: 8 * 60 + 30 };
  const one = buildDay('2026-11-28', versions, [ev({ medication_id: 'm2', recorded_by_name: 'Dave' })], patient, now);
  assert.equal(one[0].status, 'due');
  assert.equal(one[0].meds.filter((r) => r.event).length, 1);
  const both = buildDay('2026-11-28', versions, [ev({}), ev({ medication_id: 'm2', recorded_by_name: 'Dave', recorded_at: '2026-11-28T13:10:00Z' })], patient, now);
  assert.equal(both[0].status, 'taken');
  assert.equal(both[0].recordedByName, 'Dave');
});

test('patient-local midnight: Tampa patient, Burbank viewer', () => {
  // 11:30 PM Tampa on Nov 29 is 8:30 PM in Burbank; the dose belongs to Tampa's Nov 29.
  const tampa = 'America/New_York';
  const versions = [v({ dose_times: ['23:30:00'] })];
  const s = scheduledOn('2026-11-29', versions, tampa);
  assert.equal(s.length, 1);
  assert.equal(zoneName(tampa), 'Eastern Time'); // not "New York" for someone in Tampa
  assert.equal(zoneName('America/Los_Angeles'), 'Pacific Time');
  assert.equal(zoneName('UTC'), 'UTC time');
  assert.equal(zoneCity('America/Los_Angeles'), 'Los Angeles');
});

test('a confirmed dose stays visible if the time is changed afterwards', () => {
  // Confirmed the 8:00 dose early at 7:50, then moved the medicine to 8 PM at 7:55: 8:00 is no longer on the schedule.
  const versions = [
    v({ effective_from: '2026-11-28T12:00:00Z' }),
    v({ effective_from: '2026-11-29T12:55:00Z', dose_times: ['20:00:00'], change: 'edited' }),
  ];
  const now = { date: '2026-11-29', minutes: 8 * 60 + 30 };
  const day = buildDay('2026-11-29', versions, [ev({ scheduled_date: '2026-11-29', recorded_at: '2026-11-29T12:50:00Z' })], patient, now);
  assert.deepEqual(day.map((s) => [s.time, s.status]), [['08:00:00', 'taken'], ['20:00:00', 'later']]);
  assert.equal(day[0].meds[0].med.name, 'Testamol');
});

test('next dose: the one due now, else the next one later, never an earlier missed one', () => {
  const at = (minutes: number, status: SlotView['status']): SlotView => ({
    date: '2026-12-04', time: '', minutes, status, meds: [], takenAt: null, recordedBy: null, recordedByName: null,
  });
  assert.equal(nextSlot([at(480, 'missed'), at(780, 'due'), at(1260, 'later')])?.minutes, 780);
  assert.equal(nextSlot([at(480, 'missed'), at(780, 'taken'), at(1260, 'later')])?.minutes, 1260);
  assert.equal(nextSlot([at(480, 'taken'), at(1260, 'taken')]), null);
  assert.equal(nextSlot([]), null);
});
