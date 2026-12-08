import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS, PRODUCT_ID_RE, CAPS, productById, isProductId, capabilitiesOf } from '../src/core/billing/catalog.js';
import { PRICES } from '../src/core/wallet.js';

test('catalog is frozen and ids match the regex', () => {
  assert.ok(Object.isFrozen(PRODUCTS));
  assert.ok(PRODUCTS.length >= 2);
  const seen = new Set();
  for (const p of PRODUCTS) {
    assert.ok(Object.isFrozen(p) && Object.isFrozen(p.grants) && Object.isFrozen(p.preview));
    assert.match(p.id, PRODUCT_ID_RE);
    assert.equal(p.kind, 'permanent');
    assert.ok(p.grants.length > 0);
    assert.ok(p.preview.title && p.preview.blurb);
    assert.ok(!seen.has(p.id));
    seen.add(p.id);
  }
  assert.ok(isProductId('pack_supporter_01') && isProductId('pack_livery_01'));
});

test('no id or capability clashes with wallet PRICES; noads is ungranted', () => {
  const keys = new Set(Object.keys(PRICES));
  for (const p of PRODUCTS) {
    assert.ok(!keys.has(p.id));
    for (const c of p.grants) assert.ok(!keys.has(c) && c.startsWith('cap.'));
    assert.ok(!p.grants.includes(CAPS.NOADS));
  }
  assert.equal(CAPS.NOADS, 'cap.noads');
});

test('lookups reject junk', () => {
  for (const bad of [null, undefined, 5, {}, '', '__proto__', 'constructor', 'toString']) {
    assert.equal(isProductId(bad), false);
    assert.equal(productById(bad), null);
  }
  assert.equal(productById('pack_livery_01').id, 'pack_livery_01');
});

test('capabilitiesOf dedupes and ignores unknown ids', () => {
  const all = capabilitiesOf(['pack_supporter_01', 'pack_livery_01', 'pack_livery_01', 'nope']);
  const count = PRODUCTS.flatMap((p) => p.grants);
  assert.equal(all.size, new Set(count).size);
  assert.equal(capabilitiesOf(null).size, 0);
  assert.ok(capabilitiesOf(['pack_supporter_01']).has('cap.badge.supporter'));
});
