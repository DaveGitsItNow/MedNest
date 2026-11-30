import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeTitle, describeChanges } from './changes.ts';
import type { MedicationVersion } from './types.ts';

let id = 0;
const v = (p: Partial<MedicationVersion>): MedicationVersion => ({
  id: ++id,
  medication_id: 'm1',
  patient_id: 'p1',
  effective_from: '2026-11-28T12:00:00Z',
  name: 'Testamol',
  strength: '10 mg',
  instructions: null,
  dose_times: ['08:00:00'],
  units_per_dose: 1,
  active: true,
  changed_by: 'u-tom',
  changed_by_name: 'Tom',
  change: 'created',
  ...p,
});

test('add, edit and remove read as before → after, newest first', () => {
  const list = describeChanges([
    v({}),
    v({ effective_from: '2026-11-29T12:00:00Z', dose_times: ['08:00:00', '20:00:00'], strength: '20 mg', units_per_dose: 2, change: 'edited' }),
    v({ effective_from: '2026-11-30T12:00:00Z', dose_times: ['08:00:00', '20:00:00'], strength: '20 mg', units_per_dose: 2, active: false, change: 'removed' }),
  ]);
  assert.deepEqual(list.map((c) => c.kind), ['removed', 'changed', 'added']);
  assert.deepEqual(list[1].details, ['Strength: 10 mg → 20 mg', 'Times: 8:00 AM → 8:00 AM, 8:00 PM', 'Amount: 1 per dose → 2 per dose']);
  assert.equal(changeTitle(list[0]), 'Testamol removed');
  assert.equal(list[2].by, 'Tom');
});

test('medicines from before history began are not given an invented past', () => {
  const list = describeChanges([
    v({ change: 'recorded', changed_by_name: null }),
    v({ effective_from: '2026-11-30T12:00:00Z', name: 'Testamol XR', change: 'edited' }),
  ]);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].details, ['Name: Testamol → Testamol XR']);
});
