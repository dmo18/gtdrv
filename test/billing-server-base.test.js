import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { parseVerifyBody } from '../server/validate.js';
import { createLimiter } from '../server/ratelimit.js';
import { sha256Hex, accountHash, safeEqual } from '../server/hash.js';
import { createMemoryStore, createFileStore } from '../server/store.js';
import { createServer } from '../server/http.js';

const ID = 'ab'.repeat(16);
const TOK = 'token_abcdefghij.-XYZ';
const body = (o) => JSON.stringify(o);
const good = (over = {}) => ({ installId: ID, purchases: [{ product: 'pack_supporter_01', token: TOK }], ...over });
const bad = (text, error) => assert.deepEqual(parseVerifyBody(text), { ok: false, error });

test('validate accepts a good body and dedupes by token', () => {
  const r = parseVerifyBody(body(good()));
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { ...good(), known: [] });
  const d = parseVerifyBody(body(good({ purchases: [
    { product: 'pack_supporter_01', token: TOK }, { product: 'pack_supporter_01', token: TOK },
  ] })));
  assert.equal(d.value.purchases.length, 1);
});

test('validate rejects bad bodies', () => {
  assert.equal(parseVerifyBody('x'.repeat(4097)).ok, false);
  bad('{nope', 'bad_json');
  bad(body(good({ extra: 1 })), 'bad_shape');
  bad(body([]), 'bad_shape');
  bad(body({ installId: ID }), 'bad_shape');
  bad(body(good({ installId: 'AB'.repeat(16) })), 'bad_install');
  bad(body(good({ installId: 'ab' })), 'bad_install');
  bad(body(good({ purchases: [] })), 'bad_purchases');
  bad(body(good({ purchases: 'x' })), 'bad_purchases');
  const many = Array.from({ length: 21 }, (_, i) => ({ product: 'pack_supporter_01', token: `${TOK}${i}` }));
  bad(body(good({ purchases: many })), 'bad_purchases');
  bad(body(good({ purchases: [{ product: 'nope', token: TOK }] })), 'bad_product');
  bad(body(good({ purchases: [{ product: 'pack_supporter_01', token: TOK, x: 1 }] })), 'bad_purchase');
  bad(body(good({ purchases: [{ product: 'pack_supporter_01', token: 'bad token!!!!' }] })), 'bad_token');
  bad(body(good({ purchases: [{ product: 'pack_supporter_01', token: 'short' }] })), 'bad_token');
  bad(body(good({ purchases: [{ product: 'pack_supporter_01', token: 'a'.repeat(4097) }] })), 'too_large');
});

test('validate ignores prototype tricks', () => {
  bad('{"installId":"' + ID + '","purchases":[{"product":"pack_supporter_01","token":"' + TOK + '"}],"__proto__":{"a":1}}', 'bad_shape');
  bad('{"__proto__":{"installId":"' + ID + '","purchases":[]}}', 'bad_shape');
  bad(body(good({ purchases: [{ product: 'constructor', token: TOK }] })), 'bad_product');
  bad(body(good({ purchases: [{ product: 'toString', token: TOK }] })), 'bad_product');
});

test('limiter with fake clock and bounded size', () => {
  let t = 0;
  const l = createLimiter({ limit: 2, windowMs: 1000, maxKeys: 2, now: () => t });
  assert.equal(l.allow('a'), true);
  assert.equal(l.allow('a'), true);
  assert.equal(l.allow('a'), false);
  assert.equal(l.allow('b'), true);
  assert.equal(l.allow('c'), true);
  assert.equal(l.size(), 2);
  assert.equal(l.allow('a'), true, 'evicted key starts fresh');
  t = 1000;
  assert.equal(l.allow('c'), true);
  assert.equal(l.allow('c'), true);
  assert.equal(l.allow('c'), false);
});

test('hash helpers', () => {
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(accountHash(ID), sha256Hex(ID));
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('abc', 5), false);
});

const rec = (over = {}) => ({
  tokenHash: sha256Hex('t1'), product: 'pack_supporter_01', packageName: 'com.example.app',
  state: 'owned', installs: [ID], acked: false, updatedAt: 5, ...over,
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
  // install cap
  const h = sha256Hex('t2');
  await store.putToken(rec({ tokenHash: h, installs: [] }));
  for (let i = 0; i < 10; i++) {
    assert.equal((await store.addInstall(h, String(i).padStart(32, '0'))).ok, true);
  }
  assert.deepEqual(await store.addInstall(h, 'f'.repeat(32)), { ok: false, count: 10 });
  assert.deepEqual(await store.addInstall(h, String(3).padStart(32, '0')), { ok: true, count: 10 });
}

test('memory store contract', async () => {
  await storeContract(createMemoryStore());
});

test('file store contract, persistence and no raw tokens', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pstore-'));
  const file = path.join(dir, 's.json');
  try {
    const s = await createFileStore(file);
    await storeContract(s);
    await Promise.all([1, 2, 3, 4, 5].map((i) => s.putToken(rec({ tokenHash: sha256Hex('c' + i) }))));
    const again = await createFileStore(file);
    assert.equal((await again.getToken(sha256Hex('c5'))).product, 'pack_supporter_01');
    assert.equal((await again.getToken(sha256Hex('t1'))).state, 'revoked');
    assert.deepEqual((await fs.readdir(dir)), ['s.json'], 'no temp files left');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('http server', async () => {
  const logs = [];
  const srv = createServer({
    routes: { '/v1/verify': async ({ text }) => ({ status: 200, body: { len: text.length } }) },
    limiter: createLimiter({ limit: 4, windowMs: 60000 }),
    log: (e, f) => logs.push([e, f]),
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const post = (p, b, ct = 'application/json') =>
    fetch(base + p, { method: 'POST', headers: { 'content-type': ct }, body: b });
  try {
    let r = await post('/v1/verify', '{"a":1}');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(await r.json(), { len: 7 });
    r = await post('/nope', '{}');
    assert.equal(r.status, 404);
    r = await post('/__proto__', '{}');
    assert.equal(r.status, 404);
    r = await fetch(base + '/v1/verify');
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { error: 'not_found' });
    r = await post('/v1/verify', '{}', 'text/plain');
    assert.equal(r.status, 415);
    r = await post('/v1/verify', 'x'.repeat(5000));
    assert.equal(r.status, 413);
    r = await post('/v1/verify', '{}');
    assert.equal(r.status, 200);
    r = await post('/v1/verify', '{}');
    assert.equal(r.status, 429);
    assert.deepEqual(await r.json(), { error: 'rate_limited' });
    assert.ok(logs.length > 0);
  } finally {
    srv.closeAllConnections();
    await new Promise((r) => srv.close(r));
  }
});
