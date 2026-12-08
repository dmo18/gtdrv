import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMetadataAuth } from '../server/google-auth.js';
import { createServer } from '../server/http.js';
import { createLimiter } from '../server/ratelimit.js';

const URL_ = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';

function fakeFetch(replies) {
  const calls = [];
  const f = async (url, opts) => {
    calls.push({ url, opts });
    const r = replies.length > 1 ? replies.shift() : replies[0];
    if (r instanceof Error) throw r;
    return r;
  };
  f.calls = calls;
  return f;
}
const ok = (body) => ({ ok: true, json: async () => body });

test('metadata auth: request shape and caching', async () => {
  let t = 1000000;
  const f = fakeFetch([ok({ access_token: 'tok1', expires_in: 3600 }), ok({ access_token: 'tok2', expires_in: 3600 })]);
  const a = createMetadataAuth({ fetch: f, now: () => t });
  assert.equal(await a.getAccessToken(), 'tok1');
  assert.equal(f.calls[0].url, `${URL_}?scopes=${encodeURIComponent('https://www.googleapis.com/auth/androidpublisher')}`);
  // Both scopes are asked for when Firestore is used; a bad scope is refused.
  const f2 = fakeFetch([ok({ access_token: 'tok3', expires_in: 3600 })]);
  const both = 'https://www.googleapis.com/auth/androidpublisher https://www.googleapis.com/auth/datastore';
  await createMetadataAuth({ fetch: f2, scope: both }).getAccessToken();
  assert.equal(f2.calls[0].url, `${URL_}?scopes=${both.split(' ').map(encodeURIComponent).join(',')}`);
  assert.throws(() => createMetadataAuth({ fetch: f2, scope: 'x&audience=evil' }), (e) => e.code === 'bad_scope');
  assert.throws(() => createMetadataAuth({ fetch: f2, scope: '' }), (e) => e.code === 'bad_scope');
  assert.equal(f.calls[0].opts.headers['Metadata-Flavor'], 'Google');
  assert.equal(f.calls[0].opts.redirect, 'error');
  t += 3500 * 1000;
  assert.equal(await a.getAccessToken(), 'tok1');
  assert.equal(f.calls.length, 1);
  t += 100 * 1000; // past expiry minus 60 s
  assert.equal(await a.getAccessToken(), 'tok2');
  assert.equal(f.calls.length, 2);
});

test('metadata auth: error codes', async () => {
  const code = async (reply) => {
    const a = createMetadataAuth({ fetch: fakeFetch([reply]) });
    try {
      await a.getAccessToken();
    } catch (e) {
      assert.ok(!String(e.message).includes('secret'));
      return e.code;
    }
    return null;
  };
  assert.equal(await code(new Error('net secret')), 'auth_unreachable');
  assert.equal(await code({ ok: false, json: async () => ({}) }), 'auth_failed');
  assert.equal(await code({ ok: true, json: async () => { throw new Error('x'); } }), 'auth_failed');
  assert.equal(await code(ok({ expires_in: 5 })), 'auth_failed');
  assert.equal(await code(ok({ access_token: '' })), 'auth_failed');
});

const idx = fileURLToPath(new URL('../server/index.js', import.meta.url));
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const baseEnv = {
  PATH: process.env.PATH,
  PORT: '0',
  PACKAGE_NAME: 'com.example.game',
  SIGNING_KEY_ID: 'k1',
  SIGNING_KEY_PEM: ec.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  PUSH_AUDIENCE: 'https://x/v1/rtdn',
  PUSH_SA_EMAIL: 'a@b.iam.gserviceaccount.com',
  POLL_AUDIENCE: 'https://x/v1/voided-poll',
  POLL_SA_EMAIL: 'c@d.iam.gserviceaccount.com',
  STORE: 'memory',
};

test('index.js: AUTH is required and validated', () => {
  let r = spawnSync(process.execPath, [idx], { env: baseEnv, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /AUTH/);
  r = spawnSync(process.execPath, [idx], { env: { ...baseEnv, AUTH: 'nope' }, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /AUTH/);
  r = spawnSync(process.execPath, [idx], { env: { ...baseEnv, AUTH: 'key' }, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /PLAY_SERVICE_ACCOUNT_JSON/);
});

test('index.js: AUTH=metadata starts without a key file', async () => {
  const child = spawn(process.execPath, [idx], { env: { ...baseEnv, AUTH: 'metadata' } });
  let out = '';
  let err = '';
  child.stderr.on('data', (c) => { err += c; });
  const up = await new Promise((resolve) => {
    child.stdout.on('data', (c) => {
      out += c;
      if (out.includes('"listening"')) resolve(true);
    });
    child.on('exit', () => resolve(false));
  });
  child.kill('SIGTERM');
  assert.ok(up, err);
  assert.ok(!err.includes('PLAY_SERVICE_ACCOUNT_JSON'));
});

test('http: GET /healthz is 200, other GETs 404, still rate limited', async () => {
  const srv = createServer({
    routes: { '/v1/verify': async () => ({ status: 200, body: {} }) },
    limiter: createLimiter({ limit: 2, windowMs: 60000 }),
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    let r = await fetch(`${base}/healthz`);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
    r = await fetch(`${base}/v1/verify`);
    assert.equal(r.status, 404);
    r = await fetch(`${base}/other`);
    assert.equal(r.status, 404);
    r = await fetch(`${base}/healthz`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 404);
    r = await fetch(`${base}/healthz`);
    assert.equal(r.status, 200);
    r = await fetch(`${base}/healthz`);
    assert.equal(r.status, 429);
  } finally {
    srv.closeAllConnections();
    await new Promise((r) => srv.close(r));
  }
});
