// Test helper: P-256 keys and records signed exactly as the server signs them
// (docs/PLAN_BILLING.md, "Wire contract"). Test only; never ship these keys.
import { generateKeyPairSync, sign as nodeSign, createHash } from 'node:crypto';

export const INST = 'a'.repeat(32);
export const OTHER = 'b'.repeat(32);
export const hash = (s) => createHash('sha256').update(s).digest('hex');

export function makeKey(id) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { id, privateKey, spki: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
}

export const K1 = makeKey('dev-1');
export const K2 = makeKey('dev-2');
export const KEYS = Object.freeze({ [K1.id]: K1.spki, [K2.id]: K2.spki });

export function signRecord(o = {}, key = K1) {
  const r = {
    v: 1, store: 'play', product: 'pack_supporter_01', installId: INST, tokenHash: hash('tok-1'),
    state: 'owned', issuedAt: 1000, keyId: key.id, ...o,
  };
  const bytes = Buffer.from(JSON.stringify([r.v, r.store, r.product, r.installId, r.tokenHash, r.state, r.issuedAt, r.keyId]), 'utf8');
  r.sig = nodeSign('sha256', bytes, { key: key.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return r;
}
