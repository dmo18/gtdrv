import test from 'node:test';
import assert from 'node:assert/strict';
import { createBilling, detectPlugin } from '../src/systems/billing.js';
import { INSTALL_KEY, ENT_KEY } from '../src/core/billing/entitlements.js';
import { hash, KEYS, signRecord } from './fixtures/billing-sign.js';

const subtle = globalThis.crypto.subtle;
const P = 'pack_supporter_01';
const Q = 'pack_livery_01';
const ID = 'c'.repeat(32);
const rb = () => new Uint8Array(16).fill(0xcc);

function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, m };
}

// Fake plugin: event emitter, scripted purchases, fake server that signs per the wire contract.
function fakePlugin({ purchases = [], online = true, buyResult = { launched: true, code: 'ok' } } = {}) {
  const p = {
    purchases, online, buyResult, buys: [], posts: [], revoked: new Set(), listeners: [], connectReady: true,
    connect: async () => ({ ready: p.connectReady, code: 'ok' }),
    products: async () => ({ code: 'ok', items: [{ id: P, price: '$3.99' }] }),
    buy: async (a) => { p.buys.push(a); await Promise.resolve(); return p.buyResult; },
    purchases_: null,
    addListener: (name, fn) => { p.listeners.push(fn); return Promise.resolve({ remove: () => { p.listeners = p.listeners.filter((f) => f !== fn); } }); },
    emit: (ev) => p.listeners.forEach((f) => f(ev)),
    post: async ({ path, body }) => {
      assert.equal(path, '/v1/verify');
      const b = JSON.parse(body);
      p.posts.push(b);
      if (!p.online) return { ok: false, status: 0, body: '', code: 'network' };
      const out = { records: [], pending: [], rejected: [] };
      for (const x of b.purchases) {
        if (p.busy) { out.rejected.push({ product: x.product, reason: 'busy' }); continue; }
        out.records.push(signRecord({ product: x.product, installId: b.installId, tokenHash: hash(x.token), state: p.revoked.has(x.token) ? 'revoked' : 'owned' }));
      }
      for (const k of b.known || []) {
        const tok = [...p.revoked].find((t) => hash(t) === k.tokenHash);
        if (tok) out.records.push(signRecord({ product: k.product, installId: b.installId, tokenHash: k.tokenHash, state: 'revoked', issuedAt: 2000 }));
      }
      return { ok: true, status: 200, body: JSON.stringify(out) };
    },
  };
  p.purchases = async () => ({ code: 'ok', items: p.purchases_ || purchases });
  p.purchases_ = purchases;
  return p;
}
const mk = (o = {}) => {
  const changes = [];
  const storage = o.storage || memStore({ [INSTALL_KEY]: ID });
  const b = createBilling({ plugin: o.plugin || null, storage, subtle, keys: KEYS, randomBytes: rb, onChange: (x) => changes.push(x) });
  return { b, changes, storage };
};
const item = (product, token, state = 'purchased') => ({ product, token, state, acknowledged: false });

test('import and detectPlugin work with no window', () => {
  assert.equal(detectPlugin(undefined), null);
  assert.equal(detectPlugin({}), null);
  assert.equal(detectPlugin({ Capacitor: { isNativePlatform: () => false, Plugins: { Billing: {} } } }), null);
  assert.equal(detectPlugin({ Capacitor: { isNativePlatform: () => true, Plugins: {} } }), null);
  const bp = {};
  assert.equal(detectPlugin({ Capacitor: { isNativePlatform: () => true, Plugins: { Billing: bp } } }), bp);
});

test('no plugin: unavailable, android_only, stored verified records still owned', async () => {
  const storage = memStore({ [INSTALL_KEY]: ID, [ENT_KEY]: JSON.stringify({ v: 1, records: [signRecord({ installId: ID })] }) });
  const { b } = mk({ storage });
  await b.init();
  assert.equal(b.available(), false);
  assert.deepEqual(b.owned(), [P]);
  assert.equal(b.has('cap.badge.supporter'), true);
  assert.equal(b.has('cap.livery.palm'), false);
  assert.equal(b.state(P), 'owned');
  const list = b.products();
  assert.ok(list.every((x) => x.price === null && x.note === 'android_only'));
  assert.deepEqual(await b.buy(P), { ok: false, code: 'unavailable' });
});

test('tampered or foreign storage is ignored', async () => {
  const good = signRecord({ installId: ID });
  const bad = { ...good, product: Q };
  const foreign = signRecord({ installId: 'd'.repeat(32), product: Q });
  const storage = memStore({ [INSTALL_KEY]: ID, [ENT_KEY]: JSON.stringify({ v: 1, records: [bad, foreign] }) });
  const { b } = mk({ storage });
  await b.init();
  assert.deepEqual(b.owned(), []);
});

test('install id is created from randomBytes and kept', async () => {
  const storage = memStore();
  const { b } = mk({ storage });
  await b.init();
  assert.equal(storage.getItem(INSTALL_KEY), ID);
});

