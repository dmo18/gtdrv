import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcile, purchasesToSend, MAX_PURCHASES } from '../src/core/billing/reconcile.js';
import { emptyEntitlements, ownedProducts } from '../src/core/billing/entitlements.js';
import { INST, OTHER, hash, KEYS, K1, makeKey, signRecord } from './fixtures/billing-sign.js';

const subtle = globalThis.crypto.subtle;
const P = 'pack_supporter_01';
const Q = 'pack_livery_01';

// Fake server following the wire contract: signs owned records for this install,
// revocations for revoked token hashes, pending for pending tokens.
function fakeServer({ revoked = new Set(), pending = new Set(), key = K1, extra = [] } = {}) {
  const calls = [];
  const post = async (body) => {
    calls.push(JSON.parse(JSON.stringify(body)));
    const out = { records: [...extra], pending: [], rejected: [] };
    for (const p of body.purchases) {
      if (pending.has(p.token)) { out.pending.push(p.product); continue; }
      if (p.token === 'bad') { out.rejected.push({ product: p.product, reason: 'not_found' }); continue; }
      const th = hash(p.token);
      out.records.push(signRecord({
        product: p.product, installId: body.installId, tokenHash: th,
        state: revoked.has(p.token) ? 'revoked' : 'owned', issuedAt: revoked.has(p.token) ? 2000 : 1000,
      }, key));
    }
    return out;
  };
  return { post, calls };
}
const run = (o) => reconcile({ ent: emptyEntitlements(), installId: INST, keys: KEYS, subtle, ...o });

test('online purchase grants a verified record', async () => {
  const srv = fakeServer();
  const r = await run({ storePurchases: [{ product: P, token: 't1', state: 'purchased' }], post: srv.post });
  assert.equal(r.offline, false);
  assert.equal(r.changed, true);
  assert.deepEqual(r.owned, [P]);
  assert.deepEqual(r.pending, []);
  assert.deepEqual(r.rejected, []);
  assert.deepEqual(srv.calls, [{ installId: INST, purchases: [{ product: P, token: 't1' }] }]);
});

test('request sends purchased only, deduped by token, max 20, known products', () => {
  const list = [
    { product: P, token: 'a', state: 'purchased' },
    { product: P, token: 'a', state: 'purchased' },
    { product: Q, token: 'p', state: 'pending' },
    { product: 'pack_nope', token: 'z', state: 'purchased' },
    { product: Q, token: '', state: 'purchased' },
    null, 7,
  ];
  for (let i = 0; i < 30; i++) list.push({ product: Q, token: 'k' + i, state: 'purchased' });
  const out = purchasesToSend(list);
  assert.equal(out.length, MAX_PURCHASES);
  assert.deepEqual(out[0], { product: P, token: 'a' });
  assert.equal(new Set(out.map((p) => p.token)).size, out.length);
  assert.ok(!out.some((p) => p.token === 'p' || p.token === 'z'));
  assert.deepEqual(purchasesToSend(null), []);
});

test('pending purchases are never sent nor granted', async () => {
  const srv = fakeServer();
  const r = await run({ storePurchases: [{ product: P, token: 't1', state: 'pending' }], post: srv.post });
  assert.equal(srv.calls.length, 0, 'no post when nothing purchased');
  assert.deepEqual(r.owned, []);
  assert.equal(r.offline, false);
});

test('server pending and rejected are reported, not granted', async () => {
  const srv = fakeServer({ pending: new Set(['t1']) });
  const r = await run({ storePurchases: [{ product: P, token: 't1', state: 'purchased' }, { product: Q, token: 'bad', state: 'purchased' }], post: srv.post });
  assert.deepEqual(r.pending, [P]);
  assert.deepEqual(r.rejected, [{ product: Q, reason: 'not_found' }]);
  assert.deepEqual(r.owned, []);
  assert.equal(r.changed, false);
});

test('offline keeps everything, including owned records', async () => {
  const owned = signRecord();
  const ent = { v: 1, records: [owned] };
  for (const o of [{ storePurchases: null, post: fakeServer().post },
    { storePurchases: [{ product: P, token: 't1', state: 'purchased' }], post: async () => { throw new Error('offline'); } },
    { storePurchases: [{ product: P, token: 't1', state: 'purchased' }], post: async () => null }]) {
    const r = await run({ ent, ...o });
    assert.equal(r.offline, true);
    assert.equal(r.changed, false);
    assert.deepEqual(r.pending, []);
    assert.deepEqual(r.ent, ent);
    assert.notEqual(r.ent, ent);
    assert.deepEqual(r.owned, [P]);
  }
});

test('refund revocation from the server removes ownership', async () => {
  const first = await run({ storePurchases: [{ product: P, token: 't1', state: 'purchased' }], post: fakeServer().post });
  assert.deepEqual(first.owned, [P]);
  const r = await run({ ent: first.ent, storePurchases: [{ product: P, token: 't1', state: 'purchased' }], post: fakeServer({ revoked: new Set(['t1']) }).post });
  assert.equal(r.changed, true);
  assert.deepEqual(r.owned, []);
  assert.equal(r.ent.records[0].state, 'revoked');
  // A later owned record for the same token cannot undo the revocation.
  const again = await run({ ent: r.ent, storePurchases: [{ product: P, token: 't1', state: 'purchased' }], post: fakeServer().post });
  assert.deepEqual(again.owned, []);
  assert.equal(again.changed, false);
});

