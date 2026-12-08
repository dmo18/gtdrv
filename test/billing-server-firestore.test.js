import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { sha256Hex } from '../server/hash.js';
import { createMemoryStore, createFileStore } from '../server/store.js';
import { createFirestoreStore } from '../server/store-firestore.js';

const ID = 'ab'.repeat(16);
const PROJECT = 'demo-project';
const inst = (i) => String(i).padStart(32, '0');
const rec = (over = {}) => ({
  tokenHash: sha256Hex('t1'), product: 'pack_supporter_01', packageName: 'com.example.app',
  state: 'owned', installs: [ID], acked: false, updatedAt: 5, ...over,
});

// In-memory emulation of the Firestore REST subset: GET document and
// documents:commit with update + currentDocument (exists / updateTime).
function fakeFirestore({ delay = true } = {}) {
  const docs = new Map(); // name -> { fields, updateTime }
  let clock = 0;
  const calls = [];
  const reply = (status, body) => ({ status, ok: status < 300, json: async () => body });
  const err = (status, code) => reply(status, { error: { code: status, status: code, message: 'secret detail' } });
  const f = async (url, opts) => {
    calls.push({ url, opts });
    if (delay) await new Promise((r) => setImmediate(r));
    const u = new URL(url);
    assert.equal(u.origin, 'https://firestore.googleapis.com');
    assert.equal(opts.redirect, 'error');
    assert.ok(opts.signal);
    assert.equal(opts.headers.authorization, 'Bearer tok');
    const base = `/v1/projects/${PROJECT}/databases/(default)/documents`;
    if (opts.method === 'GET') {
      const name = decodeURIComponent(u.pathname).slice(4);
      const d = docs.get(name);
      return d ? reply(200, { name, fields: structuredClone(d.fields), updateTime: d.updateTime }) : err(404, 'NOT_FOUND');
    }
    assert.equal(decodeURIComponent(u.pathname), `${base}:commit`);
    const { writes } = JSON.parse(opts.body);
    assert.equal(writes.length, 1);
    const { update, currentDocument: pre } = writes[0];
    const d = docs.get(update.name);
    if (pre.exists === false && d) return err(409, 'ALREADY_EXISTS');
    if (pre.updateTime && (!d || d.updateTime !== pre.updateTime)) return err(400, 'FAILED_PRECONDITION');
    docs.set(update.name, { fields: structuredClone(update.fields), updateTime: `2026-01-01T00:00:${String(++clock).padStart(2, '0')}.000000Z` });
    return reply(200, { writeResults: [{}] });
  };
  return { fetch: f, docs, calls };
}

const mkFirestore = (fake = fakeFirestore()) => createFirestoreStore({
  projectId: PROJECT, getAccessToken: async () => 'tok', fetch: fake.fetch,
});

async function storeContract(store) {
  assert.equal(await store.getToken('nope'), null);
  assert.equal(await store.getToken('__proto__'), null);
  const r = rec();
  await store.putToken(r);
  const got = await store.getToken(r.tokenHash);
  assert.deepEqual(got, r);
  got.installs.push('mutated');
  assert.deepEqual(await store.getToken(r.tokenHash), r, 'copies, not references');
  assert.deepEqual(await store.addInstall(r.tokenHash, ID), { ok: true, count: 1 });
  assert.deepEqual(await store.addInstall(r.tokenHash, 'b'.repeat(32)), { ok: true, count: 2 });
  assert.deepEqual(await store.addInstall('unknown', ID), { ok: false, count: 0 });
  assert.equal(await store.markRevoked(r.tokenHash), true);
  assert.equal(await store.markRevoked(r.tokenHash), false);
  assert.equal((await store.getToken(r.tokenHash)).state, 'revoked');
  assert.equal(await store.markRevoked('unknown'), false);
  // Revoked is final: a later putToken cannot bring the purchase back.
  await store.putToken({ ...r, state: 'owned', acked: true });
  const back = await store.getToken(r.tokenHash);
  assert.equal(back.state, 'revoked');
  assert.equal(back.acked, true);
  const h = sha256Hex('t2');
  await store.putToken(rec({ tokenHash: h, installs: [] }));
  for (let i = 0; i < 10; i++) assert.equal((await store.addInstall(h, inst(i))).ok, true);
  assert.deepEqual(await store.addInstall(h, 'f'.repeat(32)), { ok: false, count: 10 });
  assert.deepEqual(await store.addInstall(h, inst(3)), { ok: true, count: 10 });
}

