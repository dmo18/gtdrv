import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRng } from '../src/core/rng.js';
import {
  ENT_KEY, INSTALL_KEY, emptyEntitlements, sanitizeRecord, sanitizeEntitlements,
  loadEntitlements, saveEntitlements, ownedProducts, upsertRecord, validInstallId, newInstallId,
} from '../src/core/billing/entitlements.js';

const INST = 'a'.repeat(32);
const H1 = '1'.repeat(64);
const H2 = '2'.repeat(64);
const SIG = 'A'.repeat(86);
const rec = (o = {}) => ({
  v: 1, store: 'play', product: 'pack_supporter_01', installId: INST, tokenHash: H1,
  state: 'owned', issuedAt: 1000, keyId: 'dev-1', sig: SIG, ...o,
});
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('keys and empty value', () => {
  assert.equal(ENT_KEY, 'ent.v1');
  assert.equal(INSTALL_KEY, 'ent.install');
  assert.deepEqual(emptyEntitlements(), { v: 1, records: [] });
});

test('sanitizeRecord accepts a good record and rebuilds it', () => {
  const r = sanitizeRecord({ ...rec(), extra: 1 });
  assert.deepEqual(r, rec());
  assert.deepEqual(Object.keys(r), ['v', 'store', 'product', 'installId', 'tokenHash', 'state', 'issuedAt', 'keyId', 'sig']);
});

test('sanitizeRecord rejects each bad field', () => {
  const bads = [
    { v: 2 }, { store: 'apple' }, { product: 'nope' }, { installId: 'A'.repeat(32) }, { tokenHash: 'g'.repeat(64) },
    { state: 'pending' }, { issuedAt: 1.5 }, { issuedAt: -1 }, { issuedAt: 1e14 + 1 }, { issuedAt: '5' }, { issuedAt: NaN },
    { keyId: 'BAD' }, { keyId: '' }, { sig: 'A'.repeat(85) }, { sig: '+'.repeat(86) },
  ];
  for (const b of bads) assert.equal(sanitizeRecord(rec(b)), null, JSON.stringify(b));
  for (const x of [null, undefined, 3, 'x', [], [rec()]]) assert.equal(sanitizeRecord(x), null);
});

test('inherited properties are not read', () => {
  const proto = rec();
  assert.equal(sanitizeRecord(Object.create(proto)), null);
});

test('JSON string input, oversize and bad JSON', () => {
  const s = JSON.stringify({ v: 1, records: [rec()] });
  assert.equal(sanitizeEntitlements(s).records.length, 1);
  assert.deepEqual(sanitizeEntitlements('{nope'), emptyEntitlements());
  assert.deepEqual(sanitizeEntitlements(s + ' '.repeat(70000)), emptyEntitlements());
  for (const x of [null, 5, [], 'null', '[]', '{"records":5}']) assert.deepEqual(sanitizeEntitlements(x), emptyEntitlements());
});

test('record count is capped at 64 scanned', () => {
  const records = [];
  for (let i = 0; i < 200; i++) records.push(rec({ tokenHash: i.toString(16).padStart(64, '0') }));
  assert.equal(sanitizeEntitlements({ records }).records.length, 64);
  const junk = Array(64).fill(null).concat([rec()]);
  assert.equal(sanitizeEntitlements({ records: junk }).records.length, 0);
});

test('prototype pollution attempt does nothing', () => {
  const s = '{"__proto__":{"polluted":1},"records":[{"__proto__":{"v":1},"constructor":{"prototype":{"p":1}}}]}';
  const out = sanitizeEntitlements(s);
  assert.deepEqual(out, emptyEntitlements());
  assert.equal({}.polluted, undefined);
  const evil = JSON.parse('{"records":[{"v":1,"store":"play","product":"pack_livery_01","installId":"' + INST + '","tokenHash":"' + H1 + '","state":"owned","issuedAt":1,"keyId":"k","sig":"' + SIG + '","__proto__":{"state":"revoked"}}]}');
  const r = sanitizeEntitlements(evil).records[0];
  assert.equal(r.state, 'owned');
  assert.equal(Object.getPrototypeOf(r), Object.prototype);
});

test('dedupe by tokenHash+product; revoked wins in either order', () => {
  for (const order of [['owned', 'revoked'], ['revoked', 'owned']]) {
    const e = sanitizeEntitlements({ records: order.map((state) => rec({ state })) });
    assert.equal(e.records.length, 1);
    assert.equal(e.records[0].state, 'revoked');
  }
  const e = sanitizeEntitlements({ records: [rec(), rec(), rec({ tokenHash: H2 }), rec({ product: 'pack_livery_01' })] });
  assert.equal(e.records.length, 3);
});

