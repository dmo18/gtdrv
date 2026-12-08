import { createPrivateKey, createPublicKey, sign as cryptoSign } from 'node:crypto';

// Record signer, exactly per the wire contract in docs/PLAN_BILLING.md:
// ECDSA P-256 SHA-256, IEEE P1363 (r||s), base64url without padding, over the
// UTF-8 bytes of JSON.stringify([v, store, product, installId, tokenHash, state, issuedAt, keyId]).
const KEY_ID_RE = /^[a-z0-9-]{1,32}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const HEX32 = /^[0-9a-f]{32}$/;

export function recordBytes(r) {
  return Buffer.from(JSON.stringify([r.v, r.store, r.product, r.installId, r.tokenHash, r.state, r.issuedAt, r.keyId]), 'utf8');
}

export function createSigner({ keyId, privateKeyPem }) {
  if (typeof keyId !== 'string' || !KEY_ID_RE.test(keyId)) throw new Error('SIGNING_KEY_ID must match [a-z0-9-]{1,32}');
  let key;
  try {
    key = createPrivateKey(privateKeyPem);
  } catch {
    throw new Error('SIGNING_KEY_PEM must be an EC P-256 private key');
  }
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('SIGNING_KEY_PEM must be an EC P-256 private key');
  }
  const spki = createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64');
  return {
    keyId,
    publicKeySpki: spki,
    sign({ product, installId, tokenHash, state, issuedAt }) {
      if (typeof product !== 'string' || !product) throw new Error('bad product');
      if (typeof installId !== 'string' || !HEX32.test(installId)) throw new Error('bad installId');
      if (typeof tokenHash !== 'string' || !HEX64.test(tokenHash)) throw new Error('bad tokenHash');
      if (state !== 'owned' && state !== 'revoked') throw new Error('bad state');
      if (!Number.isSafeInteger(issuedAt) || issuedAt < 0) throw new Error('bad issuedAt');
      const r = { v: 1, store: 'play', product, installId, tokenHash, state, issuedAt, keyId };
      r.sig = cryptoSign('sha256', recordBytes(r), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
      return r;
    },
  };
}
