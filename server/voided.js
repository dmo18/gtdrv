import { createPublicKey, verify as cryptoVerify } from 'node:crypto';
import { sha256Hex, safeEqual } from './hash.js';
import { isProductId } from '../src/core/billing/catalog.js';

// Refunds and revocations: voided purchases poll, RTDN push endpoint and the
// Google OIDC JWT check that protects both. Formats are noted in play.js.
const DAY = 86400000;
const MAX_PAGES = 20;
const ACKED = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

async function revokeHash(store, h, packageName, now) {
  if (await store.markRevoked(h)) return true;
  if (await store.getToken(h)) return false;
  // Unknown token: keep a revoked placeholder (product unknown) so a later
  // verify of this token answers with a revocation.
  await store.putToken({ tokenHash: h, product: null, packageName, state: 'revoked', installs: [], acked: false, updatedAt: now() });
  return true;
}

/** Pages through Play voided purchases since sinceMs (clamped to the 30 day API limit). */
export async function pollVoided({ play, store, sinceMs, packageName, now = Date.now }) {
  const floor = now() - 30 * DAY + 5 * 60000;
  const startTime = Math.max(Number.isFinite(sinceMs) ? sinceMs : floor, floor);
  let pageToken = null;
  let pages = 0;
  let seen = 0;
  let revoked = 0;
  do {
    const page = await play.listVoided(pageToken ? { pageToken } : { startTime });
    pages++;
    for (const v of page.items) {
      if (!v || typeof v.purchaseToken !== 'string' || !v.purchaseToken) continue;
      seen++;
      if (await revokeHash(store, sha256Hex(v.purchaseToken), packageName, now)) revoked++;
    }
    pageToken = page.nextPageToken;
  } while (pageToken && pages < MAX_PAGES);
  return { pages, seen, revoked, more: !!pageToken };
}

/*
 * Google-signed OIDC JWT check (Pub/Sub push or Cloud Scheduler).
 * RS256 against Google's JWKS (fetched via the injected fetch, cached),
 * iss is a Google issuer, aud equals the configured audience, email equals
 * the configured service account and is verified, exp/iat with 5 min skew.
 * Returns true or false; never throws for bad input.
 */
