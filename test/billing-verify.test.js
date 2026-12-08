import test from 'node:test';
import assert from 'node:assert/strict';
import { sign as nodeSign } from 'node:crypto';
import { signedBytes, verifyRecord, verifiedEntitlements, decodeBase64 } from '../src/core/billing/verify.js';
import { PUBLIC_KEYS } from '../src/core/billing/keys.js';
import { INST, OTHER, hash, K1, K2, KEYS, signRecord } from './fixtures/billing-sign.js';

const subtle = globalThis.crypto.subtle;

test('PUBLIC_KEYS is a frozen, empty placeholder', () => {
  assert.ok(Object.isFrozen(PUBLIC_KEYS));
  assert.deepEqual(Object.keys(PUBLIC_KEYS), []);
});

test('signedBytes follows the wire order', () => {
  const r = signRecord();
  const s = new TextDecoder().decode(signedBytes(r));
  assert.equal(s, JSON.stringify([1, 'play', 'pack_supporter_01', INST, hash('tok-1'), 'owned', 1000, 'dev-1']));
  assert.ok(signedBytes(r) instanceof Uint8Array);
});

test('a server signed record verifies, with either key', async () => {
  assert.equal(await verifyRecord(signRecord(), KEYS, subtle), true);
  assert.equal(await verifyRecord(signRecord({ state: 'revoked' }, K2), KEYS, subtle), true);
  assert.equal(await verifyRecord(signRecord({ product: 'pack_livery_01' }), KEYS, subtle), true);
});

test('tampering with any signed field is rejected', async () => {
  const good = signRecord();
  const edits = {
    product: 'pack_livery_01', installId: OTHER, tokenHash: hash('tok-2'),
    state: 'revoked', issuedAt: 1001, keyId: 'dev-2',
  };
  for (const [k, v] of Object.entries(edits)) {
    assert.equal(await verifyRecord({ ...good, [k]: v }, KEYS, subtle), false, k);
  }
  assert.equal(await verifyRecord({ ...good, v: 2 }, KEYS, subtle), false);
  assert.equal(await verifyRecord({ ...good, store: 'apple' }, KEYS, subtle), false);
  const sig = good.sig;
  const flip = sig.slice(0, 10) + (sig[10] === 'A' ? 'B' : 'A') + sig.slice(11);
  assert.equal(await verifyRecord({ ...good, sig: flip }, KEYS, subtle), false);
});

test('wrong or unknown keyId and wrong key are rejected', async () => {
  const r = signRecord();
  assert.equal(await verifyRecord(r, { 'dev-2': K2.spki }, subtle), false);
  assert.equal(await verifyRecord(r, { 'dev-1': K2.spki }, subtle), false);
  assert.equal(await verifyRecord(r, {}, subtle), false);
  assert.equal(await verifyRecord(r, Object.create({ 'dev-1': K1.spki }), subtle), false, 'inherited key ignored');
  assert.equal(await verifyRecord(r, { 'dev-1': 'not base64 !!' }, subtle), false);
  assert.equal(await verifyRecord(r, { 'dev-1': 'AAAA' }, subtle), false);
  assert.equal(await verifyRecord(r, { 'dev-1': 42 }, subtle), false);
});

test('bad signature length or encoding is rejected', async () => {
  const r = signRecord();
  assert.equal(await verifyRecord({ ...r, sig: r.sig.slice(0, 85) }, KEYS, subtle), false);
  assert.equal(await verifyRecord({ ...r, sig: r.sig + 'A' }, KEYS, subtle), false);
  assert.equal(await verifyRecord({ ...r, sig: r.sig + '==' }, KEYS, subtle), false);
  const der = nodeSign('sha256', signedBytes(r), K1.privateKey).toString('base64url');
  assert.equal(await verifyRecord({ ...r, sig: der }, KEYS, subtle), false, 'DER form refused');
  // Non canonical tail bits decode to the same 64 bytes but are refused.
  const last = r.sig[85];
  const alt = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bumped = alt[(alt.indexOf(last) & ~15) | ((alt.indexOf(last) + 1) & 15)];
  assert.equal(await verifyRecord({ ...r, sig: r.sig.slice(0, 85) + bumped }, KEYS, subtle), false);
});

test('decodeBase64 handles both alphabets and rejects junk', () => {
  assert.deepEqual([...decodeBase64('-_8')], [0xfb, 0xff]);
  assert.deepEqual([...decodeBase64('+/8=')], [0xfb, 0xff]);
  assert.equal(decodeBase64('A'), null);
  assert.equal(decodeBase64('AB$C'), null);
  assert.equal(decodeBase64(7), null);
  assert.equal(decodeBase64('é'), null);
});

test('verify never throws on garbage and returns false', async () => {
  const r = signRecord();
  const junk = [null, undefined, 0, 'x', [], [r], { __proto__: r }, { ...r, issuedAt: '1000' }, { ...r, sig: null }];
  const badSubtle = [null, undefined, {}, { importKey: () => { throw new Error('x'); }, verify: () => true },
    { importKey: async () => ({}), verify: async () => { throw new Error('y'); } },
    { importKey: async () => ({}), verify: async () => 1 }];
  for (const j of junk) assert.equal(await verifyRecord(j, KEYS, subtle), false);
  for (const s of badSubtle) assert.equal(await verifyRecord(r, KEYS, s), false);
  for (const k of [null, undefined, 'k', 5, []]) assert.equal(await verifyRecord(r, k, subtle), false);
  const getterKeys = { get 'dev-1'() { throw new Error('boom'); } };
  assert.equal(await verifyRecord(r, getterKeys, subtle), false);
});

test('verifiedEntitlements keeps only verified records of this install', async () => {
  const a = signRecord();
  const b = signRecord({ installId: OTHER, tokenHash: hash('tok-2') });
  const c = { ...signRecord({ tokenHash: hash('tok-3') }), state: 'revoked' };
  const d = signRecord({ product: 'pack_livery_01', tokenHash: hash('tok-4') });
  const ent = { v: 1, records: [a, b, c, d, { junk: 1 }] };
  const out = await verifiedEntitlements(ent, KEYS, subtle, INST);
  assert.deepEqual(out, { v: 1, records: [a, d] });
  assert.notEqual(out.records[0], a, 'copied, not aliased');
  assert.deepEqual(await verifiedEntitlements(ent, KEYS, subtle, 'nope'), { v: 1, records: [] });
  assert.deepEqual(await verifiedEntitlements(ent, KEYS, null, INST), { v: 1, records: [] });
  assert.deepEqual(await verifiedEntitlements('garbage', KEYS, subtle, INST), { v: 1, records: [] });
  assert.equal(ent.records.length, 5, 'input untouched');
});
