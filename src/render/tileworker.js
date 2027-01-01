// The street tiles' worker (render/tilefetch.js starts it): the same map as
// the page's, built here a second time from the same data, and for each
// tile asked for the first two halves of realcity.js tileJob (fillTile,
// packTile): the vertex arrays of every mesh of the tile, handed back by
// transfer. The page then only makes the meshes. Nothing here is drawn and
// nothing of the game's state is known: a tile whose props ever broke is
// built on the page (realcity.js touched).
import { createMiamiCity } from '../world/miami.js';
import { regionFor } from '../world/regions.js';
import { lockTravel } from '../world/maps.js';
import { addScan } from '../world/homes.js';
import { groundOf } from '../world/ground.js';
import { dressForTiles } from '../world/tilecity.js';
import { buildRealCity } from './realcity.js';

// The worker's own copy of the map, made ready as the page makes its own
// (world/tilecity.js): the same docks, garages and street fronts.
export function makeCity(id, data) {
  return dressForTiles(lockTravel(id, createMiamiCity(data, { region: regionFor(id) })));
}

let city = null, core = null;
const sentLots = new Set();
const queue = [];
const NOT_LATE = () => false;

function drain(gen) {
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}

// One tile: { k, batch, packs, trees, tris } and the buffers to transfer.
export function fillAndPack(c, k, batch, sent = null) {
  const t = c.tiles[k];
  const filled = drain(c.fillTile(t, false, batch, NOT_LATE));
  const packs = [];
  drain(c.packTile(filled.B, false, (d) => packs.push(d)));
  const trees = Float32Array.from(filled.treeData);
  // The lots the page's collision warm-up of this tile will ask for, as
  // dressed here (world/lots.js lotDressCache; id then features): the
  // tile's own and the neighbors' that reach into their bounds. Each lot
  // is sent once (sent).
  const lots = [];
  const own = c.lotsOf(t);
  if (own.length) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const L of own) { x0 = Math.min(x0, L.x0); z0 = Math.min(z0, L.z0); x1 = Math.max(x1, L.x1); z1 = Math.max(z1, L.z1); }
    const i = k % c.NX, j = (k - i) / c.NX;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= c.NX || b >= c.NZ) continue;
        for (const L of c.lotsOf(c.tiles[b * c.NX + a])) {
          if (L.x1 < x0 || L.x0 > x1 || L.z1 < z0 || L.z0 > z1 || (sent && sent.has(L.id))) continue;
          if (sent) sent.add(L.id);
          lots.push(L.id, c.dressCache.get(L));
        }
      }
    }
  }
  const buffers = [trees.buffer];
  for (const d of packs) {
    const p = d.pack;
    buffers.push(p.pos.buffer, p.idx.buffer);
    if (p.col) buffers.push(p.col.buffer, p.nor.buffer);
    if (p.uvs) buffers.push(p.uvs.buffer);
  }
  return { msg: { type: 'tile', k, batch, packs, trees, tris: filled.tris, lots }, buffers };
}

function start(rects, o) {
  core = buildRealCity(city, null, { fillOnly: true, rects, shadowProxy: o && o.shadowProxy !== false });
  globalThis.postMessage({ type: 'ready' });
  for (const q of queue.splice(0)) tile(q);
}

function tile(q) {
  if (!core) { queue.push(q); return; }
  try {
    const { msg, buffers } = fillAndPack(core, q.k, q.batch, sentLots);
    globalThis.postMessage(msg, buffers);
  } catch (err) {
    globalThis.postMessage({ type: 'tile', k: q.k, batch: q.batch, failed: String(err && err.message).slice(0, 200) });
  }
}

let rectsHeld = null;
if (typeof globalThis.postMessage === 'function' && typeof globalThis.document === 'undefined') {
  globalThis.onmessage = ({ data }) => {
    try {
      if (data.type === 'city') {
        if (data.data.scan) addScan(data.data.scan, data.data.scan); // the mainland's buildings (world/maps.js loadScan)
        city = makeCity(data.id, data.data);
        if (data.net) groundOf(city).usePack(data.net);
        if (rectsHeld) start(rectsHeld.rects, rectsHeld.o);
      } else if (data.type === 'rects') {
        if (city) start(data.rects, data.o);
        else rectsHeld = data;
      } else if (data.type === 'tile') tile(data);
    } catch (err) {
      globalThis.postMessage({ type: 'failed', why: String(err && err.message).slice(0, 200) });
    }
  };
}
