// Firestore REST (v1) store. Same async interface as store.js. Only token
// hashes are stored. One document per token, id = tokenHash (64 hex).
// Every read-modify-write is one `documents:commit` carrying a precondition
// (`updateTime` of the document we read, or `exists:false` for a create), so
// concurrent writers cannot lose each other's changes: the loser gets a
// conflict, re-reads and retries (bounded). Errors carry a short code only,
// never a response body, token or credential.
const HEX64 = /^[0-9a-f]{64}$/;
const MAX_TRIES = 16;
const jitter = (i) => new Promise((r) => setTimeout(r, Math.random() * 10 * (i + 1)));
const HOST = 'https://firestore.googleapis.com/v1';

const storeError = (code) => Object.assign(new Error(code), { code });

const encode = (r) => ({
  tokenHash: { stringValue: r.tokenHash },
  product: r.product === null || r.product === undefined ? { nullValue: null } : { stringValue: r.product },
  packageName: { stringValue: r.packageName },
  state: { stringValue: r.state },
  installs: { arrayValue: r.installs.length ? { values: r.installs.map((s) => ({ stringValue: s })) } : {} },
  acked: { booleanValue: !!r.acked },
  updatedAt: { integerValue: String(Math.trunc(Number(r.updatedAt) || 0)) },
});

function decode(f) {
  const s = (k) => (f && f[k] && typeof f[k].stringValue === 'string' ? f[k].stringValue : null);
  const vals = (f && f.installs && f.installs.arrayValue && f.installs.arrayValue.values) || [];
  return {
    tokenHash: s('tokenHash'),
    product: s('product'),
    packageName: s('packageName'),
    state: s('state'),
    installs: vals.map((v) => v.stringValue).filter((x) => typeof x === 'string'),
    acked: !!(f && f.acked && f.acked.booleanValue),
    updatedAt: Number(f && f.updatedAt && f.updatedAt.integerValue) || 0,
  };
}

export function createFirestoreStore({
  projectId, getAccessToken, fetch = globalThis.fetch, database = '(default)',
  collection = 'purchase_tokens', timeoutMs = 10000, sleep = jitter,
}) {
  if (typeof projectId !== 'string' || !/^[a-z][a-z0-9.:-]{4,60}$/.test(projectId)) throw storeError('bad_project');
  if (typeof getAccessToken !== 'function') throw storeError('bad_auth');
  if (!/^[A-Za-z0-9_-]{1,63}$/.test(collection) || !/^(\(default\)|[a-z][a-z0-9-]{0,62})$/.test(database)) {
    throw storeError('bad_config');
  }
  const dbPath = `projects/${projectId}/databases/${database}`;
  const docName = (h) => `${dbPath}/documents/${collection}/${h}`;

  // Returns { status, json } or throws a coded error. Bodies are only parsed, never surfaced.
  async function call(method, url, payload) {
    let token;
    try {
      token = await getAccessToken();
    } catch {
      throw storeError('store_auth');
    }
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw storeError('store_unreachable');
    }
    let json = null;
    try {
      json = await res.json();
    } catch { /* no body */ }
    return { status: res.status, json };
  }

  async function read(h) {
    const { status, json } = await call('GET', `${HOST}/${docName(h)}`);
    if (status === 404) return null;
    if (status !== 200 || !json || !json.fields || typeof json.updateTime !== 'string') throw storeError('store_failed');
    return { rec: decode(json.fields), updateTime: json.updateTime };
  }

  // Resolves true when written, false on a precondition conflict.
  async function write(rec, updateTime) {
    const w = {
      update: { name: docName(rec.tokenHash), fields: encode(rec) },
      currentDocument: updateTime ? { updateTime } : { exists: false },
    };
    const { status, json } = await call('POST', `${HOST}/${dbPath}/documents:commit`, { writes: [w] });
    if (status === 200) return true;
    const st = json && json.error && json.error.status;
    if (status === 409 || status === 412 || st === 'ABORTED' || st === 'ALREADY_EXISTS' || st === 'FAILED_PRECONDITION') {
      return false;
    }
    throw storeError('store_failed');
  }

  // Read, let fn(rec|null) return the new record (or undefined for "no change"
  // plus a result), write under precondition, retry on conflict.
  async function mutate(h, fn) {
    for (let i = 0; i < MAX_TRIES; i++) {
      const cur = await read(h);
      const { next, result } = fn(cur && cur.rec);
      if (!next) return result;
      if (await write(next, cur && cur.updateTime)) return result;
      await sleep(i);
    }
    throw storeError('store_conflict');
  }

  return {
    async getToken(h) {
      if (typeof h !== 'string' || !HEX64.test(h)) return null;
      const cur = await read(h);
      return cur ? cur.rec : null;
    },
    // Replaces the record but keeps the union of installs, so an install added
    // concurrently (or after the caller's earlier read) is never dropped.
    async putToken(rec) {
      if (!rec || typeof rec.tokenHash !== 'string' || !HEX64.test(rec.tokenHash)) throw storeError('bad_token_hash');
      await mutate(rec.tokenHash, (cur) => {
        const installs = [...new Set([...(cur ? cur.installs : []), ...rec.installs])];
        const state = cur && cur.state === 'revoked' ? 'revoked' : rec.state;
        return { next: { ...rec, installs, state } };
      });
    },
    async addInstall(h, installId, max = 10) {
      if (typeof h !== 'string' || !HEX64.test(h)) return { ok: false, count: 0 };
      return mutate(h, (cur) => {
        if (!cur) return { result: { ok: false, count: 0 } };
        if (cur.installs.includes(installId)) return { result: { ok: true, count: cur.installs.length } };
        if (cur.installs.length >= max) return { result: { ok: false, count: cur.installs.length } };
        const installs = [...cur.installs, installId];
        return { next: { ...cur, installs }, result: { ok: true, count: installs.length } };
      });
    },
    async markRevoked(h) {
      if (typeof h !== 'string' || !HEX64.test(h)) return false;
      return mutate(h, (cur) => {
        if (!cur || cur.state === 'revoked') return { result: false };
        return { next: { ...cur, state: 'revoked' }, result: true };
      });
    },
  };
}
