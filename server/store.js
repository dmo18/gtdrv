import { promises as fs } from 'node:fs';

/*
 * Store interface (all methods async). Only token HASHES are stored, never raw tokens.
 *   getToken(tokenHash) -> { tokenHash, product, packageName, state: 'owned'|'pending'|'revoked',
 *                            installs: [installId...], acked: bool, updatedAt } | null
 *   putToken(rec)       -> void (replaces the record; a copy is stored; installs are
 *                          merged as a union with the stored ones, never dropped;
 *                          a stored 'revoked' state is final and is kept)
 *   addInstall(tokenHash, installId, max = 10) -> { ok, count }
 *                          ok is false when the cap is reached and installId is new
 *                          (or the token is unknown); count is the number of installs.
 *   markRevoked(tokenHash) -> bool, true when the state changed.
 */

const copy = (r) => (r ? structuredClone(r) : null);

function makeOps(data, persist) {
  return {
    async getToken(h) {
      return copy(data.tokens[h] ?? null);
    },
    // Replaces the record but keeps the union of installs: callers pass
    // installs from an earlier read, and an install added since must survive.
    async putToken(rec) {
      const prev = data.tokens[rec.tokenHash];
      const next = copy(rec);
      if (prev) next.installs = [...new Set([...prev.installs, ...next.installs])];
      if (prev && prev.state === 'revoked') next.state = 'revoked';
      data.tokens[rec.tokenHash] = next;
      await persist();
    },
    async addInstall(h, installId, max = 10) {
      const r = data.tokens[h];
      if (!r) return { ok: false, count: 0 };
      if (r.installs.includes(installId)) return { ok: true, count: r.installs.length };
      if (r.installs.length >= max) return { ok: false, count: r.installs.length };
      r.installs.push(installId);
      await persist();
      return { ok: true, count: r.installs.length };
    },
    async markRevoked(h) {
      const r = data.tokens[h];
      if (!r || r.state === 'revoked') return false;
      r.state = 'revoked';
      await persist();
      return true;
    },
  };
}

export function createMemoryStore() {
  return makeOps({ tokens: Object.create(null) }, async () => {});
}

export async function createFileStore(path) {
  let data = { tokens: Object.create(null) };
  try {
    const parsed = JSON.parse(await fs.readFile(path, 'utf8'));
    Object.assign(data.tokens, parsed.tokens || {});
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  let chain = Promise.resolve();
  let n = 0;
  const persist = () => {
    const run = async () => {
      const tmp = `${path}.${process.pid}.${n++}.tmp`;
      await fs.writeFile(tmp, JSON.stringify({ tokens: data.tokens }), { mode: 0o600 });
      await fs.rename(tmp, path);
    };
    const p = chain.then(run);
    chain = p.catch(() => {});
    return p;
  };
  // Serialize whole operations so read-modify-write sequences cannot interleave.
  const ops = makeOps(data, persist);
  let q = Promise.resolve();
  const wrap = (f) => (...a) => {
    const p = q.then(() => f(...a));
    q = p.catch(() => {});
    return p;
  };
  return {
    getToken: wrap(ops.getToken),
    putToken: wrap(ops.putToken),
    addInstall: wrap(ops.addInstall),
    markRevoked: wrap(ops.markRevoked),
  };
}
