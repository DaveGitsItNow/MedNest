import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildActivity } from './activity.ts';
import type { AuditEntry, MedicationVersion } from './types.ts';

const version: MedicationVersion = {
  id: 1, medication_id: 'm1', patient_id: 'p1', effective_from: '2026-11-30T09:00:00Z', name: 'Testamol', strength: null,
  instructions: null, dose_times: ['08:00:00'], units_per_dose: 1, active: true, changed_by: 'u-dave', changed_by_name: 'Dave', change: 'created',
};
let n = 0;
const audit = (action: string, detail: Record<string, unknown>, actor = 'u-tom', name: string | null = 'Tom', at = `2026-11-30T1${n}:00:00Z`): AuditEntry => ({
  id: ++n, at, actor_id: actor, actor_name: name, patient_id: 'p1', action, detail,
});

test('every kind of change reads with who and what, newest first', () => {
  const list = buildActivity(
    [version],
    [
      audit('dose_events.insert', { medication_id: 'm1', date: '2026-11-30', time: '08:00:00' }),
      audit('dose_events.delete', { medication_id: 'm1', date: '2026-11-30', time: '08:00:00' }, 'u-dave', 'Dave'),
      audit('medications.refill', { medication_id: 'm1', medication_name: 'Testamol', quantity: 30 }),
      audit('care_links.update', { caregiver_id: 'u-dave', caregiver_name: 'Dave', status: 'active', receives_alerts: true, can_manage_meds: false,
        was: { status: 'pending', receives_alerts: false, can_manage_meds: false } }),
      audit('care_links.delete', { caregiver_id: 'u-dave', caregiver_name: 'Dave' }, 'u-dave', 'Dave'),
      audit('medications.update', { medication_id: 'm1' }),
    ],
    'u-tom',
  );
  assert.deepEqual(
    list.map((e) => `${e.text} · ${e.who}`),
    [
      'Dave left the circle · Dave',
      'Dave approved · you',
      'Testamol refilled · you',
      'Testamol confirmation undone · Dave',
      'Testamol confirmed · you',
      'Testamol added · Dave',
    ],
  );
  assert.deepEqual(list[1].details, ['Missed-dose alerts: off → on']);
  assert.deepEqual(list[4].details, ['8:00 AM dose on 2026-11-30']);
});

test('entries from before names were kept fall back to the circle, then "someone"', () => {
  const list = buildActivity([], [audit('dose_events.insert', { medication_id: 'x' }, 'u-mike', null), audit('dose_events.insert', {}, 'u-gone', null)], 'u-tom', { 'u-mike': 'Mike' });
  assert.deepEqual(list.map((e) => e.who).sort(), ['Mike', 'someone']);
});
