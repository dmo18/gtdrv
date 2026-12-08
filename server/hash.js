import { createHash, timingSafeEqual } from 'node:crypto';

export function sha256Hex(s) {
  return createHash('sha256').update(String(s), 'utf8').digest('hex');
}

// Matches the wire contract: obfuscatedAccountId = sha256 hex of the install id.
export function accountHash(installId) {
  return sha256Hex(installId);
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  if (x.length !== y.length) return false;
  return timingSafeEqual(x, y);
}
