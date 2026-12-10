// Swimming pools and trees from OpenStreetMap for the map box. Pools
// (leisure=swimming_pool): `pools` in src/world/data/miami.json, each { p } a closed
// outline in the file's delta-decimeter form (as buildings), plus `r` 1
// for a pool tagged on a roof (location=roof or level >= 1). Reads the
// OSM API map call tile by tile (cached in build/osm-cache-pools), the
// projection of scripts/fetch-map.mjs. Trees (natural=tree nodes):
// `palms` (leaf_type=palm, or a palm genus or family) and `trees` (the
// rest), flat decimeter pairs [x, z, x, z, ...] as `signals`.
// Then run node scripts/split-map.mjs.
// Map data (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'build', 'osm-cache-pools');
const OUT = path.join(ROOT, 'src', 'world', 'data', 'miami.json');
const UA = 'map-build/0.1 (dev tool)';
// The same box, origin and projection as scripts/fetch-map.mjs.
const ORIGIN_BOX = { s: 25.745, n: 25.815, w: -80.225, e: -80.135 };
const BOXES = [{ s: 25.745, n: 25.815, w: -80.225, e: -80.115 }, { s: 25.815, n: 25.825, w: -80.165, e: -80.115 }];
const lat0 = (ORIGIN_BOX.s + ORIGIN_BOX.n) / 2, lon0 = (ORIGIN_BOX.w + ORIGIN_BOX.e) / 2;
const R = 6371008.8;
const kx = (Math.PI / 180) * R * Math.cos((lat0 * Math.PI) / 180), kz = (Math.PI / 180) * R;
const TILE = 0.01, MIN_TILE = 0.0025;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBox(w, s, e, n) {
  const key = [w, s, e, n].map((v) => v.toFixed(5)).join('_');
  const file = path.join(CACHE, key + '.xml.gz');
  if (fs.existsSync(file)) return [zlib.gunzipSync(fs.readFileSync(file)).toString('utf8')];
  const url = `https://api.openstreetmap.org/api/0.6/map?bbox=${w},${s},${e},${n}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    let res;
    try { res = await fetch(url, { headers: { 'User-Agent': UA } }); } catch { await sleep(3000 * (attempt + 1)); continue; }
    if (res.status === 400 && e - w > MIN_TILE) {
      const mx = (w + e) / 2, my = (s + n) / 2, out = [];
      for (const [a, b, c, d] of [[w, s, mx, my], [mx, s, e, my], [w, my, mx, n], [mx, my, e, n]]) out.push(...await fetchBox(a, b, c, d));
      return out;
    }
    if (!res.ok) { await sleep(5000 * (attempt + 1)); continue; }
    const text = await res.text();
    fs.writeFileSync(file, zlib.gzipSync(text));
    return [text];
  }
  throw new Error('failed ' + key);
}

const nodes = new Map(), pools = new Map(), treeNodes = new Map();
const PALM = /k="leaf_type" v="palm"|Arecaceae|Cocos|Roystonea|Adonidia|Phoenix|Sabal|Washingtonia|Veitchia|Wodyetia|Ptychosperma|Dypsis/;
function parse(xml) {
  for (const m of xml.matchAll(/<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"/g)) nodes.set(m[1], [+m[2], +m[3]]);
  // (A node with tags: not self-closing, its body up to its own </node>.)
  for (const m of xml.matchAll(/<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"[^>]*(?<!\/)>((?:(?!<node )[\s\S])*?)<\/node>/g)) {
    if (/k="natural" v="tree"/.test(m[4])) treeNodes.set(m[1], [+m[2], +m[3], PALM.test(m[4]) ? 1 : 0]);
  }
  for (const m of xml.matchAll(/<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
    const body = m[2];
    if (!/k="leisure" v="swimming_pool"/.test(body)) continue;
    const refs = [...body.matchAll(/<nd ref="(\d+)"/g)].map((r) => r[1]);
    const roof = /k="location" v="roof(top)?"/.test(body) || /k="level" v="([1-9]\d*)"/.test(body) || /k="layer" v="([1-9]\d*)"/.test(body);
    const indoor = /k="indoor" v="yes"/.test(body) || /k="location" v="indoor"/.test(body);
    pools.set(m[1], { refs, roof, indoor });
  }
}

fs.mkdirSync(CACHE, { recursive: true });
let n = 0;
for (const B of BOXES) {
  for (let s = B.s; s < B.n - 1e-9; s += TILE) {
    for (let w = B.w; w < B.e - 1e-9; w += TILE) {
      for (const t of await fetchBox(w, s, Math.min(B.e, w + TILE), Math.min(B.n, s + TILE))) parse(t);
      if (++n % 10 === 0) console.log(`${n} tiles, ${pools.size} pools`);
    }
  }
}
const out = [];
for (const [id, q] of [...pools].sort((a, b) => (BigInt(a[0]) < BigInt(b[0]) ? -1 : 1))) {
  if (q.indoor) continue;
  const pts = q.refs.map((r) => nodes.get(r)).filter(Boolean);
  if (pts.length < 4) continue;
  if (pts[0] === pts[pts.length - 1] || (pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1])) pts.pop();
  const p = [];
  let px = 0, pz = 0;
  for (const [lat, lon] of pts) {
    const x = Math.round((lon - lon0) * kx * 10), z = Math.round(-(lat - lat0) * kz * 10);
    p.push(x - px, z - pz); px = x; pz = z;
  }
  const o = { p };
  if (q.roof) o.r = 1;
  o.id = +id;
  out.push(o);
}
const data = JSON.parse(fs.readFileSync(OUT, 'utf8'));
data.pools = out.map(({ p, r }) => (r ? { p, r } : { p }));
const palms = [], trees = [];
for (const [, [lat, lon, palm]] of [...treeNodes].sort((a, b) => (BigInt(a[0]) < BigInt(b[0]) ? -1 : 1))) {
  (palm ? palms : trees).push(Math.round((lon - lon0) * kx * 10), Math.round(-(lat - lat0) * kz * 10));
}
data.palms = palms;
data.trees = trees;
console.log(`Trees: ${palms.length / 2} palms, ${trees.length / 2} other trees.`);
fs.writeFileSync(OUT, JSON.stringify(data));
console.log(`Pools: ${out.length} (${out.filter((o) => o.r).length} tagged on a roof). Wrote ${OUT}. Now run node scripts/split-map.mjs.`);
