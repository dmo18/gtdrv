import { isProductId, productById } from '../src/core/billing/catalog.js';

const MAX_BODY = 4096;
const MAX_PURCHASES = 20;
const ID_RE = /^[0-9a-f]{32}$/;
const TOKEN_RE = /^[A-Za-z0-9._-]+$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function exactKeys(o, keys) {
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return false;
  const own = Object.getOwnPropertyNames(o);
  return own.length === keys.length && keys.every((k) => has(o, k));
}

export function parseVerifyBody(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_BODY) {
    return { ok: false, error: 'too_large' };
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, error: 'bad_json' };
  }
  // `known` (optional): owned records the client already holds, by token hash,
  // so a refund reaches it even after the store stops listing the purchase.
  const hasKnown = body !== null && typeof body === 'object' && has(body, 'known');
  if (!exactKeys(body, hasKnown ? ['installId', 'purchases', 'known'] : ['installId', 'purchases'])) {
    return { ok: false, error: 'bad_shape' };
  }
  const installId = body.installId;
  if (typeof installId !== 'string' || !ID_RE.test(installId)) return { ok: false, error: 'bad_install' };
  const list = body.purchases;
  const knownList = hasKnown ? body.known : [];
  if (!Array.isArray(knownList) || knownList.length > MAX_PURCHASES) return { ok: false, error: 'bad_known' };
  const min = knownList.length > 0 ? 0 : 1;
  if (!Array.isArray(list) || list.length < min || list.length > MAX_PURCHASES) {
    return { ok: false, error: 'bad_purchases' };
  }
  const known = [];
  const seenKnown = new Set();
  for (let i = 0; i < knownList.length; i++) {
    const k = knownList[i];
    if (!exactKeys(k, ['product', 'tokenHash'])) return { ok: false, error: 'bad_known' };
    if (typeof k.product !== 'string' || !isProductId(k.product) || !productById(k.product)) {
      return { ok: false, error: 'bad_product' };
    }
    if (typeof k.tokenHash !== 'string' || !HASH_RE.test(k.tokenHash)) return { ok: false, error: 'bad_known' };
    const key = k.tokenHash + ':' + k.product;
    if (seenKnown.has(key)) continue;
    seenKnown.add(key);
    known.push({ product: k.product, tokenHash: k.tokenHash });
  }
  const seen = new Set();
  const purchases = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!exactKeys(p, ['product', 'token'])) return { ok: false, error: 'bad_purchase' };
    const { product, token } = p;
    if (typeof product !== 'string' || !isProductId(product) || !productById(product)) {
      return { ok: false, error: 'bad_product' };
    }
    if (typeof token !== 'string' || token.length < 10 || token.length > 4096 || !TOKEN_RE.test(token)) {
      return { ok: false, error: 'bad_token' };
    }
    if (seen.has(token)) continue;
    seen.add(token);
    purchases.push({ product, token });
  }
  return { ok: true, value: { installId, purchases, known } };
}
