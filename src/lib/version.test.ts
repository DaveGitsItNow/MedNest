// Run with: node --experimental-strip-types --test src/lib/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_VERSION } from './version.ts';

const root = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('the version testers see matches the app config and package.json', () => {
  assert.equal(APP_VERSION, '1.23');
  assert.match(root('app.config.ts'), new RegExp(`version: '${APP_VERSION}'`));
  assert.equal(JSON.parse(root('package.json')).version, `${APP_VERSION}.0`);
});
