import { createServer } from './http.js';
import { createLimiter, createPlayBudget } from './ratelimit.js';
import { createMemoryStore, createFileStore } from './store.js';
import { createFirestoreStore } from './store-firestore.js';
import { createGoogleAuth, createMetadataAuth, PUBLISHER_SCOPE, DATASTORE_SCOPE } from './google-auth.js';
import { createPlayClient } from './play.js';
import { createSigner } from './sign.js';
import { createVerifyHandler } from './verify.js';
import { createGoogleJwtVerifier, createRtdnHandler, createVoidedPollHandler } from './voided.js';

// Purchase server entry. All configuration comes from env (see .env.example).
// Errors name the variable, never its value. Secrets are never logged.
function fail(msg) {
  process.stderr.write(`config error: ${msg}\n`);
  process.exit(1);
}

function need(env, name) {
  const v = env[name];
  if (typeof v !== 'string' || v.trim() === '') fail(`missing required env ${name}`);
  return v.trim();
}

// Optional positive integer env with a default.
function count(env, name, def) {
  const v = env[name];
  if (v === undefined || String(v).trim() === '') return def;
  const n = Number(String(v).trim());
  if (!Number.isInteger(n) || n < 1 || n > 1000000) fail(`${name} must be an integer 1..1000000`);
  return n;
}

async function main(env) {
  const packageName = need(env, 'PACKAGE_NAME');
  if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(packageName)) fail('PACKAGE_NAME is not a valid package name');
  const keyId = need(env, 'SIGNING_KEY_ID');
  const pem = need(env, 'SIGNING_KEY_PEM').replace(/\\n/g, '\n');
  const authMode = need(env, 'AUTH');
  if (!['metadata', 'key'].includes(authMode)) fail("AUTH must be 'metadata' or 'key'");
  const saText = authMode === 'key' ? need(env, 'PLAY_SERVICE_ACCOUNT_JSON') : null;
  const pushAud = need(env, 'PUSH_AUDIENCE');
  const pushEmail = need(env, 'PUSH_SA_EMAIL');
  const pollAud = need(env, 'POLL_AUDIENCE');
  const pollEmail = need(env, 'POLL_SA_EMAIL');
  const storeKind = need(env, 'STORE');
  if (!['memory', 'file', 'firestore'].includes(storeKind)) fail("STORE must be 'memory', 'file' or 'firestore'");
  const projectId = storeKind === 'firestore' ? need(env, 'FIRESTORE_PROJECT_ID') : null;
  const filePath = storeKind === 'file' ? need(env, 'FILE_STORE_PATH') : null;
  const port = env.PORT ? Number(env.PORT) : 8080;
  if (!Number.isInteger(port) || port < 0 || port > 65535) fail('PORT must be an integer 0..65535');
  const allowTestPurchases = env.ALLOW_TEST_PURCHASES === '1';
  const trustProxy = env.TRUST_PROXY === '1';
  // Google Play lookups per minute (not requests): per IP, per install, all clients.
  const playPerIp = count(env, 'PLAY_LOOKUPS_PER_IP', 60);
  const playPerInstall = count(env, 'PLAY_LOOKUPS_PER_INSTALL', 40);
  const playGlobal = count(env, 'PLAY_LOOKUPS_GLOBAL', 3000);
  // One request may carry 20 purchases; a smaller budget would starve the
  // later purchases of a player forever.
  for (const [name, v] of [['PLAY_LOOKUPS_PER_IP', playPerIp], ['PLAY_LOOKUPS_PER_INSTALL', playPerInstall], ['PLAY_LOOKUPS_GLOBAL', playGlobal]]) {
    if (v < 20) fail(`${name} must be at least 20`);
  }

  let signer;
  try {
    signer = createSigner({ keyId, privateKeyPem: pem });
  } catch (e) {
    fail(e.message.startsWith('SIGNING_') ? e.message : 'SIGNING_KEY_PEM is not usable');
  }
  const scope = storeKind === 'firestore' ? `${PUBLISHER_SCOPE} ${DATASTORE_SCOPE}` : PUBLISHER_SCOPE;
  let auth;
  if (authMode === 'metadata') {
    auth = createMetadataAuth({ scope });
  } else {
    let credentials;
    try {
      credentials = JSON.parse(saText);
    } catch {
      fail('PLAY_SERVICE_ACCOUNT_JSON is not valid JSON');
    }
    try {
      auth = createGoogleAuth({ credentials, scope });
    } catch {
      fail('PLAY_SERVICE_ACCOUNT_JSON needs client_email and an RSA private_key');
    }
  }

  const log = (event, fields = {}) => {
    process.stdout.write(`${JSON.stringify({ t: Date.now(), event, ...fields })}\n`);
  };
  let store;
  if (storeKind === 'file') store = await createFileStore(filePath);
  else if (storeKind === 'firestore') {
    try {
      store = createFirestoreStore({ projectId, getAccessToken: auth.getAccessToken });
    } catch {
      fail('FIRESTORE_PROJECT_ID is not a valid project id');
    }
  } else store = createMemoryStore();
  const play = createPlayClient({ packageName, getAccessToken: auth.getAccessToken });
  const routes = {
    '/v1/verify': createVerifyHandler({
      store, play, signer, packageName, allowTestPurchases, log,
      installLimiter: createLimiter({ limit: 20, windowMs: 60000 }),
      playBudget: createPlayBudget({ perIp: playPerIp, perInstall: playPerInstall, global: playGlobal, windowMs: 60000 }),
    }),
    '/v1/rtdn': createRtdnHandler({
      store, play, packageName, allowTestPurchases, log,
      verifyPushJwt: createGoogleJwtVerifier({ audience: pushAud, email: pushEmail }),
    }),
    '/v1/voided-poll': createVoidedPollHandler({
      store, play, packageName, log,
      verifyPollJwt: createGoogleJwtVerifier({ audience: pollAud, email: pollEmail }),
    }),
  };
  const server = createServer({ routes, limiter: createLimiter({ limit: 60, windowMs: 60000 }), log, trustProxy });
  server.listen(port, () => log('listening', { port, store: storeKind, testPurchases: allowTestPurchases }));
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main(process.env).catch(() => fail('startup failed'));