test('buy -> purchased event -> verified -> owned, saved, onChange', async () => {
  const plugin = fakePlugin();
  const { b, changes, storage } = mk({ plugin });
  await b.init();
  assert.equal(b.available(), true);
  assert.equal(b.products().find((x) => x.id === P).price, '$3.99');
  assert.deepEqual(await b.buy(P), { ok: true, code: 'launched' });
  assert.equal(plugin.buys[0].id, P);
  assert.equal(plugin.buys[0].accountHash, hash(ID));
  assert.equal(b.state(P), 'buying');
  plugin.emit({ code: 'ok', items: [item(P, 'tok-1')] });
  await b.settled();
  assert.equal(b.state(P), 'owned');
  assert.deepEqual(b.owned(), [P]);
  assert.deepEqual(changes, [[P]]);
  assert.ok(storage.getItem(ENT_KEY).includes(hash('tok-1')));
  assert.ok(!storage.getItem(ENT_KEY).includes('tok-1"'));
  assert.equal(plugin.posts.length >= 1, true);
});

test('pending never grants, later purchased grants', async () => {
  const plugin = fakePlugin();
  const { b, changes } = mk({ plugin });
  await b.init();
  await b.buy(P);
  plugin.emit({ code: 'ok', items: [item(P, 'tok-p', 'pending')] });
  await b.settled();
  assert.equal(b.state(P), 'pending');
  assert.deepEqual(b.owned(), []);
  assert.equal(plugin.posts.length, 0);
  plugin.emit({ code: 'ok', items: [item(P, 'tok-p')] });
  await b.settled();
  assert.equal(b.state(P), 'owned');
  assert.deepEqual(changes, [[P]]);
});

test('canceled returns to idle and allows another buy', async () => {
  const plugin = fakePlugin();
  const { b } = mk({ plugin });
  await b.init();
  await b.buy(P);
  plugin.emit({ code: 'canceled', items: [] });
  assert.equal(b.state(P), 'idle');
  plugin.buyResult = { launched: false, code: 'canceled' };
  assert.deepEqual(await b.buy(P), { ok: false, code: 'canceled' });
  assert.equal(b.state(P), 'idle');
  plugin.buyResult = { launched: false, code: 'network' };
  assert.deepEqual(await b.buy(P), { ok: false, code: 'network' });
  assert.equal(b.state(P), 'failed');
});

test('offline server keeps pending, resume later grants', async () => {
  const plugin = fakePlugin({ online: false });
  const { b, changes } = mk({ plugin });
  await b.init();
  await b.buy(P);
  plugin.purchases_ = [item(P, 'tok-o')];
  plugin.emit({ code: 'ok', items: plugin.purchases_ });
  await b.settled();
  assert.equal(b.state(P), 'pending');
  assert.deepEqual(b.owned(), []);
  assert.equal(changes.length, 0);
  plugin.online = true;
  assert.equal(await b.onResume(100), true);
  assert.equal(b.state(P), 'owned');
  assert.deepEqual(changes, [[P]]);
});

test('server busy keeps pending, resume later grants', async () => {
  const plugin = fakePlugin();
  plugin.busy = true;
  const { b, changes } = mk({ plugin });
  await b.init();
  await b.buy(P);
  plugin.purchases_ = [item(P, 'tok-b')];
  plugin.emit({ code: 'ok', items: plugin.purchases_ });
  await b.settled();
  assert.equal(b.state(P), 'pending');
  assert.deepEqual(b.owned(), []);
  plugin.busy = false;
  assert.equal(await b.onResume(100), true);
  assert.equal(b.state(P), 'owned');
  assert.deepEqual(changes, [[P]]);
});

test('onResume is throttled by game seconds', async () => {
  const plugin = fakePlugin();
  const { b } = mk({ plugin });
  await b.init();
  assert.equal(await b.onResume(10), true);
  assert.equal(await b.onResume(39.9), false);
  assert.equal(await b.onResume(40), true);
  assert.equal(await b.onResume(NaN), false);
});

test('double buy launches once', async () => {
  const plugin = fakePlugin();
  const { b } = mk({ plugin });
  await b.init();
  const [a, c] = await Promise.all([b.buy(P), b.buy(P)]);
  assert.equal(plugin.buys.length, 1);
  assert.deepEqual([a.ok, c.code], [true, 'busy']);
});

test('restore on a fresh storage and install id', async () => {
  const plugin = fakePlugin({ purchases: [item(P, 'tok-r'), item(Q, 'tok-q')] });
  const storage = memStore();
  const { b, changes } = mk({ plugin, storage });
  await b.init();
  assert.deepEqual(b.owned().sort(), [Q, P].sort());
  assert.equal(plugin.posts[0].installId, ID);
  assert.equal(changes.length, 1);
  await b.restore();
  assert.equal(changes.length, 1); // idempotent, no change
});

test('refund via known tokens removes ownership', async () => {
  const plugin = fakePlugin({ purchases: [item(P, 'tok-f')] });
  const { b, changes, storage } = mk({ plugin });
  await b.init();
  assert.deepEqual(b.owned(), [P]);
  plugin.purchases_ = []; // Play stops listing it
  plugin.revoked.add('tok-f');
  await b.restore();
  assert.deepEqual(b.owned(), []);
  assert.equal(b.state(P), 'idle');
  assert.deepEqual(changes, [[P], []]);
  assert.ok(storage.getItem(ENT_KEY).includes('revoked'));
});

test('dispose removes the listener', async () => {
  const plugin = fakePlugin();
  const { b } = mk({ plugin });
  await b.init();
  await Promise.resolve();
  b.dispose();
  await Promise.resolve();
  assert.equal(plugin.listeners.length, 0);
});
