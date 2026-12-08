import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMemoryStore } from '../server/store.js';
import { sha256Hex } from '../server/hash.js';
import {
  pollVoided, createGoogleJwtVerifier, createRtdnHandler, createVoidedPollHandler, GOOGLE_JWKS_URL,
} from '../server/voided.js';

const PKG = 'com.example.game';
const AUD = 'https://purchase.example.run/v1/rtdn';
const SA = 'push@proj.iam.gserviceaccount.com';
const NOW = 1700000000000;
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...rsa.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function makeJwt(claims = {}, { key = rsa.privateKey, kid = 'k1', alg = 'RS256' } = {}) {
  const t = Math.floor(NOW / 1000);
  const body = { iss: 'https://accounts.google.com', aud: AUD, email: SA, email_verified: true, iat: t, exp: t + 3600, sub: '1', ...claims };
  const input = `${b64u({ alg, kid, typ: 'JWT' })}.${b64u(body)}`;
  return `${input}.${cryptoSign('sha256', Buffer.from(input), key).toString('base64url')}`;
}

function jwksFetch() {
  const f = async (url, init) => {
    f.calls.push({ url, init });
    return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
  };
  f.calls = [];
  return f;
}

const verifier = (over = {}) => createGoogleJwtVerifier({ audience: AUD, email: SA, fetch: jwksFetch(), now: () => NOW, ...over });

test('JWT verifier: good token passes; bad, expired, wrong aud, iss, email, kid, alg fail', async () => {
  const f = jwksFetch();
  const v = verifier({ fetch: f });
  assert.equal(await v(makeJwt()), true);
  assert.equal(await v(makeJwt({ iss: 'accounts.google.com' })), true);
  assert.equal(await v(makeJwt()), true);
  assert.equal(f.calls.length, 1, 'JWKS cached');
  assert.equal(f.calls[0].url, GOOGLE_JWKS_URL);
  assert.equal(f.calls[0].init.redirect, 'error');
  const t = Math.floor(NOW / 1000);
  for (const bad of [
    makeJwt({ aud: 'https://evil.example' }),
    makeJwt({ iss: 'https://evil.example' }),
    makeJwt({ email: 'x@proj.iam.gserviceaccount.com' }),
    makeJwt({ email_verified: false }),
    makeJwt({ exp: t - 301 }),
    makeJwt({ iat: t + 301 }),
    makeJwt({}, { key: other.privateKey }),
    makeJwt({}, { kid: 'nope' }),
    makeJwt({}, { alg: 'none' }),
    makeJwt().slice(0, -4) + 'AAAA',
    'a.b', '', null, 'x'.repeat(9000),
  ]) {
    assert.equal(await v(bad), false);
  }
  assert.equal(await v(makeJwt({ exp: t - 200 })), true, 'within 5 min skew');
  // unknown kid refetches at most once per gap
  assert.ok(f.calls.length <= 2);
  const down = verifier({ fetch: async () => { throw new Error('net'); } });
  assert.equal(await down(makeJwt()), false);
});

function envelope(n) {
  return JSON.stringify({
    message: { data: Buffer.from(JSON.stringify({ version: '1.0', packageName: PKG, eventTimeMillis: String(NOW), ...n })).toString('base64'), messageId: '1' },
    subscription: 'projects/p/subscriptions/s',
  });
}
const req = (jwt) => ({ headers: jwt === undefined ? {} : { authorization: `Bearer ${jwt}` } });

function fakePlay(states = {}) {
  return {
    down: false,
    gets: 0,
    async getPurchase(token) {
      this.gets++;
      if (this.down) throw Object.assign(new Error('x'), { code: 'upstream' });
      if (!(token in states)) throw Object.assign(new Error('x'), { code: 'invalid' });
      return { productLineItem: [{ productId: 'pack_supporter_01' }], purchaseStateContext: { purchaseState: states[token] } };
    },
  };
}

const owned = (token) => ({ tokenHash: sha256Hex(token), product: 'pack_supporter_01', packageName: PKG, state: 'owned', installs: ['ab'.repeat(16)], acked: true, updatedAt: 1 });

