// Compares lot cache configurations from soak runs (south-beach-heap.yml,
// suite caches). Each directory under <root> holds one run's
// soak-result.json (scripts/soak.mjs with SOAK_HEAP_DIR). Writes
// <root>/cache-compare.json and cache-compare.md. The growth is the
// original measurement: GC'd heap against the first sample (300 s), target
// +10% (unchanged). Exit 0 always: the table is the result, the gate
// stays with the original heap suite.
// usage: node scripts/play-lab/cache-compare.mjs <root>
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const TARGET = 10;
const root = process.argv[2] || 'cache-results';
const mb = (b) => +(b / 1048576).toFixed(1);
const rows = [];
for (const name of readdirSync(root).sort()) {
  const f = join(root, name, 'soak-result.json');
  if (!existsSync(f)) continue;
  const r = JSON.parse(readFileSync(f, 'utf8'));
  const s = r.samples || [];
  if (!s.length) { rows.push({ name, missing: true }); continue; }
  const last = s[s.length - 1];
  const at = (sec) => s.reduce((b, x) => (Math.abs(x.seconds - sec) < Math.abs(b.seconds - sec) ? x : b), s[0]);
  const s3000 = at(3000);
  const tail = s.filter((x) => x.seconds >= last.seconds - 1800);
  const slope = tail.length > 1 ? (tail[tail.length - 1].usedSize - tail[0].usedSize) / Math.max(1, tail[tail.length - 1].seconds - tail[0].seconds) * 900 : null;
  const frames = s.map((x) => x.gpu).filter(Boolean);
  const c = last.caches || {};
  rows.push({
    name,
    quality: r.config && r.config.quality,
    limits: r.config && r.config.limits,
    startupMs: r.startupMs,
    seconds: last.seconds,
    baselineMB: mb(r.baselineHeap),
    at3000MB: mb(s3000.usedSize),
    endMB: mb(last.usedSize),
    growthPct: last.growth,
    meetsTarget: last.growth <= TARGET,
    // Diagnostic only, not the target: growth without V8's compiled code (soak.mjs).
    growthNoCodePct: last.growthNoCode ?? null,
    codeMB: last.codeBytes == null ? null : mb(last.codeBytes),
    lastHalfHourMBper15min: slope === null ? null : mb(slope),
    dressedLots: c.dressedLots, dressMax: c.dressMax, dressMade: c.dressMade, dressEvicted: c.dressEvicted,
    lotShapesKept: c.lotShapesKept, lotShapesMade: c.lotShapesMade, lotsDropped: c.lotsDropped,
    vehicleMaterials: c.vehicleMaterials,
    geometries: last.gpu && last.gpu.geometries, textures: last.gpu && last.gpu.textures, sceneGeoMB: last.gpu && last.gpu.sceneGeoMB,
    frameMeanMs: frames.length ? +(frames.reduce((a, x) => a + x.frameMeanMs * x.frames, 0) / Math.max(1, frames.reduce((a, x) => a + x.frames, 0))).toFixed(1) : null,
    frameWorstMs: frames.length ? Math.max(...frames.map((x) => x.frameWorstMs)) : null,
    framesOver33: frames.reduce((a, x) => a + x.framesOver33, 0),
    stepMeanMs: frames.length ? +(frames.reduce((a, x) => a + x.stepMeanMs, 0) / frames.length).toFixed(2) : null,
    stepWorstMs: frames.length ? Math.max(...frames.map((x) => x.stepWorstMs)) : null,
    curve: s.map((x) => [x.seconds, mb(x.usedSize)]),
  });
}
writeFileSync(join(root, 'cache-compare.json'), JSON.stringify({ target: TARGET, rows }, null, 1));
const md = ['## Lot cache configurations (GC\'d heap against the 300 s sample, target +10%)', '',
  '| Run | Quality | Dress / shapes limit | Start s | 300 s MB | 3000 s MB | End MB | Growth | Without compiled code (diagnostic) | Last 30 min MB/15 min | Dressed made / evicted | Shapes made / dropped lots | Frame mean / worst ms | Frames > 33 ms | Step mean / worst ms |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
for (const r of rows) {
  if (r.missing) { md.push(`| ${r.name} | no samples |`); continue; }
  const lim = r.limits ? `${r.limits.dress || 'default'} / ${r.limits.shapes || 'default'}` : '?';
  md.push(`| ${r.name} | ${r.quality} | ${lim} | ${(r.startupMs / 1000).toFixed(1)} | ${r.baselineMB} | ${r.at3000MB} | ${r.endMB} | ${r.growthPct > 0 ? '+' : ''}${r.growthPct}% ${r.meetsTarget ? 'meets' : 'over'} | ${r.growthNoCodePct == null ? 'n/a' : (r.growthNoCodePct > 0 ? '+' : '') + r.growthNoCodePct + '%'} | ${r.lastHalfHourMBper15min} | ${r.dressMade} / ${r.dressEvicted} | ${r.lotShapesMade} / ${r.lotsDropped} | ${r.frameMeanMs} / ${r.frameWorstMs} | ${r.framesOver33} | ${r.stepMeanMs} / ${r.stepWorstMs} |`);
}
md.push('', 'Frame times are from the software GPU on a shared runner: compare the rows, not against a phone budget.');
writeFileSync(join(root, 'cache-compare.md'), md.join('\n') + '\n');
console.log(md.join('\n'));
