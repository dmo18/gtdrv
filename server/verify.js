import { parseVerifyBody } from './validate.js';
import { sha256Hex, accountHash, safeEqual } from './hash.js';

// POST /v1/verify. See docs/PLAN_BILLING.md (Wire contract). Used for a new
// purchase, restore and reconcile alike; every step is idempotent.
// Logging: event names and short codes only. Never tokens, install ids or bodies.
export const MAX_INSTALLS = 10;
const ACKED = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';

class Upstream extends Error {}

export function createVerifyHandler({
  store, play, signer, packageName, installLimiter, playBudget, allowTestPurchases = false, now = Date.now, log = () => {},
}) {
  const bad = (error, status = 400) => ({ status, body: { error } });

  async function getPurchase(token) {
    try {
      return { p: await play.getPurchase(token) };
    } catch (e) {
      if (e && e.code === 'invalid') return { invalid: true };
      log('play_error', { op: 'get', code: (e && e.code) || 'unknown' });
      throw new Upstream();
    }
  }

  async function acknowledge(product, token) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await play.acknowledge(product, token);
        return true;
      } catch (e) {
        log('ack_failed', { attempt, code: (e && e.code) || 'unknown' });
      }
    }
    return false;
  }

  async function markRevoked(h, product) {
    if (!(await store.markRevoked(h)) && !(await store.getToken(h))) {
      await store.putToken({ tokenHash: h, product, packageName, state: 'revoked', installs: [], acked: false, updatedAt: now() });
    }
  }

  async function one(ip, installId, { product, token }, out) {
    const h = sha256Hex(token);
    const reject = (reason) => out.rejected.push({ product, reason });
    const revoked = () => out.records.push(signer.sign({ product, installId, tokenHash: h, state: 'revoked', issuedAt: now() }));

    const stored = await store.getToken(h);
    if (stored) {
      if (stored.packageName !== packageName) return reject('wrong_package');
      // Placeholders written by the voided poll have product null.
      if (stored.product !== null && stored.product !== product) return reject('token_mismatch');
      if (stored.state === 'revoked') return revoked();
    }

    // Only Play lookups spend the budget. When it runs out mid-request the
    // rest are answered 'busy' (client retries later), not a 429 for all.
    if (playBudget && !playBudget.take(ip, installId)) {
      out.busy++;
      return reject('busy');
    }
    const { p, invalid } = await getPurchase(token);
    if (invalid) return reject('invalid_token');
    if (typeof p.packageName === 'string' && p.packageName !== packageName) return reject('wrong_package');
    const items = Array.isArray(p.productLineItem) ? p.productLineItem : [];
    if (items.length !== 1 || !items[0] || items[0].productId !== product) return reject('wrong_product');
    if (p.testPurchaseContext && !allowTestPurchases) return reject('test_purchase');
    // The account id names the install that bought. Another install holding
    // the token is a restore (reinstall, new phone, cleared data): allowed, but
    // only within the install cap. The buying install is never capped out.
    const buyer = typeof p.obfuscatedExternalAccountId === 'string'
      && safeEqual(p.obfuscatedExternalAccountId, accountHash(installId));

    const state = p.purchaseStateContext && p.purchaseStateContext.purchaseState;
    if (state === 'PENDING') {
      if (!stored) {
        await store.putToken({ tokenHash: h, product, packageName, state: 'pending', installs: [], acked: false, updatedAt: now() });
      }
      out.pending.push(product);
      return;
    }
    if (state === 'CANCELLED') {
      await markRevoked(h, product);
      return revoked();
    }
    if (state !== 'PURCHASED') return reject('unknown_state');

    const playAcked = p.acknowledgementState === ACKED;
    if (!stored || stored.state !== 'owned' || stored.product !== product) {
      await store.putToken({
        tokenHash: h, product, packageName, state: 'owned',
        installs: stored ? stored.installs : [], acked: playAcked || !!(stored && stored.acked), updatedAt: now(),
      });
    }
    const add = await store.addInstall(h, installId, MAX_INSTALLS);
    // A refund that landed while this request was running wins: the stores
    // keep 'revoked' through putToken, so re-read before granting.
    const cur = await store.getToken(h);
    if (!cur || cur.state === 'revoked') return revoked();
    if (!add.ok && !buyer) return reject('install_limit');

    if (!playAcked) {
      if (!cur.acked) {
        // A failed ack still grants: Play refunds unacknowledged purchases
        // after 3 days, the voided poll then revokes. The next verify retries.
        if (await acknowledge(product, token)) {
          const fresh = await store.getToken(h);
          if (fresh) await store.putToken({ ...fresh, acked: true, updatedAt: now() });
        }
      }
    }
    out.records.push(signer.sign({ product, installId, tokenHash: h, state: 'owned', issuedAt: now() }));
  }

  return async function verifyRoute({ text, ip }) {
    const parsed = parseVerifyBody(text);
    if (!parsed.ok) return bad(parsed.error);
    const { installId, purchases, known } = parsed.value;
    if (installLimiter && !installLimiter.allow(installId)) return bad('rate_limited', 429);
    const out = { records: [], pending: [], rejected: [], busy: 0 };
    try {
      for (const pur of purchases) await one(ip, installId, pur, out);
      // Refunds of purchases the store no longer lists: answer only from our
      // own records, never from Play, and only with a revocation.
      const sent = new Set(out.records.map((r) => r.tokenHash + ':' + r.product));
      for (const k of known) {
        if (sent.has(k.tokenHash + ':' + k.product)) continue;
        const st = await store.getToken(k.tokenHash);
        if (!st || st.state !== 'revoked' || st.packageName !== packageName) continue;
        if (st.product !== null && st.product !== k.product) continue;
        out.records.push(signer.sign({ product: k.product, installId, tokenHash: k.tokenHash, state: 'revoked', issuedAt: now() }));
      }
    } catch (e) {
      if (e instanceof Upstream) return bad('upstream', 503);
      throw e;
    }
    log('verify', {
      n: purchases.length, owned: out.records.length, pending: out.pending.length, rejected: out.rejected.length, busy: out.busy,
    });
    const { records, pending, rejected } = out;
    return { status: 200, body: { records, pending, rejected } };
  };
}