test('RTDN: 401 on missing, bad, expired, wrong-aud JWT; nothing changes', async () => {
  const store = createMemoryStore();
  await store.putToken(owned('tok_voided_aaaaaaa'));
  const h = createRtdnHandler({ store, play: fakePlay(), packageName: PKG, verifyPushJwt: verifier(), now: () => NOW });
  const text = envelope({ voidedPurchaseNotification: { purchaseToken: 'tok_voided_aaaaaaa', orderId: 'GPA.1', productType: 2, refundType: 1 } });
  const t = Math.floor(NOW / 1000);
  for (const r of [req(undefined), req('garbage'), req(makeJwt({ exp: t - 1000 })), req(makeJwt({ aud: 'https://other.example' })),
    { headers: { authorization: `Basic ${makeJwt()}` } }]) {
    assert.deepEqual(await h({ text, req: r }), { status: 401, body: { error: 'unauthorized' } });
  }
  assert.equal((await store.getToken(sha256Hex('tok_voided_aaaaaaa'))).state, 'owned');
});

test('RTDN: voided revokes idempotently; one-time cancel re-checks; junk acked; logs clean', async () => {
  const store = createMemoryStore();
  const logs = [];
  const play = fakePlay({ tok_cancel_aaaaaaa: 'CANCELLED', tok_still_aaaaaaaa: 'PURCHASED' });
  for (const t of ['tok_voided_aaaaaaa', 'tok_cancel_aaaaaaa', 'tok_still_aaaaaaaa']) await store.putToken(owned(t));
  const h = createRtdnHandler({
    store, play, packageName: PKG, verifyPushJwt: verifier(), now: () => NOW, log: (e, f) => logs.push(JSON.stringify([e, f])),
  });
  const auth = req(makeJwt());
  const voided = envelope({ voidedPurchaseNotification: { purchaseToken: 'tok_voided_aaaaaaa', orderId: 'GPA.1', productType: 2, refundType: 1 } });
  assert.equal((await h({ text: voided, req: auth })).status, 200);
  assert.equal((await h({ text: voided, req: auth })).status, 200, 'redelivery is fine');
  assert.equal((await store.getToken(sha256Hex('tok_voided_aaaaaaa'))).state, 'revoked');

  const unknown = envelope({ voidedPurchaseNotification: { purchaseToken: 'tok_never_seen_aa', productType: 2, refundType: 1 } });
  await h({ text: unknown, req: auth });
  const ph = await store.getToken(sha256Hex('tok_never_seen_aa'));
  assert.equal(ph.state, 'revoked');
  assert.equal(ph.product, null);

  const cancel = (tok) => envelope({ oneTimeProductNotification: { version: '1.0', notificationType: 2, purchaseToken: tok, sku: 'pack_supporter_01' } });
  await h({ text: cancel('tok_cancel_aaaaaaa'), req: auth });
  await h({ text: cancel('tok_still_aaaaaaaa'), req: auth });
  assert.equal((await store.getToken(sha256Hex('tok_cancel_aaaaaaa'))).state, 'revoked');
  assert.equal((await store.getToken(sha256Hex('tok_still_aaaaaaaa'))).state, 'owned', 'Play says purchased: kept');
  const gets = play.gets;
  await h({ text: envelope({ oneTimeProductNotification: { notificationType: 1, purchaseToken: 'tok_still_aaaaaaaa', sku: 'x' } }), req: auth });
  assert.equal(play.gets, gets, 'purchased notification needs no call');
  play.down = true;
  assert.equal((await h({ text: cancel('tok_still_aaaaaaaa'), req: auth })).status, 503, 'retry later when Play is down');

  for (const junk of ['{', JSON.stringify({ message: {} }), JSON.stringify({ message: { data: 'bm90IGpzb24=' } }),
    envelope({ packageName: 'com.other.app', voidedPurchaseNotification: { purchaseToken: 'tok_still_aaaaaaaa' } }),
    envelope({ testNotification: { version: '1.0' } })]) {
    assert.equal((await h({ text: junk, req: auth })).status, 200);
  }
  assert.equal((await store.getToken(sha256Hex('tok_still_aaaaaaaa'))).state, 'owned', 'foreign package ignored');
  for (const l of logs) assert.ok(!l.includes('tok_') && !l.includes('ab'.repeat(16)), l);
});

