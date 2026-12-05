// Fixtures are real Tesseract output from rendered labels: clean, phone-photo-like
// (slight blur, tilt, noise, then the app's preprocessing) and poor (heavy blur).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareToReading, fieldsRead, linesFromTsv, pickFuller, readLabel, unclearFields } from './label.ts';

const read = (f: string) => readLabel(linesFromTsv(readFileSync(new URL(`./fixtures/${f}.tsv`, import.meta.url), 'utf8')));

test('pharmacy label, clean', () => {
  const r = read('rx1-clean');
  assert.equal(r.kind, 'prescription');
  assert.equal(r.name.value, 'Lisinopril');
  assert.equal(r.name.status, 'found');
  assert.equal(r.strength.value, '10 mg');
  assert.equal(r.directions.value, 'Take 1 tablet by mouth once daily in the morning');
  assert.equal(r.unitsPerDose.value, 1);
  assert.equal(r.timesPerDay.value, 1);
  assert.deepEqual(r.doseTimes.value, ['08:00:00']);
  assert.equal(r.doseTimes.status, 'check'); // a suggestion, never final
  assert.equal(r.quantity.value, 30);
});

test('pharmacy label, blurry photo: still reads, flags what is unclear', () => {
  const r = read('rx1-blurry');
  assert.equal(r.name.value, 'Lisinopril');
  assert.equal(r.strength.value, '10 mg');
  assert.equal(r.timesPerDay.value, 1);
  assert.ok(r.directions.value?.toLowerCase().startsWith('take 1 tablet by mouth once'));
});

test('mixed-case pharmacy label with salt name', () => {
  const r = read('rx2-photo');
  assert.equal(r.name.value, 'Metformin HCl');
  assert.equal(r.strength.value, '500 mg');
  assert.equal(r.timesPerDay.value, 2);
  assert.deepEqual(r.doseTimes.value, ['08:00:00', '20:00:00']);
  assert.equal(r.quantity.value, 60);
  assert.match(r.directions.value ?? '', /with meals/);
});

test('supplement: name above the strength, count on the front', () => {
  const r = read('supp1-photo');
  assert.equal(r.kind, 'supplement');
  assert.equal(r.name.value, 'Vitamin D3');
  assert.equal(r.strength.value, '25 mcg (1,000 IU)');
  assert.equal(r.unitsPerDose.value, 1);
  assert.equal(r.timesPerDay.value, 1);
  assert.equal(r.quantity.value, 90);
});

test('supplement with bedtime directions', () => {
  const r = read('supp2-photo');
  assert.equal(r.name.value, 'Magnesium Glycinate');
  assert.equal(r.strength.value, '400 mg');
  assert.equal(r.unitsPerDose.value, 2);
  assert.deepEqual(r.doseTimes.value, ['21:00:00']);
  assert.equal(r.quantity.value, 120);
});

test('poor photo: reads what it can, flags the rest instead of guessing', () => {
  const r = read('supp2-poor');
  assert.equal(r.name.value, 'Magnesium Glycinate');
  assert.notEqual(r.strength.status, 'found');
  assert.equal(r.unitsPerDose.status, 'missing');
  assert.equal(r.timesPerDay.status, 'missing');
});

test('practice label', () => {
  const r = read('practice-photo');
  assert.equal(r.name.value, 'Testamol');
  assert.equal(r.strength.value, '20 mg');
  assert.equal(r.timesPerDay.value, 2);
});

test('directions phrases', () => {
  const lines = (t: string) => t.split('\n').map((text) => ({ text, conf: 95, height: 20 }));
  assert.equal(readLabel(lines('Ibuprofen 200 mg\nTake 2 tablets every 6 hours as needed for pain')).timesPerDay.status, 'missing');
  assert.ok(readLabel(lines('Ibuprofen 200 mg\nTake 2 tablets every 6 hours as needed for pain')).asNeeded);
  assert.ok(readLabel(lines('Alendronate 70 mg\nTake 1 tablet once a week')).notDaily);
  assert.equal(readLabel(lines('Amoxicillin 500 mg\nTake one capsule three times daily')).unitsPerDose.value, 1);
  assert.equal(readLabel(lines('Amoxicillin 500 mg\nTake one capsule three times daily')).timesPerDay.value, 3);
  assert.equal(readLabel(lines('Nothing useful here')).name.status, 'check');
  assert.equal(readLabel([]).name.status, 'missing');
});

