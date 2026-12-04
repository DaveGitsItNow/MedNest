// Run with: node --experimental-strip-types --test src/lib/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkZip, zipDigits } from './zip.ts';

test('a ZIP code is five digits or blank, and a leading zero is kept', () => {
  assert.equal(checkZip('97201'), '97201');
  assert.equal(checkZip(' 02134 '), '02134');
  assert.equal(checkZip(''), null);
  assert.equal(checkZip('   '), null);
  assert.equal(checkZip('9720'), 'bad');
});

test('typing keeps only the first five digits', () => {
  assert.equal(zipDigits('97201-1234'), '97201');
  assert.equal(zipDigits('9a7b2c0d1'), '97201');
  assert.equal(zipDigits('abc'), '');
});
