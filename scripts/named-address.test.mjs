import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { NAMED_ADDRESSES, namedAddressPage } from './named-address.mjs';

// Runs the page's own script with a pretend browser and returns where it sends the visitor.
function opens(base, search, hash = '') {
  const html = namedAddressPage(base);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const link = { href: '' };
  const where = [];
  vm.runInNewContext(script, {
    location: { search, hash, replace: (u) => where.push(u) },
    document: { getElementById: (id) => (id === 'go' ? link : null) },
  });
  return { where, link: link.href };
}

test('the named address opens the start page and keeps the channel', () => {
  const r = opens('/MedNest', '?c=ABC');
  assert.deepEqual(r.where, ['/MedNest/start?c=ABC']);
  assert.equal(r.link, '/MedNest/start?c=ABC');
});

test('the named address keeps a personal code and anything after #', () => {
  assert.deepEqual(opens('/MedNest', '?p=E2E-X', '#a').where, ['/MedNest/start?p=E2E-X#a']);
});

test('the named address works with no extras', () => {
  assert.deepEqual(opens('/MedNest', '').where, ['/MedNest/start']);
});

test('the page shows a tap link when scripts are off, and is hidden from search', () => {
  const html = namedAddressPage('/MedNest');
  assert.match(html, /<a id="go" href="\/MedNest\/start">/);
  assert.match(html, /name="robots" content="noindex"/);
});

test('both spellings of the name exist', () => {
  assert.deepEqual(NAMED_ADDRESSES, ['Beta_v01.23', 'beta_v01.23']);
});
