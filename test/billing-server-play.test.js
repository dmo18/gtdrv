import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify as cryptoVerify, createPublicKey } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMemoryStore } from '../server/store.js';
import { createLimiter, createPlayBudget } from '../server/ratelimit.js';
import { sha256Hex, accountHash } from '../server/hash.js';
import { createSigner, recordBytes } from '../server/sign.js';
import { createVerifyHandler } from '../server/verify.js';
import { createPlayClient } from '../server/play.js';
import { createGoogleAuth } from '../server/google-auth.js';

const PKG = 'com.example.game';
const ID = 'ab'.repeat(16);
const ID2 = 'cd'.repeat(16);
const P1 = 'pack_supporter_01';
const P2 = 'pack_livery_01';
const T1 = 'tok_purchased_aaaaaaaaaaaa';
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = ec.privateKey.export({ type: 'pkcs8', format: 'pem' });
const signer = createSigner({ keyId: 'dev-1', privateKeyPem: pem });

const purchase = (over = {}) => ({
  productLineItem: [{ productId: P1, productOfferDetails: { quantity: 1 } }],
  purchaseStateContext: { purchaseState: 'PURCHASED' },
  acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
  obfuscatedExternalAccountId: accountHash(ID),
  orderId: 'GPA.0000',
  ...over,
});

function fakePlay(purchases) {
  const calls = { get: 0, ack: 0 };
  let ackFails = 0;
  return {
    calls,
    failAcks(n) { ackFails = n; },
    down: false,
    async getPurchase(token) {
      calls.get++;
      if (this.down) throw Object.assign(new Error('upstream'), { code: 'upstream' });
      const p = purchases[token];
      if (!p) throw Object.assign(new Error('invalid'), { code: 'invalid' });
      return structuredClone(p);
    },
    async acknowledge(productId, token) {
      calls.ack++;
      if (ackFails > 0) { ackFails--; throw Object.assign(new Error('upstream'), { code: 'upstream' }); }
      purchases[token].acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
    },
  };
}

function setup(purchases, opts = {}) {
  const store = createMemoryStore();
  const play = fakePlay(purchases);
  const logs = [];
  const handler = createVerifyHandler({
    store, play, signer, packageName: PKG, now: () => 1700000000000,
    log: (e, f) => logs.push(JSON.stringify([e, f])), ...opts,
  });
  const call = (installId, list) => handler({ text: JSON.stringify({ installId, purchases: list }) });
  return { store, play, logs, call };
}

function checkSig(r) {
  const ok = cryptoVerify('sha256', recordBytes(r), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' },
    Buffer.from(r.sig, 'base64url'));
  assert.equal(ok, true, 'signature verifies');
  assert.match(r.sig, /^[A-Za-z0-9_-]{86}$/, '64 bytes base64url, no padding');
}

test('purchased: signed owned record, contract bytes, acked once, no secrets in logs', async () => {
  const { store, play, logs, call } = setup({ [T1]: purchase() });
  const r = await call(ID, [{ product: P1, token: T1 }]);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.pending, []);
  assert.deepEqual(r.body.rejected, []);
  const rec = r.body.records[0];
  assert.deepEqual(Object.keys(rec), ['v', 'store', 'product', 'installId', 'tokenHash', 'state', 'issuedAt', 'keyId', 'sig']);
  assert.deepEqual(rec, { ...rec, v: 1, store: 'play', product: P1, installId: ID, tokenHash: sha256Hex(T1), state: 'owned', issuedAt: 1700000000000, keyId: 'dev-1' });
  assert.equal(recordBytes(rec).toString(), JSON.stringify([1, 'play', P1, ID, sha256Hex(T1), 'owned', 1700000000000, 'dev-1']));
  checkSig(rec);
  // SPKI published for the client verifies too.
  const pub = createPublicKey({ key: Buffer.from(signer.publicKeySpki, 'base64'), format: 'der', type: 'spki' });
  assert.ok(cryptoVerify('sha256', recordBytes(rec), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(rec.sig, 'base64url')));
  const st = await store.getToken(sha256Hex(T1));
  assert.equal(st.state, 'owned');
  assert.equal(st.acked, true);
  assert.deepEqual(st.installs, [ID]);
  assert.equal(play.calls.ack, 1);
  // Idempotent: second call issues again without another ack.
  const r2 = await call(ID, [{ product: P1, token: T1 }]);
  assert.equal(r2.body.records[0].state, 'owned');
  assert.equal(play.calls.ack, 1);
  assert.ok(!JSON.stringify(store).includes(T1));
  for (const l of logs) {
    assert.ok(!l.includes(T1) && !l.includes(ID) && !l.includes(sha256Hex(T1)), l);
  }
});

