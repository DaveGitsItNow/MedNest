import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backoffMinutes, classify, summarize, MAX_ATTEMPTS } from './classify.ts';

test('push responses are classified', () => {
  assert.equal(classify(201), 'delivered');
  assert.equal(classify(undefined), 'retry');
  assert.equal(classify(429), 'retry');
  assert.equal(classify(503), 'retry');
  assert.equal(classify(410), 'failed');
  assert.equal(classify(404), 'failed');
  assert.equal(classify(400), 'failed');
});

test('transient failure then recovery', () => {
  assert.deepEqual(summarize(['retry'], 1), { finished: false, error: null });
  assert.equal(backoffMinutes(1), 2);
  assert.deepEqual(summarize(['delivered'], 2), { finished: true, error: null });
});

test('retries are bounded', () => {
  assert.deepEqual(summarize(['retry'], MAX_ATTEMPTS), { finished: true, error: `gave up after ${MAX_ATTEMPTS} tries` });
  assert.deepEqual(summarize(['delivered', 'retry'], MAX_ATTEMPTS), { finished: true, error: null });
});

test('no devices and refusals finish immediately', () => {
  assert.deepEqual(summarize([], 1), { finished: true, error: 'no devices' });
  assert.deepEqual(summarize(['failed'], 1), { finished: true, error: 'all devices refused' });
  assert.deepEqual(summarize(['delivered', 'retry'], 1), { finished: false, error: null });
});
