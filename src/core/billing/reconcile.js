// Reconciliation of store purchases with signed server records (docs/PLAN_BILLING.md).
// Pure: no DOM, no clock. The network call (`post`) and WebCrypto (`subtle`) are injected.
// Offline keeps everything. Online, only records that verify and belong to this
// install are kept or added; revocations from the server are applied. Idempotent.
import { isProductId } from './catalog.js';
import { sanitizeEntitlements, upsertRecord, ownedProducts, validInstallId } from './entitlements.js';
import { verifyRecord, verifiedEntitlements } from './verify.js';

export const MAX_PURCHASES = 20;
const MAX_TOKEN = 4096;
const MAX_RESPONSE_RECORDS = 64;
const MAX_LIST = 32;
const MAX_REASON = 64;
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const field = (o, k) => (o && typeof o === 'object' && hasOwn(o, k) ? o[k] : undefined);

/** Purchased (never pending) store purchases for known products, deduped by token, capped. */
export function purchasesToSend(storePurchases) {
  const out = [];
  if (!Array.isArray(storePurchases)) return out;
  const seen = new Set();
  for (const p of storePurchases) {
    if (out.length >= MAX_PURCHASES) break;
    const product = field(p, 'product');
    const token = field(p, 'token');
    if (field(p, 'state') !== 'purchased' || !isProductId(product)) continue;
    if (typeof token !== 'string' || token.length === 0 || token.length > MAX_TOKEN || seen.has(token)) continue;
    seen.add(token);
    out.push({ product, token });
  }
  return out;
}

function productList(raw) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < raw.length && i < MAX_LIST; i++) {
    if (isProductId(raw[i]) && !out.includes(raw[i])) out.push(raw[i]);
  }
  return out;
}

function rejectedList(raw) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < raw.length && i < MAX_LIST; i++) {
    const product = field(raw[i], 'product');
    if (!isProductId(product)) continue;
    const reason = field(raw[i], 'reason');
    out.push({ product, reason: typeof reason === 'string' ? reason.slice(0, MAX_REASON) : 'unknown' });
  }
  return out;
}

const MAX_KNOWN = 20;

// Owned records this install already holds, by token hash: the store stops
// listing a refunded purchase, so this is how its revocation still arrives.
async function knownToSend(ent, keys, subtle, installId) {
  const out = [];
  if (!validInstallId(installId)) return out;
  const v = await verifiedEntitlements(ent, keys, subtle, installId);
  for (const r of v.records) {
    if (out.length >= MAX_KNOWN) break;
    if (r.state === 'owned') out.push({ product: r.product, tokenHash: r.tokenHash });
  }
  return out;
}

const sameEnt = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * @returns {Promise<{ent, changed, offline, pending, rejected, owned}>} never rejects.
 */
export async function reconcile({ ent, installId, storePurchases, post, keys, subtle } = {}) {
  const before = sanitizeEntitlements(ent);
  const offline = async () => {
    const v = await verifiedEntitlements(before, keys, subtle, installId);
    return { ent: sanitizeEntitlements(before), changed: false, offline: true, pending: [], rejected: [], owned: ownedProducts(v, installId) };
  };
  if (!Array.isArray(storePurchases) || typeof post !== 'function' || !validInstallId(installId)) return offline();

  const purchases = purchasesToSend(storePurchases);
  const known = await knownToSend(before, keys, subtle, installId);
  let res = null;
  if (purchases.length > 0 || known.length > 0) {
    const body = known.length > 0 ? { installId, purchases, known } : { installId, purchases };
    try { res = await post(body); } catch { res = null; }
    if (!res || typeof res !== 'object' || Array.isArray(res)) return offline();
  }

  const out = await verifiedEntitlements(before, keys, subtle, installId);
  const records = field(res, 'records');
  if (Array.isArray(records)) {
    for (let i = 0; i < records.length && i < MAX_RESPONSE_RECORDS; i++) {
      const r = records[i];
      if (field(r, 'installId') !== installId) continue;
      if (await verifyRecord(r, keys, subtle)) upsertRecord(out, r);
    }
  }
  return {
    ent: out,
    changed: !sameEnt(before, out),
    offline: false,
    pending: productList(field(res, 'pending')),
    rejected: rejectedList(field(res, 'rejected')),
    owned: ownedProducts(out, installId),
  };
}