test('pending: listed, stored pending, never signed; later purchase grants', async () => {
  const ps = { [T1]: purchase({ purchaseStateContext: { purchaseState: 'PENDING' } }) };
  const { store, call } = setup(ps);
  const r = await call(ID, [{ product: P1, token: T1 }]);
  assert.deepEqual(r.body, { records: [], pending: [P1], rejected: [] });
  assert.equal((await store.getToken(sha256Hex(T1))).state, 'pending');
  ps[T1].purchaseStateContext.purchaseState = 'PURCHASED';
  const r2 = await call(ID, [{ product: P1, token: T1 }]);
  assert.equal(r2.body.records[0].state, 'owned');
});

test('rejections: wrong package, wrong product, test purchase, invalid, unknown state', async () => {
  const ps = {
    tok_wrongpkg_aaaaaa: purchase({ packageName: 'com.other.app' }),
    tok_wrongprod_aaaaa: purchase({ productLineItem: [{ productId: P2 }] }),
    tok_twolines_aaaaaa: purchase({ productLineItem: [{ productId: P1 }, { productId: P1 }] }),
    tok_testbuy_aaaaaaa: purchase({ testPurchaseContext: { fopType: 'TEST' } }),
    tok_nostate_aaaaaaa: purchase({ purchaseStateContext: { purchaseState: 'PURCHASE_STATE_UNSPECIFIED' } }),
  };
  const { store, call } = setup(ps);
  await store.putToken({ tokenHash: sha256Hex('tok_storedpkg_aaaa'), product: P1, packageName: 'com.other.app', state: 'owned', installs: [], acked: true, updatedAt: 1 });
  const list = [...Object.keys(ps), 'tok_storedpkg_aaaa', 'tok_unknown_aaaaaaa'].map((token) => ({ product: P1, token }));
  const r = await call(ID, list);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.records, []);
  assert.deepEqual(r.body.rejected.map((x) => x.reason), [
    'wrong_package', 'wrong_product', 'wrong_product', 'test_purchase', 'unknown_state',
    'wrong_package', 'invalid_token',
  ]);
  const { call: call2 } = setup(ps, { allowTestPurchases: true });
  const ok = await call2(ID, [{ product: P1, token: 'tok_testbuy_aaaaaaa' }]);
  assert.equal(ok.body.records[0].state, 'owned', 'test purchase allowed with flag');
  const noAcct = purchase();
  delete noAcct.obfuscatedExternalAccountId;
  const { call: call3 } = setup({ [T1]: noAcct });
  assert.equal((await call3(ID, [{ product: P1, token: T1 }])).body.records.length, 1, 'absent account id is allowed');
});

