// The page's side of the street tiles' worker (render/tileworker.js):
// starts it with the map's own data while the page builds its city, hands
// it the atlas rectangles once the textures exist, and asks it for tiles
// (realcity.js opts.tileFetch). No worker, a failed one or a small device:
// tileFetch() is null and the page builds every tile itself, as before.
const WORKER_URL = './tileworker.js';
let worker = null, ready = false, dead = false, rectsSent = false;
const waiting = new Map();

function fail() {
  dead = true;
  ready = false;
  for (const cb of waiting.values()) cb(null);
  waiting.clear();
  if (worker) {
    try { worker.terminate(); } catch { /* gone already */ }
    worker = null;
  }
}

// A second copy of the map lives in the worker: only where there is the
// memory and a core for it. dev: { memory (GB, 0 unknown), cores (0 unknown) }.
export function tileWorkerFits(dev) {
  const d = dev || {};
  if (d.cores > 0 && d.cores < 4) return false;
  if (d.memory > 0 && d.memory < 4) return false;
  return true;
}

// The map as loaded (world/maps.js loadMapCity's tap): its id, data and
// street net bytes go to the worker, which builds its city meanwhile.
export function startTileWorker(id, data, net, dev) {
  if (worker || dead || typeof Worker === 'undefined' || !tileWorkerFits(dev)) return false;
  try {
    worker = new Worker(new URL(WORKER_URL, import.meta.url), { type: 'module' });
    worker.onerror = fail;
    worker.onmessage = ({ data: m }) => {
      if (!m || m.type === 'failed') return fail();
      if (m.type === 'ready') { ready = true; return undefined; }
      if (m.type !== 'tile') return undefined;
      const key = m.k + (m.batch ? 'b' : 'n'), cb = waiting.get(key);
      waiting.delete(key);
      if (cb) cb(m.failed ? null : m);
      return undefined;
    };
    worker.postMessage({ type: 'city', id, data, net });
    return true;
  } catch {
    fail();
    return false;
  }
}

// What the streamer is given, or null.
export function tileFetch() {
  if (!worker || dead) return null;
  return {
    ready: () => ready && !dead,
    rects(R, DR, o) {
      if (rectsSent || dead) return;
      rectsSent = true;
      try { worker.postMessage({ type: 'rects', rects: { R, DR }, o }); } catch { fail(); }
    },
    ask(k, batch, cb) {
      if (dead || !ready) { cb(null); return; }
      const key = k + (batch ? 'b' : 'n');
      waiting.set(key, cb);
      try { worker.postMessage({ type: 'tile', k, batch }); } catch { fail(); }
    },
  };
}
