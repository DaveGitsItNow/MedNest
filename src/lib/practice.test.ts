import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateCheck } from './practice.ts';

test('simulated findings only ever involve practice medicines', () => {
  const r = simulateCheck(['Testamol (fictional)', 'Placebrin', 'Lisinopril', 'Fauxprofen']);
  assert.deepEqual(r.findings.map((f) => f.severity), ['Major', 'Moderate']);
  assert.deepEqual(r.notChecked, ['Lisinopril']); // a real medicine is never "checked" by the simulation
});

test('real medicines alone get no simulated result at all', () => {
  const r = simulateCheck(['Warfarin', 'Aspirin']);
  assert.equal(r.findings.length, 0);
  assert.equal(r.practice.length, 0);
  assert.deepEqual(r.notChecked, ['Warfarin', 'Aspirin']);
});

test('a supplement example', () => {
  assert.equal(simulateCheck(['Imaginesium', 'Dummycillin']).findings[0].severity, 'Minor');
});
