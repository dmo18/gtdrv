import { createPrivateKey, sign as cryptoSign } from 'node:crypto';

// Service account OAuth (JWT bearer grant, RFC 7523) for the Android
// Publisher API. The key JSON is passed in already parsed; it is read from
// env by index.js only. Nothing here logs the key, the assertion or the
// access token. The token URL is pinned and not taken from the key JSON.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const PUBLISHER_SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

export const DATASTORE_SCOPE = 'https://www.googleapis.com/auth/datastore';

const b64u = (s) => Buffer.from(s, 'utf8').toString('base64url');

export function authError(code) {
  return Object.assign(new Error(code), { code });
}

export function createGoogleAuth({
  credentials, scope = PUBLISHER_SCOPE, fetch = globalThis.fetch, now = Date.now, timeoutMs = 10000,
}) {
  if (!credentials || typeof credentials.client_email !== 'string' || typeof credentials.private_key !== 'string') {
    throw authError('bad_credentials');
  }
  let key;
  try {
    key = createPrivateKey(credentials.private_key);
  } catch {
    throw authError('bad_credentials');
  }
  if (key.asymmetricKeyType !== 'rsa') throw authError('bad_credentials');
  const email = credentials.client_email;

  let cached = null; // { token, until }
  let inflight = null;

  async function fetchToken() {
    const iat = Math.floor(now() / 1000);
    const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = b64u(JSON.stringify({ iss: email, scope, aud: TOKEN_URL, iat, exp: iat + 3600 }));
    const input = `${head}.${claims}`;
    const sig = cryptoSign('sha256', Buffer.from(input), key).toString('base64url');
    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${input}.${sig}`,
    }).toString();
    let res;
    try {
      res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw authError('auth_unreachable');
    }
    if (!res.ok) throw authError('auth_failed');
    let j;
    try {
      j = await res.json();
    } catch {
      throw authError('auth_failed');
    }
    if (!j || typeof j.access_token !== 'string' || !j.access_token) throw authError('auth_failed');
    const life = Number.isFinite(j.expires_in) ? j.expires_in : 3600;
    cached = { token: j.access_token, until: now() + life * 1000 - 60000 };
    return cached.token;
  }

  return {
    async getAccessToken() {
      if (cached && now() < cached.until) return cached.token;
      if (!inflight) inflight = fetchToken().finally(() => { inflight = null; });
      return inflight;
    },
  };
}

const METADATA_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const SCOPE_RE = /^https:\/\/www\.googleapis\.com\/auth\/[a-z._-]+$/;

// Keyless login for Cloud Run: the runtime service account's token comes from
// the metadata server (no key file exists). The scopes MUST be asked for: the
// default token carries only cloud-platform, which the Android Publisher API
// refuses, so no purchase could be verified or acknowledged.
// Never logs the token.
export function createMetadataAuth({
  scope = PUBLISHER_SCOPE, fetch = globalThis.fetch, now = Date.now, timeoutMs = 10000,
} = {}) {
  const scopes = String(scope).split(' ').filter(Boolean);
  if (scopes.length === 0 || !scopes.every((x) => SCOPE_RE.test(x))) throw authError('bad_scope');
  const url = `${METADATA_URL}?scopes=${scopes.map(encodeURIComponent).join(',')}`;
  let cached = null;
  let inflight = null;

  async function fetchToken() {
    let res;
    try {
      res = await fetch(url, {
        method: 'GET',
        headers: { 'Metadata-Flavor': 'Google' },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw authError('auth_unreachable');
    }
    if (!res.ok) throw authError('auth_failed');
    let j;
    try {
      j = await res.json();
    } catch {
      throw authError('auth_failed');
    }
    if (!j || typeof j.access_token !== 'string' || !j.access_token) throw authError('auth_failed');
    const life = Number.isFinite(j.expires_in) ? j.expires_in : 300;
    cached = { token: j.access_token, until: now() + life * 1000 - 60000 };
    return cached.token;
  }

  return {
    async getAccessToken() {
      if (cached && now() < cached.until) return cached.token;
      if (!inflight) inflight = fetchToken().finally(() => { inflight = null; });
      return inflight;
    },
  };
}