test('RTDN: purchased re-checks, stores owned and acks once; later verify issues the record', async () => {
  const { createVerifyHandler } = await import('../server/verify.js');
  const { createSigner } = await import('../server/sign.js');
  const { accountHash } = await import('../server/hash.js');
  const BUYER = 'ab'.repeat(16);
  const TOK = 'tok_pending_done_aa';
  const ps = {
    [TOK]: {
      productLineItem: [{ productId: 'pack_supporter_01' }], purchaseStateContext: { purchaseState: 'PENDING' },
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', obfuscatedExternalAccountId: accountHash(BUYER),
    },
    tok_unknown_prod_aa: { productLineItem: [{ productId: 'pack_nope_99' }], purchaseStateContext: { purchaseState: 'PURCHASED' } },
    tok_test_buy_aaaaaa: {
      productLineItem: [{ productId: 'pack_livery_01' }], purchaseStateContext: { purchaseState: 'PURCHASED' }, testPurchaseContext: {},
    },
  };
  const play = {
    gets: 0, acks: 0, ackFails: 0, down: false,
    async getPurchase(token) {
      this.gets++;
      if (this.down) throw Object.assign(new Error('x'), { code: 'upstream' });
      if (!(token in ps)) throw Object.assign(new Error('x'), { code: 'invalid' });
      return structuredClone(ps[token]);
    },
    async acknowledge(productId, token) {
      this.acks++;
      if (this.ackFails > 0) { this.ackFails--; throw Object.assign(new Error('x'), { code: 'upstream' }); }
      assert.equal(productId, 'pack_supporter_01');
      ps[token].acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
    },
  };
  const store = createMemoryStore();
  const logs = [];
  const h = createRtdnHandler({
    store, play, packageName: PKG, verifyPushJwt: verifier(), now: () => NOW, log: (e, f) => logs.push(JSON.stringify([e, f])),
  });
  const auth = req(makeJwt());
  const bought = (tok, sku = 'pack_supporter_01') => envelope({ oneTimeProductNotification: { version: '1.0', notificationType: 1, purchaseToken: tok, sku } });

  // Still pending at Play: nothing stored, nothing acked.
  assert.equal((await h({ text: bought(TOK), req: auth })).status, 200);
  assert.equal(await store.getToken(sha256Hex(TOK)), null);
  assert.equal(play.acks, 0);

  // Completes while the app is closed: stored owned (no installs) and acked once.
  ps[TOK].purchaseStateContext.purchaseState = 'PURCHASED';
  play.ackFails = 1;
  assert.equal((await h({ text: bought(TOK), req: auth })).status, 503, 'failed ack: Pub/Sub retries');
  assert.equal((await h({ text: bought(TOK), req: auth })).status, 200);
  assert.equal(play.acks, 2);
  const st = await store.getToken(sha256Hex(TOK));
  assert.deepEqual([st.state, st.product, st.installs, st.acked], ['owned', 'pack_supporter_01', [], true]);

  // Redelivery: no second ack, no Play call.
  const gets = play.gets;
  assert.equal((await h({ text: bought(TOK), req: auth })).status, 200);
  assert.equal(play.acks, 2);
  assert.equal(play.gets, gets);

  // Unknown product, test purchase in production, invalid token: ignored with 200.
  for (const tok of ['tok_unknown_prod_aa', 'tok_test_buy_aaaaaa', 'tok_not_at_play_aa']) {
    assert.equal((await h({ text: bought(tok), req: auth })).status, 200);
    assert.equal(await store.getToken(sha256Hex(tok)), null);
  }
  play.down = true;
  assert.equal((await h({ text: bought('tok_new_while_down'), req: auth })).status, 503);
  play.down = false;
  assert.equal(play.acks, 2);

  // The app opens later: verify issues the owned record, no further ack.
  const signer = createSigner({ keyId: 'dev-1', privateKeyPem: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  const verify = createVerifyHandler({ store, play, signer, packageName: PKG, now: () => NOW });
  const r = await verify({ ip: '1.1.1.1', text: JSON.stringify({ installId: BUYER, purchases: [{ product: 'pack_supporter_01', token: TOK }] }) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.records.map((x) => [x.state, x.installId]), [['owned', BUYER]]);
  assert.equal(play.acks, 2);
  assert.deepEqual((await store.getToken(sha256Hex(TOK))).installs, [BUYER]);
  assert.ok(!JSON.stringify(store).includes(TOK));
  for (const l of logs) assert.ok(!l.includes('tok_') && !l.includes(BUYER), l);
});

test('RTDN: purchased never revives a refund, drops a permanent ack failure, leaves the install cap to verify', async () => {
  const { createVerifyHandler, MAX_INSTALLS } = await import('../server/verify.js');
  const { createSigner } = await import('../server/sign.js');
  const purchased = () => ({
    productLineItem: [{ productId: 'pack_livery_01' }], purchaseStateContext: { purchaseState: 'PURCHASED' },
    acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', obfuscatedExternalAccountId: 'someone_else',
  });
  const ps = { tok_refunded_aaaaaa: purchased(), tok_ack_refused_aaa: purchased() };
  const play = {
    acks: 0,
    async getPurchase(token) { return structuredClone(ps[token]); },
    async acknowledge() { this.acks++; throw Object.assign(new Error('x'), { code: 'invalid' }); },
  };
  const store = createMemoryStore();
  const h = createRtdnHandler({ store, play, packageName: PKG, verifyPushJwt: verifier(), now: () => NOW });
  const auth = req(makeJwt());
  const bought = (tok) => envelope({ oneTimeProductNotification: { version: '1.0', notificationType: 1, purchaseToken: tok } });

  // A stored refund is final: no Play call result can bring it back.
  const hr = sha256Hex('tok_refunded_aaaaaa');
  await store.putToken({ tokenHash: hr, product: null, packageName: PKG, state: 'revoked', installs: [], acked: false, updatedAt: NOW });
  assert.equal((await h({ text: bought('tok_refunded_aaaaaa'), req: auth })).status, 200);
  assert.equal((await store.getToken(hr)).state, 'revoked');
  assert.equal(play.acks, 0);

  // Play refuses the ack for good: answered 200 so Pub/Sub stops redelivering.
  const ha = sha256Hex('tok_ack_refused_aaa');
  assert.equal((await h({ text: bought('tok_ack_refused_aaa'), req: auth })).status, 200);
  assert.equal(play.acks, 1);
  const st = await store.getToken(ha);
  assert.deepEqual([st.state, st.installs, st.acked], ['owned', [], false]);

  // The record carries no install: verify still enforces the cap for non-buyers.
  const signer = createSigner({ keyId: 'dev-1', privateKeyPem: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  const verify = createVerifyHandler({ store, play, signer, packageName: PKG, now: () => NOW });
  const ask = (i) => verify({
    ip: '1.1.1.1',
    text: JSON.stringify({ installId: i.toString(16).padStart(32, '0'), purchases: [{ product: 'pack_livery_01', token: 'tok_ack_refused_aaa' }] }),
  });
  for (let i = 0; i < MAX_INSTALLS; i++) assert.equal((await ask(i)).body.records.length, 1);
  const over = await ask(MAX_INSTALLS);
  assert.deepEqual(over.body.rejected, [{ product: 'pack_livery_01', reason: 'install_limit' }]);
  assert.equal((await store.getToken(ha)).installs.length, MAX_INSTALLS);
});

function voidedPlay(pages) {
  return {
    calls: [],
    async listVoided(q) {
      this.calls.push(q);
      return pages[q.pageToken || 'first'];
    },
  };
}

test('voided poll: pages, clamps to 30 days, marks revoked, idempotent, page cap', async () => {
  const store = createMemoryStore();
  await store.putToken(owned('tok_a_aaaaaaaaaaa'));
  await store.putToken(owned('tok_keep_aaaaaaaa'));
  const play = voidedPlay({
    first: { items: [{ purchaseToken: 'tok_a_aaaaaaaaaaa' }, {}, null], nextPageToken: 'p2' },
    p2: { items: [{ purchaseToken: 'tok_b_aaaaaaaaaaa' }], nextPageToken: null },
  });
  const r = await pollVoided({ play, store, packageName: PKG, sinceMs: 0, now: () => NOW });
  assert.deepEqual(r, { pages: 2, seen: 2, revoked: 2, more: false });
  assert.ok(play.calls[0].startTime >= NOW - 30 * 86400000, 'clamped to the API limit');
  assert.deepEqual(play.calls[1], { pageToken: 'p2' });
  assert.equal((await store.getToken(sha256Hex('tok_a_aaaaaaaaaaa'))).state, 'revoked');
  assert.equal((await store.getToken(sha256Hex('tok_b_aaaaaaaaaaa'))).state, 'revoked');
  assert.equal((await store.getToken(sha256Hex('tok_keep_aaaaaaaa'))).state, 'owned');
  const again = await pollVoided({ play, store, packageName: PKG, sinceMs: 0, now: () => NOW });
  assert.equal(again.revoked, 0, 'idempotent');

  const loop = { calls: 0, async listVoided() { this.calls++; return { items: [], nextPageToken: 'again' }; } };
  const cap = await pollVoided({ play: loop, store, packageName: PKG, sinceMs: NOW - 1000, now: () => NOW });
  assert.equal(loop.calls, 20);
  assert.equal(cap.more, true);
});

test('voided-poll route: scheduler JWT with its own audience', async () => {
  const store = createMemoryStore();
  await store.putToken(owned('tok_a_aaaaaaaaaaa'));
  const play = voidedPlay({ first: { items: [{ purchaseToken: 'tok_a_aaaaaaaaaaa' }], nextPageToken: null } });
  const POLL_AUD = 'https://purchase.example.run/v1/voided-poll';
  const route = createVoidedPollHandler({
    store, play, packageName: PKG, now: () => NOW,
    verifyPollJwt: verifier({ audience: POLL_AUD, email: 'sched@proj.iam.gserviceaccount.com' }),
  });
  assert.equal((await route({ text: '{}', req: req(makeJwt()) })).status, 401, 'push token is not a poll token');
  const good = makeJwt({ aud: POLL_AUD, email: 'sched@proj.iam.gserviceaccount.com' });
  const r = await route({ text: '{}', req: req(good) });
  assert.equal(r.status, 200);
  assert.equal(r.body.revoked, 1);
  const failing = createVoidedPollHandler({
    store, packageName: PKG, now: () => NOW, verifyPollJwt: async () => true,
    play: { async listVoided() { throw Object.assign(new Error('x'), { code: 'upstream' }); } },
  });
  assert.deepEqual(await failing({ text: '{}', req: req('x') }), { status: 503, body: { error: 'upstream' } });
});

test('index.js starts with a full env', async () => {
  const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  const sa = JSON.stringify({ client_email: 'sa@p.iam.gserviceaccount.com', private_key: rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  const entry = fileURLToPath(new URL('../server/index.js', import.meta.url));
  const child = spawn(process.execPath, [entry], {
    env: {
      PORT: '0', AUTH: 'key', PACKAGE_NAME: PKG, SIGNING_KEY_ID: 'k1', SIGNING_KEY_PEM: ec.replace(/\n/g, '\\n'), PLAY_SERVICE_ACCOUNT_JSON: sa,
      PUSH_AUDIENCE: AUD, PUSH_SA_EMAIL: SA, POLL_AUDIENCE: 'p', POLL_SA_EMAIL: 's@x', STORE: 'memory',
    },
  });
  let out = '';
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no start')), 5000);
      child.stdout.on('data', (d) => { out += d; if (out.includes('"listening"')) { clearTimeout(timer); resolve(); } });
      child.on('exit', () => { clearTimeout(timer); reject(new Error('exited')); });
    });
    assert.ok(!out.includes('PRIVATE'));
  } finally {
    child.kill('SIGTERM');
  }
});