test('restore: another install with the token is granted within the cap; the buyer is never capped out', async () => {
  // The app always sets the account id, so a reinstall (new install id) arrives with a different hash.
  const { store, call } = setup({ [T1]: purchase() });
  const r = await call(ID2, [{ product: P1, token: T1 }]);
  assert.deepEqual(r.body.rejected, []);
  assert.equal(r.body.records[0].state, 'owned');
  assert.equal(r.body.records[0].installId, ID2);
  checkSig(r.body.records[0]);
  for (let i = 0; i < 9; i++) {
    assert.equal((await call(String(i).padStart(32, '0'), [{ product: P1, token: T1 }])).body.records.length, 1);
  }
  assert.equal((await store.getToken(sha256Hex(T1))).installs.length, 10);
  const over = await call('f'.repeat(32), [{ product: P1, token: T1 }]);
  assert.deepEqual(over.body, { records: [], pending: [], rejected: [{ product: P1, reason: 'install_limit' }] });
  const buyer = await call(ID, [{ product: P1, token: T1 }]);
  assert.equal(buyer.body.records[0].state, 'owned', 'buying install is granted even when the cap is full');
  assert.equal(buyer.body.records[0].installId, ID);
  assert.equal((await store.getToken(sha256Hex(T1))).installs.length, 10);
});

test('a refund landing during verify wins over the grant', async () => {
  const { store, play, call } = setup({ [T1]: purchase() });
  const h = sha256Hex(T1);
  const get = play.getPurchase.bind(play);
  // The voided notification arrives after our first store read, while Play is being asked.
  play.getPurchase = async (token) => {
    const p = await get(token);
    await store.putToken({ tokenHash: h, product: null, packageName: PKG, state: 'revoked', installs: [], acked: false, updatedAt: 1 });
    return p;
  };
  const r = await call(ID, [{ product: P1, token: T1 }]);
  assert.deepEqual(r.body.records.map((x) => x.state), ['revoked']);
  assert.equal((await store.getToken(h)).state, 'revoked');
  assert.equal(play.calls.ack, 0, 'a revoked purchase is not acknowledged');
  play.getPurchase = get;
  assert.deepEqual((await call(ID, [{ product: P1, token: T1 }])).body.records.map((x) => x.state), ['revoked']);
});

test('reused token on another product is rejected', async () => {
  const { call } = setup({ [T1]: purchase() });
  await call(ID, [{ product: P1, token: T1 }]);
  const r = await call(ID, [{ product: P2, token: T1 }]);
  assert.deepEqual(r.body.rejected, [{ product: P2, reason: 'token_mismatch' }]);
});

test('install cap of 10 per token, existing installs keep working', async () => {
  const ps = { [T1]: purchase() };
  delete ps[T1].obfuscatedExternalAccountId;
  const { call } = setup(ps);
  for (let i = 0; i < 10; i++) {
    const r = await call(String(i).padStart(32, '0'), [{ product: P1, token: T1 }]);
    assert.equal(r.body.records.length, 1);
  }
  const r = await call('f'.repeat(32), [{ product: P1, token: T1 }]);
  assert.deepEqual(r.body.rejected, [{ product: P1, reason: 'install_limit' }]);
  assert.equal((await call('5'.padStart(32, '0'), [{ product: P1, token: T1 }])).body.records.length, 1);
});

test('ack retried once; failure still grants and retries on next verify', async () => {
  const { store, play, logs, call } = setup({ [T1]: purchase() });
  play.failAcks(1);
  let r = await call(ID, [{ product: P1, token: T1 }]);
  assert.equal(r.body.records.length, 1);
  assert.equal(play.calls.ack, 2);
  assert.equal((await store.getToken(sha256Hex(T1))).acked, true);

  const s2 = setup({ [T1]: purchase() });
  s2.play.failAcks(2);
  r = await s2.call(ID, [{ product: P1, token: T1 }]);
  assert.equal(r.body.records[0].state, 'owned');
  assert.equal(s2.play.calls.ack, 2);
  assert.equal((await s2.store.getToken(sha256Hex(T1))).acked, false);
  assert.ok(s2.logs.some((l) => l.includes('ack_failed')));
  await s2.call(ID, [{ product: P1, token: T1 }]);
  assert.equal(s2.play.calls.ack, 3);
  assert.equal((await s2.store.getToken(sha256Hex(T1))).acked, true);
  assert.ok(logs.every((l) => !l.includes(T1)));
});