test('ownedProducts honours installId and revocation', () => {
  const other = 'b'.repeat(32);
  const ent = { v: 1, records: [rec(), rec({ product: 'pack_livery_01', installId: other }), rec({ tokenHash: H2, product: 'pack_livery_01' })] };
  assert.deepEqual(ownedProducts(ent, INST).sort(), ['pack_livery_01', 'pack_supporter_01']);
  assert.deepEqual(ownedProducts(ent, other), ['pack_livery_01']);
  assert.deepEqual(ownedProducts(ent, 'bad'), []);
  ent.records.push(rec({ state: 'revoked', installId: other }));
  assert.deepEqual(ownedProducts(ent, INST), ['pack_livery_01']);
  assert.deepEqual(ownedProducts(null, INST), []);
});

test('upsertRecord is idempotent and never downgrades revoked', () => {
  const ent = emptyEntitlements();
  assert.equal(upsertRecord(ent, rec()), true);
  assert.equal(upsertRecord(ent, rec()), false);
  assert.equal(upsertRecord(ent, rec({ issuedAt: 5 })), false);
  assert.equal(upsertRecord(ent, rec({ state: 'revoked', issuedAt: 2000 })), true);
  assert.equal(upsertRecord(ent, rec({ state: 'revoked', issuedAt: 2000 })), false);
  assert.equal(upsertRecord(ent, rec({ issuedAt: 9999 })), false);
  assert.equal(ent.records.length, 1);
  assert.equal(ent.records[0].state, 'revoked');
  assert.equal(upsertRecord(ent, { junk: 1 }), false);
  assert.equal(upsertRecord(null, rec()), false);
});

test('install id helpers', () => {
  const b = new Uint8Array(16); b[0] = 1; b[15] = 255;
  const id = newInstallId(b);
  assert.equal(id, '01' + '00'.repeat(14) + 'ff');
  assert.ok(validInstallId(id));
  assert.equal(newInstallId(new Uint8Array(15)), '');
  assert.equal(newInstallId(null), '');
  for (const bad of [null, 5, 'A'.repeat(32), 'a'.repeat(31), 'a'.repeat(33)]) assert.equal(validInstallId(bad), false);
});

test('load and save round trip; throwing or missing storage never throws', () => {
  const st = memStore();
  assert.deepEqual(loadEntitlements(st), emptyEntitlements());
  const ent = { v: 1, records: [rec()] };
  assert.equal(saveEntitlements(st, ent), true);
  assert.deepEqual(loadEntitlements(st), ent);
  const boom = { getItem() { throw new Error('x'); }, setItem() { throw new Error('y'); } };
  assert.deepEqual(loadEntitlements(boom), emptyEntitlements());
  assert.equal(saveEntitlements(boom, ent), false);
  for (const s of [null, undefined, {}, 5]) {
    assert.deepEqual(loadEntitlements(s), emptyEntitlements());
    assert.equal(saveEntitlements(s, ent), false);
  }
});

test('fuzz: sanitize never throws and only yields valid records', () => {
  const rng = createRng(12345);
  const pick = (a) => a[Math.floor(rng.next() * a.length)];
  const junkVals = () => pick([null, undefined, 0, -1, 1.5, 1e15, NaN, Infinity, '', 'play', 'owned', 'revoked', 'x'.repeat(86), 'A'.repeat(86), INST, H1, [], {}, true, 'pack_livery_01', '__proto__', 1, 1000]);
  const fields = ['v', 'store', 'product', 'installId', 'tokenHash', 'state', 'issuedAt', 'keyId', 'sig', '__proto__', 'constructor'];
  for (let i = 0; i < 3000; i++) {
    const r = rec();
    for (const f of fields) if (rng.next() < 0.3) { try { r[f] = junkVals(); } catch { /* ignore */ } }
    if (rng.next() < 0.1) delete r[pick(fields)];
    const input = pick([{ records: [r, junkVals(), r] }, JSON.stringify({ records: [r] }), junkVals(), { records: junkVals() }, JSON.stringify(r)]);
    let out;
    assert.doesNotThrow(() => { out = sanitizeEntitlements(input); });
    assert.ok(out.records.length <= 64);
    for (const x of out.records) assert.deepEqual(sanitizeRecord(x), x);
  }
});

test('save.js does not import billing, and entitlements.js does not import save.js', () => {
  const save = readFileSync(new URL('../src/core/save.js', import.meta.url), 'utf8');
  const ent = readFileSync(new URL('../src/core/billing/entitlements.js', import.meta.url), 'utf8');
  assert.ok(!/^\s*import[^;]*billing/m.test(save));
  assert.ok(!/billing\//.test(save));
  assert.ok(!/^\s*import[^;]*save/m.test(ent));
});