export function createGoogleJwtVerifier({
  audience, email, fetch = globalThis.fetch, now = Date.now, jwksUrl = GOOGLE_JWKS_URL,
  cacheMs = 3600000, refetchGapMs = 60000, skewSec = 300,
}) {
  if (!audience || !email) throw new Error('audience and email required');
  let keys = null; // Map kid -> KeyObject
  let fetchedAt = -Infinity;
  let inflight = null;

  async function loadKeys() {
    const res = await fetch(jwksUrl, { redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('jwks');
    const j = await res.json();
    const m = new Map();
    for (const k of (j && Array.isArray(j.keys) ? j.keys : [])) {
      if (!k || k.kty !== 'RSA' || typeof k.kid !== 'string') continue;
      try {
        m.set(k.kid, createPublicKey({ key: { kty: 'RSA', n: k.n, e: k.e }, format: 'jwk' }));
      } catch { /* skip bad key */ }
    }
    keys = m;
    fetchedAt = now();
  }

  async function keyFor(kid) {
    const age = now() - fetchedAt;
    const stale = !keys || age >= cacheMs;
    const missing = keys && !keys.has(kid) && age >= refetchGapMs;
    if (stale || missing) {
      if (!inflight) inflight = loadKeys().finally(() => { inflight = null; });
      try {
        await inflight;
      } catch {
        if (!keys) return null;
      }
    }
    return keys ? keys.get(kid) || null : null;
  }

  const parse = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
  const B64U = /^[A-Za-z0-9_-]+$/;

  return async function verifyJwt(jwt) {
    try {
      if (typeof jwt !== 'string' || jwt.length > 8192) return false;
      const parts = jwt.split('.');
      if (parts.length !== 3 || !parts.every((p) => B64U.test(p))) return false;
      const head = parse(parts[0]);
      if (!head || head.alg !== 'RS256' || typeof head.kid !== 'string') return false;
      const key = await keyFor(head.kid);
      if (!key) return false;
      const ok = cryptoVerify('sha256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'));
      if (!ok) return false;
      const c = parse(parts[1]);
      if (!c || typeof c !== 'object') return false;
      if (!GOOGLE_ISSUERS.includes(c.iss)) return false;
      if (typeof c.aud !== 'string' || !safeEqual(c.aud, audience)) return false;
      if (typeof c.email !== 'string' || !safeEqual(c.email, email) || c.email_verified !== true) return false;
      const t = Math.floor(now() / 1000);
      if (!Number.isFinite(c.exp) || c.exp + skewSec < t) return false;
      if (!Number.isFinite(c.iat) || c.iat - skewSec > t) return false;
      return true;
    } catch {
      return false;
    }
  };
}

function bearer(req) {
  const h = req && req.headers && req.headers.authorization;
  if (typeof h !== 'string') return null;
  const m = /^Bearer ([^\s]+)$/.exec(h);
  return m ? m[1] : null;
}

const UNAUTH = { status: 401, body: { error: 'unauthorized' } };
const OK = { status: 200, body: { ok: true } };

/*
 * POST /v1/rtdn (Pub/Sub push). Idempotent; answers 200 quickly so Pub/Sub
 * does not redeliver. Malformed or foreign messages are acknowledged and
 * dropped (a retry could not fix them). 503 only when Play is down during a
 * needed re-check, so Pub/Sub retries later.
 */
export function createRtdnHandler({
  store, verifyPushJwt, play, packageName, allowTestPurchases = false, now = Date.now, log = () => {},
}) {
  const upstream = (kind) => {
    log('rtdn', { kind, code: 'upstream' });
    return { status: 503, body: { error: 'upstream' } };
  };

  /*
   * ONE_TIME_PRODUCT_PURCHASED: a pending purchase can complete while the app
   * stays closed; unacknowledged for 3 days, Google refunds it. Re-check with
   * Play, store it as owned (no installs yet) and acknowledge. The purchase
   * stays bound to the buyer through obfuscatedExternalAccountId; the next
   * client verify issues the record as usual. Returns a response only when
   * Pub/Sub should retry (Play down or ack failed), else null.
   */
  async function onPurchased(token) {
    const h = sha256Hex(token);
    const stored = await store.getToken(h);
    if (stored && (stored.state === 'revoked' || (stored.state === 'owned' && stored.acked))) return null;
    if (stored && stored.packageName !== packageName) return null;
    let p;
    try {
      p = await play.getPurchase(token);
    } catch (e) {
      if (e && e.code === 'invalid') return null;
      return upstream('otp_purchased');
    }
    if (!p || typeof p !== 'object') return null;
    if (typeof p.packageName === 'string' && p.packageName !== packageName) return null;
    const items = Array.isArray(p.productLineItem) ? p.productLineItem : [];
    const product = items.length === 1 && items[0] ? items[0].productId : null;
    if (!isProductId(product)) return null;
    if (stored && stored.product !== null && stored.product !== product) return null;
    if (p.testPurchaseContext && !allowTestPurchases) return null;
    if (!p.purchaseStateContext || p.purchaseStateContext.purchaseState !== 'PURCHASED') return null;
    const playAcked = p.acknowledgementState === ACKED;
    if (!stored || stored.state !== 'owned' || stored.product !== product || (playAcked && !stored.acked)) {
      await store.putToken({
        tokenHash: h, product, packageName, state: 'owned',
        installs: stored ? stored.installs : [], acked: playAcked || !!(stored && stored.acked), updatedAt: now(),
      });
    }
    const cur = await store.getToken(h);
    if (!cur || cur.state !== 'owned' || cur.acked || playAcked) return null;
    try {
      await play.acknowledge(product, token);
    } catch (e) {
      log('ack_failed', { attempt: 0, code: (e && e.code) || 'unknown' });
      // Play refused for good (400, 404, 410): a retry cannot fix it, and a
      // 503 would make Pub/Sub redeliver it for days. The next verify retries.
      if (e && e.code === 'invalid') return null;
      return upstream('otp_purchased');
    }
    const fresh = await store.getToken(h);
    if (fresh) await store.putToken({ ...fresh, acked: true, updatedAt: now() });
    return null;
  }

  return async function rtdnRoute({ text, req }) {
    if (!(await verifyPushJwt(bearer(req)))) return UNAUTH;
    let n;
    try {
      const env = JSON.parse(text);
      const data = env && env.message && env.message.data;
      if (typeof data !== 'string') throw new Error('shape');
      n = JSON.parse(Buffer.from(data, 'base64').toString('utf8'));
      if (!n || typeof n !== 'object') throw new Error('shape');
    } catch {
      log('rtdn', { kind: 'malformed' });
      return OK;
    }
    if (n.packageName !== packageName) {
      log('rtdn', { kind: 'foreign_package' });
      return OK;
    }
    const v = n.voidedPurchaseNotification;
    if (v && typeof v === 'object') {
      if (typeof v.purchaseToken === 'string' && v.purchaseToken) {
        await revokeHash(store, sha256Hex(v.purchaseToken), packageName, now);
      }
      log('rtdn', { kind: 'voided' });
      return OK;
    }
    const o = n.oneTimeProductNotification;
    if (o && typeof o === 'object') {
      // 1 = ONE_TIME_PRODUCT_PURCHASED: store and acknowledge (onPurchased).
      // 2 = ONE_TIME_PRODUCT_CANCELED. Re-check with Play before revoking.
      if (o.notificationType === 1 && typeof o.purchaseToken === 'string' && o.purchaseToken) {
        const retry = await onPurchased(o.purchaseToken);
        if (retry) return retry;
      }
      if (o.notificationType === 2 && typeof o.purchaseToken === 'string' && o.purchaseToken) {
        let p = null;
        try {
          p = await play.getPurchase(o.purchaseToken);
        } catch (e) {
          if (!e || e.code !== 'invalid') return upstream('otp_canceled');
        }
        const st = p && p.purchaseStateContext && p.purchaseStateContext.purchaseState;
        if (!p || st === 'CANCELLED') await revokeHash(store, sha256Hex(o.purchaseToken), packageName, now);
      }
      log('rtdn', { kind: 'one_time', type: Number(o.notificationType) || 0 });
      return OK;
    }
    log('rtdn', { kind: 'other' });
    return OK;
  };
}

/** POST /v1/voided-poll (Cloud Scheduler with its own OIDC audience and account). */
export function createVoidedPollHandler({
  store, verifyPollJwt, play, packageName, lookbackMs = 7 * DAY, now = Date.now, log = () => {},
}) {
  return async function voidedPollRoute({ req }) {
    if (!(await verifyPollJwt(bearer(req)))) return UNAUTH;
    try {
      const r = await pollVoided({ play, store, packageName, sinceMs: now() - lookbackMs, now });
      log('voided_poll', r);
      return { status: 200, body: r };
    } catch (e) {
      log('voided_poll', { code: (e && e.code) || 'error' });
      return { status: 503, body: { error: 'upstream' } };
    }
  };
}