async function concurrency(store) {
  const h = sha256Hex('c1');
  await store.putToken(rec({ tokenHash: h, installs: [] }));
  const two = await Promise.all([store.addInstall(h, inst(1)), store.addInstall(h, inst(2))]);
  assert.deepEqual(two.map((x) => x.ok), [true, true]);
  assert.deepEqual((await store.getToken(h)).installs.sort(), [inst(1), inst(2)]);

  const h2 = sha256Hex('c2');
  await store.putToken(rec({ tokenHash: h2, installs: [] }));
  const res = await Promise.all(Array.from({ length: 12 }, (_, i) => store.addInstall(h2, inst(i))));
  assert.equal(res.filter((x) => x.ok).length, 10);
  assert.equal((await store.getToken(h2)).installs.length, 10);

  // putToken from a stale read must not drop an install added since.
  const h3 = sha256Hex('c3');
  await store.putToken(rec({ tokenHash: h3, installs: [] }));
  const stale = await store.getToken(h3);
  await store.addInstall(h3, inst(7));
  await store.putToken({ ...stale, acked: true });
  const after = await store.getToken(h3);
  assert.deepEqual(after.installs, [inst(7)]);
  assert.equal(after.acked, true);

  // markRevoked racing addInstall keeps both effects.
  const h4 = sha256Hex('c4');
  await store.putToken(rec({ tokenHash: h4, installs: [] }));
  const [rv, ad] = await Promise.all([store.markRevoked(h4), store.addInstall(h4, inst(1))]);
  assert.equal(rv, true);
  assert.equal(ad.ok, true);
  const fin = await store.getToken(h4);
  assert.equal(fin.state, 'revoked');
  assert.deepEqual(fin.installs, [inst(1)]);
}

test('firestore store contract', async () => {
  const fake = fakeFirestore();
  await storeContract(mkFirestore(fake));
  assert.ok([...fake.docs.keys()].every((n) => /\/purchase_tokens\/[0-9a-f]{64}$/.test(n)));
});

test('firestore concurrency', async () => {
  await concurrency(mkFirestore());
});

test('memory and file store concurrency', async () => {
  await concurrency(createMemoryStore());
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fstore-'));
  try {
    await concurrency(await createFileStore(path.join(dir, 's.json')));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('firestore null product, empty installs and typed encoding round trip', async () => {
  const fake = fakeFirestore();
  const s = mkFirestore(fake);
  const r = rec({ product: null, installs: [], state: 'revoked' });
  await s.putToken(r);
  assert.deepEqual(await s.getToken(r.tokenHash), r);
  const f = [...fake.docs.values()][0].fields;
  assert.deepEqual(f.updatedAt, { integerValue: '5' });
  assert.deepEqual(f.product, { nullValue: null });
});

test('firestore errors map to codes without bodies', async () => {
  const h = sha256Hex('e');
  const mk = (fetch, getAccessToken = async () => 'tok') => createFirestoreStore({ projectId: PROJECT, getAccessToken, fetch, sleep: async () => {} });
  const code = async (p) => p.then(() => null, (e) => e);
  let e = await code(mk(async () => { throw new Error('boom secret'); }).getToken(h));
  assert.equal(e.code, 'store_unreachable');
  assert.ok(!/secret/.test(e.message));
  e = await code(mk(async () => ({ status: 500, json: async () => ({ error: { message: 'secret' } }) })).getToken(h));
  assert.equal(e.code, 'store_failed');
  assert.ok(!/secret/.test(e.message));
  e = await code(mk(async () => ({ status: 200, json: async () => ({}) }), async () => { throw new Error('x'); }).getToken(h));
  assert.equal(e.code, 'store_auth');
  // permanent conflicts end after a bounded number of tries
  let n = 0;
  const f = async (url, o) => {
    n++;
    if (o.method === 'GET') return { status: 404, json: async () => ({}) };
    return { status: 409, json: async () => ({ error: { status: 'ABORTED' } }) };
  };
  e = await code(mk(f).addInstall(h, ID).then(() => null));
  assert.equal(e, null, 'unknown token short circuits');
  e = await code(mk(f).putToken(rec({ tokenHash: h })));
  assert.equal(e.code, 'store_conflict');
  assert.equal(n, 33, 'bounded: 16 tries of get + commit');
  e = await code(mk(f).putToken(rec({ tokenHash: 'nothex' })));
  assert.equal(e.code, 'bad_token_hash');
  assert.throws(() => createFirestoreStore({ projectId: '', getAccessToken: async () => 'x' }), (x) => x.code === 'bad_project');
});