test('forged, unsigned, foreign or wrong key records from the server are ignored', async () => {
  const rogue = makeKey('dev-1');
  const forged = [
    { ...signRecord({ tokenHash: hash('f1') }), sig: undefined },
    { ...signRecord({ tokenHash: hash('f2') }), product: Q },
    signRecord({ tokenHash: hash('f3') }, rogue),
    signRecord({ tokenHash: hash('f4'), installId: OTHER }),
    signRecord({ tokenHash: hash('f5'), keyId: 'dev-9' }),
    'junk', null, { records: [] },
  ];
  const post = async () => ({ records: forged, pending: 'x', rejected: [{ product: 'nope' }, null] });
  const r = await run({ storePurchases: [{ product: Q, token: 't1', state: 'purchased' }], post });
  assert.deepEqual(r.ent.records, []);
  assert.deepEqual(r.owned, []);
  assert.deepEqual(r.pending, []);
  assert.deepEqual(r.rejected, []);
  assert.equal(r.changed, false);
});

test('unverified local records are dropped when online', async () => {
  const good = signRecord();
  const fake = { ...signRecord({ product: Q, tokenHash: hash('x') }), issuedAt: 5 };
  const r = await run({ ent: { v: 1, records: [good, fake] }, storePurchases: [], post: fakeServer().post });
  assert.deepEqual(r.ent.records, [good]);
  assert.equal(r.changed, true);
  assert.deepEqual(r.owned, [P]);
});

test('reconcile is idempotent', async () => {
  const sp = [{ product: P, token: 't1', state: 'purchased' }, { product: Q, token: 't2', state: 'purchased' }];
  const srv = fakeServer();
  const a = await run({ storePurchases: sp, post: srv.post });
  const b = await run({ ent: a.ent, storePurchases: sp, post: srv.post });
  assert.equal(a.changed, true);
  assert.equal(b.changed, false);
  assert.deepEqual(b.ent, a.ent);
  assert.deepEqual(b.owned, [P, Q]);
  const rev = fakeServer({ revoked: new Set(['t2']) });
  const c = await run({ ent: b.ent, storePurchases: sp, post: rev.post });
  const d = await run({ ent: c.ent, storePurchases: sp, post: rev.post });
  assert.equal(c.changed, true);
  assert.equal(d.changed, false);
  assert.deepEqual(d.ent, c.ent);
  assert.deepEqual(d.owned, [P]);
});

test('restore on a new install id gets records only for that id', async () => {
  const NEW = 'c'.repeat(32);
  const sp = [{ product: P, token: 't1', state: 'purchased' }];
  const old = await run({ storePurchases: sp, post: fakeServer().post });
  // The server also echoes an old-install record: it must not be kept.
  const srv = fakeServer({ extra: [old.ent.records[0]] });
  const r = await run({ ent: old.ent, installId: NEW, storePurchases: sp, post: srv.post });
  assert.equal(srv.calls[0].installId, NEW);
  assert.deepEqual(r.ent.records.map((x) => x.installId), [NEW]);
  assert.deepEqual(r.owned, [P]);
  assert.deepEqual(ownedProducts(r.ent, INST), []);
});

test('never rejects on bad input', async () => {
  for (const o of [undefined, {}, { installId: 'x', storePurchases: [], post: async () => ({}) },
    { installId: INST, storePurchases: [{ product: P, token: 't', state: 'purchased' }], post: async () => [], keys: KEYS, subtle },
    { installId: INST, storePurchases: [{ product: P, token: 't', state: 'purchased' }], post: async () => ({ records: 'x' }), keys: null, subtle: null }]) {
    const r = await reconcile(o);
    assert.equal(typeof r.changed, 'boolean');
    assert.ok(Array.isArray(r.ent.records));
  }
});

test('refund reaches the client after the store stops listing the purchase', async () => {
  const first = await run({ storePurchases: [{ product: P, token: 't1', state: 'purchased' }], post: fakeServer().post });
  assert.deepEqual(first.owned, [P]);
  const calls = [];
  const post = async (body) => {
    calls.push(body);
    const out = { records: [], pending: [], rejected: [] };
    for (const k of body.known || []) out.records.push(signRecord({ product: k.product, installId: body.installId, tokenHash: k.tokenHash, state: 'revoked', issuedAt: 3000 }));
    return out;
  };
  const r = await run({ ent: first.ent, storePurchases: [], post });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].purchases, []);
  assert.deepEqual(calls[0].known, [{ product: P, tokenHash: hash('t1') }]);
  assert.deepEqual(r.owned, []);
  assert.equal(r.changed, true);
  // Nothing owned any more: nothing to ask about.
  const again = await run({ ent: r.ent, storePurchases: [], post });
  assert.equal(calls.length, 1);
  assert.equal(again.changed, false);
});
