// Signed record verification (docs/PLAN_BILLING.md, "Wire contract").
// Pure: no DOM, no three.js. WebCrypto SubtleCrypto is injected by the caller
// (browser `crypto.subtle`, node `globalThis.crypto.subtle`).
// Every exported function resolves and never throws; any doubt means "not verified".
import { sanitizeRecord, sanitizeEntitlements, emptyEntitlements, validInstallId } from './entitlements.js';

const ALG_IMPORT = Object.freeze({ name: 'ECDSA', namedCurve: 'P-256' });
const ALG_VERIFY = Object.freeze({ name: 'ECDSA', hash: 'SHA-256' });
const MAX_SPKI_B64 = 1024;
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Imported CryptoKey promises, per subtle instance, keyed by keyId + spki.
const keyCache = new WeakMap();

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const B64_LOOKUP = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < 62; i++) t[B64.charCodeAt(i)] = i;
  t[43] = 62; t[47] = 63; // + /
  t[45] = 62; t[95] = 63; // - _
  return t;
})();

/** Decode standard or url-safe base64 (padding optional). Null if malformed. */
export function decodeBase64(s) {
  if (typeof s !== 'string') return null;
  let end = s.length;
  while (end > 0 && s.charCodeAt(end - 1) === 61) end--; // '='
  if (s.length - end > 2 || end % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((end * 3) / 4));
  let acc = 0; let bits = 0; let o = 0;
  for (let i = 0; i < end; i++) {
    const c = s.charCodeAt(i);
    const v = c < 128 ? B64_LOOKUP[c] : -1;
    if (v < 0) return null;
    acc = (acc << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; }
  }
  if (bits > 0 && (acc & ((1 << bits) - 1)) !== 0) return null; // non canonical tail
  return out;
}

/** UTF-8 bytes covered by the signature, in the fixed wire order. */
export function signedBytes(rec) {
  const r = rec || {};
  return new TextEncoder().encode(JSON.stringify([
    r.v, r.store, r.product, r.installId, r.tokenHash, r.state, r.issuedAt, r.keyId,
  ]));
}

function importKey(subtle, keyId, spki) {
  let m = keyCache.get(subtle);
  if (!m) { m = new Map(); keyCache.set(subtle, m); }
  const ck = keyId + '\n' + spki;
  let p = m.get(ck);
  if (!p) {
    const der = decodeBase64(spki);
    p = der && der.length > 0
      ? Promise.resolve().then(() => subtle.importKey('spki', der, ALG_IMPORT, false, ['verify'])).catch(() => null)
      : Promise.resolve(null);
    m.set(ck, p);
  }
  return p;
}

/** True only if the record is well formed and its signature checks out with keys[keyId]. */
export async function verifyRecord(rec, keys, subtle) {
  try {
    const r = sanitizeRecord(rec);
    if (!r) return false;
    if (!subtle || typeof subtle.importKey !== 'function' || typeof subtle.verify !== 'function') return false;
    if (!keys || typeof keys !== 'object' || !hasOwn(keys, r.keyId)) return false;
    const spki = keys[r.keyId];
    if (typeof spki !== 'string' || spki.length === 0 || spki.length > MAX_SPKI_B64) return false;
    const sig = decodeBase64(r.sig);
    if (!sig || sig.length !== 64) return false;
    const key = await importKey(subtle, r.keyId, spki);
    if (!key) return false;
    return (await subtle.verify(ALG_VERIFY, key, sig, signedBytes(r))) === true;
  } catch {
    return false;
  }
}

/** New entitlements holding only records that verify and belong to installId. */
export async function verifiedEntitlements(ent, keys, subtle, installId) {
  const out = emptyEntitlements();
  try {
    if (!validInstallId(installId)) return out;
    const clean = sanitizeEntitlements(ent);
    for (const r of clean.records) {
      if (r.installId === installId && await verifyRecord(r, keys, subtle)) out.records.push(r);
    }
  } catch {
    return emptyEntitlements();
  }
  return out;
}
