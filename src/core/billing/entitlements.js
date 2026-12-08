// Entitlement store (docs/PLAN_BILLING.md, "Wire contract"). Pure, no DOM.
// Kept apart from saves: never imports, and is never imported by, core/save.js.
//
// IMPORTANT: sanitizing checks shape only. It does NOT verify signatures
// (verify.js does). Callers must grant only from records that passed
// verification; a sanitized record is not proof of purchase.
import { isProductId } from './catalog.js';

export const ENT_KEY = 'ent.v1';
export const INSTALL_KEY = 'ent.install';
export const MAX_RECORDS = 64;
export const MAX_JSON = 64 * 1024;

const INSTALL_RE = /^[0-9a-f]{32}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const KEY_RE = /^[a-z0-9-]{1,32}$/;
const SIG_RE = /^[A-Za-z0-9_-]{86}$/;
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const str = (o, k) => (hasOwn(o, k) && typeof o[k] === 'string' ? o[k] : '');

export const emptyEntitlements = () => ({ v: 1, records: [] });
export const validInstallId = (s) => typeof s === 'string' && INSTALL_RE.test(s);

/** 32 lowercase hex chars from 16 caller-supplied random bytes, or '' if invalid. */
export function newInstallId(bytes) {
  if (!bytes || bytes.length !== 16) return '';
  let s = '';
  for (let i = 0; i < 16; i++) {
    const b = bytes[i];
    if (!Number.isInteger(b) || b < 0 || b > 255) return '';
    s += (b < 16 ? '0' : '') + b.toString(16);
  }
  return s;
}

/** Rebuild one record field by field; null if anything is off. */
export function sanitizeRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!hasOwn(raw, 'v') || raw.v !== 1) return null;
  if (!hasOwn(raw, 'store') || raw.store !== 'play') return null;
  const product = str(raw, 'product');
  if (!isProductId(product)) return null;
  const installId = str(raw, 'installId');
  if (!INSTALL_RE.test(installId)) return null;
  const tokenHash = str(raw, 'tokenHash');
  if (!HASH_RE.test(tokenHash)) return null;
  const state = str(raw, 'state');
  if (state !== 'owned' && state !== 'revoked') return null;
  const issuedAt = hasOwn(raw, 'issuedAt') ? raw.issuedAt : NaN;
  if (typeof issuedAt !== 'number' || !Number.isInteger(issuedAt) || issuedAt < 0 || issuedAt > 1e14) return null;
  const keyId = str(raw, 'keyId');
  if (!KEY_RE.test(keyId)) return null;
  const sig = str(raw, 'sig');
  if (!SIG_RE.test(sig)) return null;
  return { v: 1, store: 'play', product, installId, tokenHash, state, issuedAt, keyId, sig };
}

const pk = (r) => r.tokenHash + ':' + r.product;

/** Accepts an object or a JSON string. Never throws. */
export function sanitizeEntitlements(raw) {
  const out = emptyEntitlements();
  let obj = raw;
  if (typeof raw === 'string') {
    if (raw.length > MAX_JSON) return out;
    try { obj = JSON.parse(raw); } catch { return out; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  const list = hasOwn(obj, 'records') ? obj.records : null;
  if (!Array.isArray(list)) return out;
  const seen = new Map();
  const n = Math.min(list.length, MAX_RECORDS);
  for (let i = 0; i < n; i++) {
    const r = sanitizeRecord(list[i]);
    if (!r) continue;
    const k = pk(r);
    const at = seen.get(k);
    if (at === undefined) { seen.set(k, out.records.length); out.records.push(r); }
    else if (r.state === 'revoked' && out.records[at].state !== 'revoked') out.records[at] = r;
  }
  return out;
}

/** Read from storage; never throws. */
export function loadEntitlements(storage) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return emptyEntitlements();
    return sanitizeEntitlements(storage.getItem(ENT_KEY));
  } catch { return emptyEntitlements(); }
}

/** Write to storage; returns true on success, never throws. */
export function saveEntitlements(storage, ent) {
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    storage.setItem(ENT_KEY, JSON.stringify(sanitizeEntitlements(ent)));
    return true;
  } catch { return false; }
}

/** Product ids owned by this install and not revoked. Records must be verified first. */
export function ownedProducts(ent, installId) {
  const out = [];
  if (!ent || !Array.isArray(ent.records) || !validInstallId(installId)) return out;
  const revoked = new Set();
  for (const r of ent.records) if (r && r.state === 'revoked') revoked.add(pk(r));
  for (const r of ent.records) {
    if (r && r.state === 'owned' && r.installId === installId && !revoked.has(pk(r)) && !out.includes(r.product)) out.push(r.product);
  }
  return out;
}

/** Insert or update a sanitized record. Returns true if changed. Revoked is final. */
export function upsertRecord(ent, rec) {
  if (!ent || !Array.isArray(ent.records)) return false;
  const r = sanitizeRecord(rec);
  if (!r) return false;
  const k = pk(r);
  const i = ent.records.findIndex((x) => x && pk(x) === k);
  if (i < 0) {
    if (ent.records.length >= MAX_RECORDS) return false;
    ent.records.push(r);
    return true;
  }
  const old = ent.records[i];
  // Same state is no change, whatever the sig or issuedAt: ECDSA signatures are
  // randomized, so a re-signed copy of the same fact must not count as a change.
  if (old.state === 'revoked' || old.state === r.state) return false;
  ent.records[i] = r;
  return true;
}
