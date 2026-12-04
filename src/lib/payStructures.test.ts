// Run with: node --experimental-strip-types --test src/lib/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { togglePayStructure } from './payStructures.ts';

test('any ways of paying can be combined, and tapping again removes one', () => {
  let s = togglePayStructure([], 'individual');
  s = togglePayStructure(s, 'household');
  assert.deepEqual(s, ['individual', 'household']);
  assert.deepEqual(togglePayStructure(s, 'individual'), ['household']);
});

test('"only if it is free" replaces the others, and any other choice replaces it', () => {
  assert.deepEqual(togglePayStructure(['individual', 'organization'], 'free_only'), ['free_only']);
  assert.deepEqual(togglePayStructure(['free_only'], 'household'), ['household']);
  assert.deepEqual(togglePayStructure(['free_only'], 'free_only'), []);
});
