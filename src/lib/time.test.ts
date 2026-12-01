import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, daysOfSupply, existedAt, formatClock, needsMeridiem, parseClock, slotName, slotStatus, timeToMinutes, untilText, zonedNow } from './time.ts';

test('zonedNow uses the patient time zone, not the device', () => {
  const at = new Date('2026-11-30T02:30:00Z'); // 9:30 PM Nov 29 in New York, 6:30 PM in LA
  assert.deepEqual(zonedNow('America/New_York', at), { date: '2026-11-29', minutes: 21 * 60 + 30 });
  assert.deepEqual(zonedNow('America/Los_Angeles', at), { date: '2026-11-29', minutes: 18 * 60 + 30 });
  assert.deepEqual(zonedNow('Asia/Tokyo', at), { date: '2026-11-30', minutes: 11 * 60 + 30 });
});

test('zonedNow survives a bad zone', () => {
  assert.equal(zonedNow('Not/AZone', new Date('2026-01-01T00:00:00Z')).date, '2026-01-01');
});

test('addDays crosses months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('clock formatting and parsing', () => {
  assert.equal(formatClock(0), '12:00 AM');
  assert.equal(formatClock(8 * 60), '8:00 AM');
  assert.equal(formatClock(12 * 60 + 5), '12:05 PM');
  assert.equal(formatClock(21 * 60), '9:00 PM');
  assert.equal(timeToMinutes('18:00:00'), 1080);
  assert.equal(parseClock('8:30 pm'), 20 * 60 + 30);
  assert.equal(parseClock('12 am'), 0);
  assert.equal(parseClock('12:15 PM'), 12 * 60 + 15);
  assert.equal(parseClock('07:45'), 7 * 60 + 45);
  assert.equal(parseClock('25:00'), null);
  assert.equal(parseClock('13 pm'), null);
  assert.equal(parseClock('banana'), null);
});

test('slot names follow the familiar four times of day', () => {
  assert.equal(slotName(8 * 60), 'Morning');
  assert.equal(slotName(12 * 60), 'Midday');
  assert.equal(slotName(18 * 60), 'Evening');
  assert.equal(slotName(21 * 60), 'Bedtime');
});

test('slot status: later, due, missed, taken', () => {
  const today = { date: '2026-11-29', minutes: 8 * 60 + 30 };
  const base = { date: '2026-11-29', today, graceMinutes: 60, done: false };
  assert.equal(slotStatus({ ...base, slotMinutes: 9 * 60 }), 'later');
  assert.equal(slotStatus({ ...base, slotMinutes: 8 * 60 }), 'due');
  assert.equal(slotStatus({ ...base, slotMinutes: 7 * 60 }), 'missed');
  assert.equal(slotStatus({ ...base, slotMinutes: 7 * 60, done: true }), 'taken');
  assert.equal(slotStatus({ ...base, date: '2026-11-28', slotMinutes: 23 * 60 }), 'missed');
});

test('medicines added after a dose time do not count for it', () => {
  const created = '2026-11-29T15:00:00Z'; // 10:00 AM New York
  assert.equal(existedAt(created, 'America/New_York', '2026-11-29', 8 * 60), false);
  assert.equal(existedAt(created, 'America/New_York', '2026-11-29', 18 * 60), true);
  assert.equal(existedAt(created, 'America/New_York', '2026-11-30', 8 * 60), true);
  assert.equal(existedAt(created, 'America/New_York', '2026-11-28', 22 * 60), false);
});

test('days of supply counts units per dose and elapsed days', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  assert.equal(daysOfSupply({ quantity: 60, unitsPerDose: 1, dosesPerDay: 2, setAtIso: '2026-11-29T00:00:00Z', now }), 30);
  assert.equal(daysOfSupply({ quantity: 60, unitsPerDose: 2, dosesPerDay: 2, setAtIso: '2026-11-19T00:00:00Z', now }), 5);
  assert.equal(daysOfSupply({ quantity: 10, unitsPerDose: 1, dosesPerDay: 1, setAtIso: '2026-10-01T00:00:00Z', now }), 0);
  assert.equal(daysOfSupply({ quantity: null, unitsPerDose: 1, dosesPerDay: 1, setAtIso: null, now }), null);
});

test('ambiguous times ask for AM or PM', () => {
  assert.equal(needsMeridiem('1:23'), true);
  assert.equal(needsMeridiem('12:30'), true);
  assert.equal(needsMeridiem('1:23 am'), false);
  assert.equal(needsMeridiem('13:15'), false);
  assert.equal(needsMeridiem('0:30'), false);
});

test('time until the next dose reads naturally', () => {
  assert.equal(untilText(480, 525), 'in 45 min');
  assert.equal(untilText(480, 600), 'in 2 hr');
  assert.equal(untilText(480, 615), 'in 2 hr 15 min');
  assert.equal(untilText(480, 481), 'in a minute');
});
