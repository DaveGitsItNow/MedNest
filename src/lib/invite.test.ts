import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanCode } from './invite.ts';

test('typed codes are cleaned only when sent', () => {
  assert.equal(cleanCode('abcd2345'), 'ABCD2345');
  assert.equal(cleanCode(' ABCD-2345 '), 'ABCD2345');
  assert.equal(cleanCode('abcd 2345'), 'ABCD2345');
  assert.equal(cleanCode(''), '');
  assert.equal(cleanCode('ABC'), 'ABC'); // too short: left for the length check to explain
});

test('pasted messages and links work', () => {
  assert.equal(cleanCode('Join my MedNest family circle. Code: abcd2345'), 'ABCD2345');
  assert.equal(cleanCode('https://davegitsitnow.github.io/MedNest/join?code=WXYZ6789'), 'WXYZ6789');
  assert.equal(cleanCode('Join me\nhttps://x.test/MedNest/join?code=wxyz6789&utm=1'), 'WXYZ6789');
});