test('upstream down: 503 for the whole request', async () => {
  const { play, logs, call } = setup({ [T1]: purchase() });
  play.down = true;
  const r = await call(ID, [{ product: P1, token: T1 }]);
  assert.deepEqual(r, { status: 503, body: { error: 'upstream' } });
  assert.ok(logs.every((l) => !l.includes(T1) && !l.includes(ID)));
});

test('revoked: stored revoked or Play CANCELLED gives a signed revoked record', async () => {
  const ps = { [T1]: purchase(), tok_cancel_aaaaaaaa: purchase({ purchaseStateContext: { purchaseState: 'CANCELLED' } }) };
  const { store, play, call } = setup(ps);
  await call(ID, [{ product: P1, token: T1 }]);
  await store.markRevoked(sha256Hex(T1));
  const gets = play.calls.get;
  const r = await call(ID, [{ product: P1, token: T1 }, { product: P1, token: 'tok_cancel_aaaaaaaa' }]);
  assert.equal(play.calls.get, gets + 1, 'stored revocation skips Play');
  assert.deepEqual(r.body.records.map((x) => x.state), ['revoked', 'revoked']);
  r.body.records.forEach(checkSig);
  assert.equal((await store.getToken(sha256Hex('tok_cancel_aaaaaaaa'))).state, 'revoked');
  // Placeholder from the voided poll (product unknown) also revokes.
  await store.putToken({ tokenHash: sha256Hex('tok_placeholder_aa'), product: null, packageName: PKG, state: 'revoked', installs: [], acked: false, updatedAt: 1 });
  const r2 = await call(ID, [{ product: P2, token: 'tok_placeholder_aa' }]);
  assert.equal(r2.body.records[0].state, 'revoked');
  assert.equal(r2.body.records[0].product, P2);
});

test('bad body and per-install rate limit', async () => {
  const { call } = setup({ [T1]: purchase() }, { installLimiter: createLimiter({ limit: 1, windowMs: 60000, now: () => 0 }) });
  assert.equal((await call('x', [])).status, 400);
  assert.equal((await call(ID, [{ product: P1, token: T1 }])).status, 200);
  assert.deepEqual(await call(ID, [{ product: P1, token: T1 }]), { status: 429, body: { error: 'rate_limited' } });
});

test('Play lookup budget: per IP, per install and global; store answers are free; rest is busy', async () => {
  const toks = Array.from({ length: 6 }, (_, i) => `tok_budget_${i}_aaaaaa`);
  const ps = Object.fromEntries(toks.map((t) => [t, purchase()]));
  let t = 0;
  const playBudget = createPlayBudget({ perIp: 3, perInstall: 2, global: 4, windowMs: 60000, now: () => t });
  const { store, play, logs } = setup(ps);
  const handler = createVerifyHandler({ store, play, signer, packageName: PKG, now: () => 1, playBudget, log: (e, f) => logs.push(JSON.stringify([e, f])) });
  const call = (installId, list, ip = '1.1.1.1', known) => handler({ ip, text: JSON.stringify(known ? { installId, purchases: list, known } : { installId, purchases: list }) });

  // Per install: 2 lookups, then busy for the rest of this request (200, not 429).
  const r = await call(ID, toks.slice(0, 3).map((token) => ({ product: P1, token })));
  assert.equal(r.status, 200);
  assert.equal(r.body.records.length, 2);
  assert.deepEqual(r.body.rejected, [{ product: P1, reason: 'busy' }]);
  assert.equal(play.calls.get, 2);

  // Per IP: 3 lookups; another install on the same IP gets one more.
  const r2 = await call(ID2, toks.slice(3, 5).map((token) => ({ product: P1, token })));
  assert.equal(r2.body.records.length, 1);
  assert.deepEqual(r2.body.rejected.map((x) => x.reason), ['busy']);
  assert.equal(play.calls.get, 3);

  // Revoked tokens in the store and `known` entries never call Play, so they stay free.
  await store.putToken({ tokenHash: sha256Hex('tok_gone_aaaaaaaaa'), product: P1, packageName: PKG, state: 'revoked', installs: [], acked: false, updatedAt: 1 });
  const r3 = await call(ID2, [{ product: P1, token: 'tok_gone_aaaaaaaaa' }], '1.1.1.1', [{ product: P1, tokenHash: sha256Hex('tok_gone_aaaaaaaaa') }]);
  assert.deepEqual(r3.body.records.map((x) => x.state), ['revoked']);
  assert.deepEqual(r3.body.rejected, []);
  assert.equal(play.calls.get, 3);

  // Global ceiling (4): a fresh IP and install gets one lookup, then busy.
  const ID3 = 'ef'.repeat(16);
  const r4 = await call(ID3, [{ product: P1, token: toks[5] }, { product: P1, token: toks[4] }], '2.2.2.2');
  assert.equal(play.calls.get, 4);
  assert.equal(r4.body.records.length, 1);
  assert.deepEqual(r4.body.rejected.map((x) => x.reason), ['busy']);
  assert.ok(logs.some((l) => l.includes('"busy":1')));

  // Next window: budget is back.
  t = 60000;
  const r5 = await call(ID3, [{ product: P1, token: toks[4] }], '2.2.2.2');
  assert.equal(r5.body.records.length, 1);
  assert.deepEqual(Object.keys(r5.body), ['records', 'pending', 'rejected']);
});