test('accuracy measure: which fields people kept or corrected', () => {
  const r = read('rx1-clean');
  const c = compareToReading(r, { name: 'Lisinopril', strength: '20 mg', instructions: r.directions.value!, unitsPerDose: 1, doseTimes: ['08:00:00'] });
  assert.deepEqual(c, { name: 'kept', strength: 'corrected', directions: 'kept', units: 'kept', times: 'kept' });
});

test('unclearFields lists what the person must double-check before saving a scan', () => {
  const clean = read('rx1-clean');
  assert.deepEqual(unclearFields({ ...clean, name: { value: 'Testamol', status: 'found' }, unitsPerDose: { value: 1, status: 'found' },
    strength: { value: '20 mg', status: 'found' }, directions: { value: 'Take 1 tablet', status: 'found' } }), []);
  const poor = read('supp2-poor');
  const flagged = unclearFields(poor);
  assert.ok(flagged.includes('how many at each dose'), 'a dose count that was not read is flagged');
  assert.deepEqual(
    unclearFields({ ...clean, name: { value: 'X', status: 'found' }, unitsPerDose: { value: 1, status: 'found' },
      strength: { value: '2O mg', status: 'check' }, directions: { value: 'Take 1', status: 'check' } }),
    ['strength', 'directions'],
    'a partly read strength or directions is flagged',
  );
  // a strength or directions that is simply absent is optional on the form, so it is not nagged about
  assert.deepEqual(
    unclearFields({ ...clean, name: { value: 'X', status: 'found' }, unitsPerDose: { value: 1, status: 'found' },
      strength: { value: null, status: 'missing' }, directions: { value: null, status: 'missing' } }),
    [],
  );
});

const tsvOf = (f: string) => readFileSync(new URL(`./fixtures/${f}.tsv`, import.meta.url), 'utf8');

test('vitamin practice label: the auto layout keeps the big product name that single-block reading drops', () => {
  const auto = readLabel(linesFromTsv(tsvOf('practice-vitamin-auto')));
  assert.equal(auto.name.value, 'Mockavit D');
  assert.equal(auto.strength.value, '25 mcg (1,000 IU)');
  assert.equal(fieldsRead(auto), 4);
  // single-block reading of the same picture takes the small brand line as the name: why the app reads with auto layout first
  assert.equal(readLabel(linesFromTsv(tsvOf('practice-vitamin-block'))).name.value, 'Practice Nutrition');
});

test('second reading is used only when it finds more of the four details', () => {
  // a complete first reading stays, even if the second is also complete
  assert.equal(pickFuller(tsvOf('practice-vitamin-auto'), tsvOf('practice-vitamin-block')), tsvOf('practice-vitamin-auto'));
  // a tilted photo the auto layout cannot read: the single-block reading is kept
  assert.equal(fieldsRead(readLabel(linesFromTsv(tsvOf('practice-tilted-auto')))), 0);
  assert.equal(pickFuller(tsvOf('practice-tilted-auto'), tsvOf('practice-tilted-block')), tsvOf('practice-tilted-block'));
});

test('strength with "IU" misread as "IV": corrected, but the person is asked to check it', () => {
  const lines = (rows: string[]) => rows.map((text) => ({ text, conf: 95, height: 40 }));
  const rows = (unit: string) => ['MEDNEST PRACTICE LABEL - NOT A REAL MEDICINE', 'PRACTICE NUTRITION', 'Mockavit D', `25 mcg (1,000 ${unit})`, '90 Softgels', 'Suggested use: Take 1 softgel daily with a meal.'];
  const clean = readLabel(lines(rows('IU')));
  assert.equal(clean.name.value, 'Mockavit D');
  assert.equal(clean.strength.value, '25 mcg (1,000 IU)');
  assert.equal(clean.strength.status, 'found');
  for (const bad of ['IV', 'lU', '1U']) {
    const r = readLabel(lines(rows(bad)));
    assert.equal(r.strength.value, '25 mcg (1,000 IU)', bad);
    assert.equal(r.strength.status, 'check', bad);
  }
});