test('limiter has() does not consume', () => {
  const l = createLimiter({ limit: 1, windowMs: 1000, now: () => 0 });
  assert.equal(l.has('a'), true);
  assert.equal(l.has('a'), true);
  assert.equal(l.allow('a'), true);
  assert.equal(l.has('a'), false);
  assert.equal(l.allow('a'), false);
});

test('signer rejects non P-256 keys and bad fields', () => {
  const p384 = generateKeyPairSync('ec', { namedCurve: 'P-384' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  const ed = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
  assert.throws(() => createSigner({ keyId: 'a', privateKeyPem: p384 }), /P-256/);
  assert.throws(() => createSigner({ keyId: 'a', privateKeyPem: ed }), /P-256/);
  assert.throws(() => createSigner({ keyId: 'a', privateKeyPem: 'nope' }), /P-256/);
  assert.throws(() => createSigner({ keyId: 'Bad_Id', privateKeyPem: pem }), /SIGNING_KEY_ID/);
  assert.throws(() => signer.sign({ product: P1, installId: ID, tokenHash: 'x', state: 'owned', issuedAt: 1 }));
  assert.throws(() => signer.sign({ product: P1, installId: ID, tokenHash: sha256Hex('a'), state: 'gift', issuedAt: 1 }));
});

function fakeFetch(handler) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  };
  f.calls = calls;
  return f;
}
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });

test('play client: URLs, encoding, no redirects, timeouts, error codes without bodies', async () => {
  const f = fakeFetch((url) => {
    if (url.includes('/productsv2/tokens/')) {
      if (url.endsWith('bad')) return json(400, { error: { message: 'secret detail tok' } });
      if (url.endsWith('boom')) return json(500, {});
      if (url.endsWith('gone')) return json(410, {});
      return json(200, purchase());
    }
    if (url.includes(':acknowledge')) return new Response(null, { status: 204 });
    if (url.includes('voidedpurchases')) {
      return json(200, url.includes('token=p2')
        ? { voidedPurchases: [{ purchaseToken: 'b' }] }
        : { voidedPurchases: [{ purchaseToken: 'a' }], tokenPagination: { nextPageToken: 'p2' } });
    }
    return json(404, {});
  });
  const c = createPlayClient({ packageName: PKG, getAccessToken: async () => 'AT', fetch: f });
  const p = await c.getPurchase('a/b?c');
  assert.equal(p.orderId, 'GPA.0000');
  const first = f.calls[0];
  assert.equal(first.url, `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}/purchases/productsv2/tokens/a%2Fb%3Fc`);
  assert.equal(first.init.redirect, 'error');
  assert.ok(first.init.signal instanceof AbortSignal);
  assert.equal(first.init.headers.authorization, 'Bearer AT');
  await c.acknowledge(P1, 'tk');
  assert.equal(f.calls[1].url, `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}/purchases/products/${P1}/tokens/tk:acknowledge`);
  assert.equal(f.calls[1].init.method, 'POST');
  await assert.rejects(c.getPurchase('bad'), (e) => e.code === 'invalid' && !e.message.includes('secret'));
  await assert.rejects(c.getPurchase('gone'), (e) => e.code === 'invalid');
  await assert.rejects(c.getPurchase('boom'), (e) => e.code === 'upstream');
  const v1 = await c.listVoided({ startTime: 123 });
  assert.deepEqual(v1, { items: [{ purchaseToken: 'a' }], nextPageToken: 'p2' });
  assert.match(f.calls.at(-1).url, /voidedpurchases\?type=0&maxResults=1000&startTime=123$/);
  const v2 = await c.listVoided({ startTime: 123, pageToken: 'p2' });
  assert.equal(v2.nextPageToken, null);
  assert.ok(!f.calls.at(-1).url.includes('startTime'));
  const down = createPlayClient({ packageName: PKG, getAccessToken: async () => 'AT', fetch: async () => { throw new Error('net'); } });
  await assert.rejects(down.getPurchase('x'), (e) => e.code === 'upstream');
  const noAuth = createPlayClient({ packageName: PKG, getAccessToken: async () => { throw new Error('x'); }, fetch: f });
  await assert.rejects(noAuth.getPurchase('x'), (e) => e.code === 'upstream');
});

test('google auth: RS256 JWT bearer grant, cached until expiry minus 60 s', async () => {
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const credentials = { client_email: 'sa@p.iam.gserviceaccount.com', private_key: rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }) };
  let t = 1700000000000;
  let n = 0;
  const f = fakeFetch(async (url, init) => {
    n++;
    const form = new URLSearchParams(init.body);
    assert.equal(form.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
    const [h, c, s] = form.get('assertion').split('.');
    assert.ok(cryptoVerify('sha256', Buffer.from(`${h}.${c}`), rsa.publicKey, Buffer.from(s, 'base64url')));
    const claims = JSON.parse(Buffer.from(c, 'base64url'));
    assert.equal(claims.iss, credentials.client_email);
    assert.equal(claims.scope, 'https://www.googleapis.com/auth/androidpublisher');
    assert.equal(claims.aud, 'https://oauth2.googleapis.com/token');
    return json(200, { access_token: `AT${n}`, expires_in: 3600 });
  });
  const a = createGoogleAuth({ credentials, fetch: f, now: () => t });
  assert.equal(f.calls.length, 0);
  assert.deepEqual(await Promise.all([a.getAccessToken(), a.getAccessToken()]), ['AT1', 'AT1']);
  assert.equal(f.calls[0].url, 'https://oauth2.googleapis.com/token');
  assert.equal(f.calls[0].init.redirect, 'error');
  t += 3600000 - 61000;
  assert.equal(await a.getAccessToken(), 'AT1');
  t += 2000;
  assert.equal(await a.getAccessToken(), 'AT2');
  const bad = createGoogleAuth({ credentials, fetch: async () => json(401, { error: 'x' }), now: () => t });
  await assert.rejects(bad.getAccessToken(), (e) => e.code === 'auth_failed');
  assert.throws(() => createGoogleAuth({ credentials: { client_email: 'x', private_key: 'nope' } }), (e) => e.code === 'bad_credentials');
});

test('index.js fails fast naming the missing variable, never printing values', () => {
  const entry = fileURLToPath(new URL('../server/index.js', import.meta.url));
  const run = (env) => spawnSync(process.execPath, [entry], { env, encoding: 'utf8', timeout: 10000 });
  let r = run({});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing required env PACKAGE_NAME/);
  const secret = 'SECRETVALUE123';
  r = run({ PACKAGE_NAME: PKG, SIGNING_KEY_ID: 'k1', AUTH: 'key', SIGNING_KEY_PEM: secret });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /PLAY_SERVICE_ACCOUNT_JSON/);
  r = run({
    PACKAGE_NAME: PKG, SIGNING_KEY_ID: 'k1', AUTH: 'key', SIGNING_KEY_PEM: secret, PLAY_SERVICE_ACCOUNT_JSON: `{"x":"${secret}"`,
    PUSH_AUDIENCE: 'a', PUSH_SA_EMAIL: 'b', POLL_AUDIENCE: 'c', POLL_SA_EMAIL: 'd', STORE: 'memory',
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /SIGNING_KEY_PEM must be an EC P-256 private key/);
  r = run({
    PACKAGE_NAME: PKG, SIGNING_KEY_ID: 'k1', AUTH: 'key', SIGNING_KEY_PEM: pem, PLAY_SERVICE_ACCOUNT_JSON: `{"x":"${secret}"`,
    PUSH_AUDIENCE: 'a', PUSH_SA_EMAIL: 'b', POLL_AUDIENCE: 'c', POLL_SA_EMAIL: 'd', STORE: 'memory',
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /PLAY_SERVICE_ACCOUNT_JSON is not valid JSON/);
  assert.ok(!r.stderr.includes(secret) && !r.stdout.includes(secret));
  r = run({
    PACKAGE_NAME: PKG, SIGNING_KEY_ID: 'k1', AUTH: 'key', SIGNING_KEY_PEM: pem, PLAY_SERVICE_ACCOUNT_JSON: `{"private_key":"${secret}"}`,
    PUSH_AUDIENCE: 'a', PUSH_SA_EMAIL: 'b', POLL_AUDIENCE: 'c', POLL_SA_EMAIL: 'd', STORE: 'memory',
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /PLAY_SERVICE_ACCOUNT_JSON needs client_email/);
  for (const out of [r.stderr, r.stdout]) {
    assert.ok(!out.includes(secret) && !out.includes('PRIVATE KEY'));
  }
});

test('known token hashes: a refund still arrives after the store stops listing it', async () => {
  const { store, play, handler } = (() => {
    const s = setup({ [T1]: purchase() });
    return { ...s, handler: createVerifyHandler({ store: s.store, play: s.play, signer, packageName: PKG, now: () => 1700000000000 }) };
  })();
  const send = (body) => handler({ text: JSON.stringify(body) });
  const h = sha256Hex(T1);
  await send({ installId: ID, purchases: [{ product: P1, token: T1 }] });
  const gets = play.calls.get;
  // Not refunded yet: known alone yields nothing and never calls Play.
  let r = await send({ installId: ID, purchases: [], known: [{ product: P1, tokenHash: h }] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.records, []);
  await store.markRevoked(h);
  r = await send({ installId: ID, purchases: [], known: [{ product: P1, tokenHash: h }, { product: P2, tokenHash: h }, { product: P1, tokenHash: 'f'.repeat(64) }] });
  assert.equal(play.calls.get, gets, 'known never calls Play');
  assert.equal(r.body.records.length, 1, 'only the matching product of a revoked token');
  assert.equal(r.body.records[0].state, 'revoked');
  assert.equal(r.body.records[0].installId, ID);
  checkSig(r.body.records[0]);
  // Shape checks.
  for (const bad of [{ installId: ID, purchases: [] }, { installId: ID, purchases: [], known: [{ product: P1, tokenHash: 'xyz' }] },
    { installId: ID, purchases: [], known: [{ product: P1, tokenHash: h, extra: 1 }] }, { installId: ID, purchases: [], known: 'x' }]) {
    assert.equal((await send(bad)).status, 400);
  }
});
