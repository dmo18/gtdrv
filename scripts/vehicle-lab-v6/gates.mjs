// Vehicle Lab V6 quality gates: deterministic geometry analysis of every
// design against its category (categories.mjs), with a rejection report.
//
//   node scripts/vehicle-lab-v6/gates.mjs [id,id] [--out build/vehicle-gates]
//
// Writes <out>/report.json and <out>/report.md. Exit code 0 always (a
// rejection is a result, not a crash); the report's verdict per design is
// 'reject' (a gate failed, with reasons) or 'visual-review' (every gate
// passed: the candidate may go to a person's visual review; passing the
// gates never approves anything, CLAUDE.md promotion rule).
//
// A design module (designs/<id>.mjs) exports build() and CATEGORY, and
// usually SPEC (the production spec it replaces) and P (car.mjs
// parameters). Builders outside car.mjs (commercial/) may export FEATURES,
// the structural features they build ('chassis', 'rearBumper', 'markers',
// 'box', 'bed', 'commercialWheel'), and MEASURE ({ bedDepth, bedLength,
// boxLength }); claims are cross-checked against geometry where possible.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CATEGORIES, SPEC_CATEGORIES } from './categories.mjs';
import { checks } from './build.mjs';

const DESIGNS = resolve('scripts/vehicle-lab-v6/designs');

export async function gateDesign(id) {
  const file = join(DESIGNS, id + '.mjs');
  const mod = await import(pathToFileURL(file).href);
  const { VEHICLE_SPECS } = await import(pathToFileURL(resolve('src/entities/vehicle.js')).href);
  const specId = typeof mod.SPEC === 'string' ? mod.SPEC : id;
  const spec = VEHICLE_SPECS[specId];
  const out = { id, spec: specId, category: mod.CATEGORY || null, fails: [], warns: [], metrics: {} };
  const fail = (gate, why) => out.fails.push(`${gate}: ${why}`);
  const warn = (gate, why) => out.warns.push(`${gate}: ${why}`);
  if (!spec) { fail('spec', `no vehicle spec '${specId}'`); return finish(out); }
  // Without a CATEGORY, still measure against the category its spec body
  // implies, so the report shows every other failure too.
  const assumed = mod.CATEGORY || (CATEGORIES[spec.body] ? spec.body : (SPEC_CATEGORIES[spec.body] || [])[0]);
  const cat = CATEGORIES[assumed];
  out.assumed = mod.CATEGORY ? null : assumed || null;
  if (!mod.CATEGORY) fail('classification', `design exports no CATEGORY (measured as ${assumed || 'unknown'})`);
  else if (!cat) fail('classification', `unknown CATEGORY '${mod.CATEGORY}'`);
  else if (SPEC_CATEGORIES[spec.body] && !SPEC_CATEGORIES[spec.body].includes(mod.CATEGORY)) fail('classification', `spec ${specId} (body ${spec.body}) is not a ${mod.CATEGORY}`);
  // Borrowed construction: a design built on another category's template.
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/import\s*\{\s*P\s+as\s+\w+\s*\}\s*from\s*'\.\/([\w-]+)\.mjs'/g)) {
    const base = await import(pathToFileURL(join(DESIGNS, m[1] + '.mjs')).href);
    const baseSpec = VEHICLE_SPECS[typeof base.SPEC === 'string' ? base.SPEC : m[1]];
    const baseCat = base.CATEGORY || (baseSpec && baseSpec.body);
    if (baseCat !== (mod.CATEGORY || spec.body)) fail('construction', `built on the ${m[1]} design (${baseCat || 'unknown'}), not on a ${assumed || spec.body} template`);
  }
  let parts;
  try { parts = mod.build(); } catch (e) { fail('build', String(e.message).slice(0, 160)); return finish(out); }
  const body = parts.body, glass = parts.glass || { position: [], normal: [], cls: [] }, lamps = parts.lamps || { position: [], cls: [] };

  // Normals, NaN, materials, transparency.
  for (const [name, r] of Object.entries(checks(parts))) {
    if (r.nan) fail('normals', `${name}: ${r.nan} triangles with NaN`);
    if (r.flipped) fail('normals', `${name}: ${r.flipped} triangles whose normals oppose their winding`);
  }
  if (glass.cls.some((c) => c !== 4)) fail('materials', 'glass part holds non-glass classes');
  if (lamps.cls.some((c) => c !== 8)) fail('materials', 'lamps part holds non-lamp classes');
  if (body.cls.some((c) => c === 4)) fail('materials', 'glass class inside the opaque body part');

  // Size and proportions.
  const P0 = mod.P || {};
  const bb = bounds(body.position);
  const L = bb.mx[0] - bb.mn[0], W = bb.mx[2] - bb.mn[2], H = bb.mx[1];
  const wb = spec.wheelBase, ax = wb / 2, wr = spec.wheelRadius;
  const M = out.metrics;
  Object.assign(M, { length: r3(L), width: r3(W), height: r3(H), spec: [spec.length, spec.width, spec.height] });
  if (Math.abs(L - spec.length) > spec.length * 0.03) fail('dimensions', `length ${r3(L)} m vs spec ${spec.length}`);
  if (H > spec.height + (P0.lightbar ? 0.16 : 0.04) || H < spec.height * 0.92) fail('dimensions', `height ${r3(H)} m vs spec ${spec.height}`);
  if (W > spec.width + 0.32) fail('dimensions', `width ${r3(W)} m (mirrors included) vs spec ${spec.width}`);
  M.h_l = r3(H / L); M.wb_l = r3(wb / L); M.ovf_l = r3((bb.mx[0] - ax) / L); M.wr_h = r3(wr / H);
  // Ground clearance between the arches.
  let clear = Infinity;
  forVerts(body.position, (x, y) => { if (Math.abs(x) < ax - wr - 0.12 && y < clear) clear = y; });
  M.clear = r3(clear);
  // Greenhouse: roof top minus the lowest side-glass point near mid-car.
  let gLo = Infinity;
  if (cat && cat.requires.includes('box')) {
    // Cargo bodies: mid-car is the box, so measure the cab: lowest side
    // glass against the cab roof over the side-glass x range.
    let gx0 = Infinity, gx1 = -Infinity, cabTop = 0;
    forTris(glass, (c, n) => { if (Math.abs(n[2]) > 0.6) { gLo = Math.min(gLo, c[1]); gx0 = Math.min(gx0, c[0]); gx1 = Math.max(gx1, c[0]); } });
    // Highest body triangle overlapping that x range (a rounded cab may
    // have vertices only near its ends).
    const bp0 = body.position;
    for (let o = 0; o < bp0.length; o += 9) {
      const x0 = Math.min(bp0[o], bp0[o + 3], bp0[o + 6]), x1 = Math.max(bp0[o], bp0[o + 3], bp0[o + 6]);
      if (x1 >= gx0 && x0 <= gx1) cabTop = Math.max(cabTop, bp0[o + 1], bp0[o + 4], bp0[o + 7]);
    }
    M.gh_h = Number.isFinite(gLo) && cabTop > gLo ? r3((cabTop - gLo) / cabTop) : null;
  } else {
    forTris(glass, (c, n) => { if (Math.abs(n[2]) > 0.6 && Math.abs(c[0]) < L * 0.25 && c[1] < gLo) gLo = c[1]; });
    M.gh_h = Number.isFinite(gLo) ? r3((H - gLo) / H) : null;
  }
  // Surface character: paint share, flat (box-like) share of the paint.
  let area = 0, paint = 0, flat = 0, sideGlass = 0;
  forTris(body, (c, n, a, cls) => { area += a; if (cls <= 1) { paint += a; if (Math.abs(n[0]) > 0.97) flat += a; } });
  forTris(glass, (c, n, a) => { if (Math.abs(n[2]) > 0.6) sideGlass += a; });
  M.paint = r3(paint / area); M.flat = r3(paint ? flat / paint : 0); M.sideGlass_m2 = r3(sideGlass);
  if (cat) {
    for (const k of ['h_l', 'wb_l', 'ovf_l', 'clear', 'wr_h', 'gh_h', 'flat']) {
      if (M[k] == null) { fail('proportions', `${k} not measurable`); continue; }
      const [lo, hi] = cat[k];
      if (M[k] < lo - 1e-9 || M[k] > hi + 1e-9) fail('proportions', `${k} ${M[k]} outside ${assumed} range ${lo}..${hi}`);
    }
    if (M.paint < 0.22) fail('materials', `only ${Math.round(M.paint * 100)}% of the body is paint`);
  }
  // Wheels: radius, arch fit, alignment with the spec's axles.
  if (parts.wheel && parts.wheel.position.length) {
    const wb2 = bounds(parts.wheel.position), r = Math.max(wb2.mx[0], wb2.mx[1]);
    M.wheelR = r3(r);
    if (Math.abs(r - wr) > wr * 0.04) fail('wheels', `wheel radius ${r3(r)} vs spec ${wr}`);
  }
  const P = mod.P;
  if (P && P.axle != null) {
    if (Math.abs(P.axle - ax) > 0.02) fail('wheels', `arches centered at ±${P.axle} but the axles are at ±${r3(ax)}`);
    const gap = P.archR - P.wr;
    M.archGap = r3(gap);
    if (gap < 0.02 || gap > 0.09) fail('wheels', `arch gap ${r3(gap)} m (tire clearance 0.02..0.09 expected)`);
    if (Math.abs(P.wr - wr) > 0.005) fail('wheels', `arches cut for wheel radius ${P.wr}, spec ${wr}`);
  }
  // Floating exterior parts and lamps: components farther than 3 cm from the hull.
  const float = floating(body, lamps);
  M.floating = float.length;
  for (const f of float.slice(0, 5)) (typeof f.gap === 'number' && f.gap < 0.05 ? warn : fail)('attachment', `${f.what} ${f.gap} m from the body at x ${f.x}, y ${f.y}`);
  // Required features.
  // FEATURES: an array of names or an object of flags ({ box: true }).
  const F0 = mod.FEATURES || [];
  const claims = new Set(Array.isArray(F0) ? F0 : Object.keys(F0).filter((k) => F0[k]));
  const have = {
    headLamps: lamps.position.some((v, i) => i % 3 === 0 && v > bb.mx[0] - 0.45),
    tailLamps: lamps.position.some((v, i) => i % 3 === 0 && v < bb.mn[0] + 0.45),
    sideGlass: sideGlass > 0.25,
    doors1: claims.has('doors1') || claims.has('doors2') || (P && P.seams && P.seams.length >= 2),
    doors2: claims.has('doors2') || (P && P.seams && P.seams.length >= 3),
    mirrors: W > spec.width + 0.05,
    bed: !!(P && P.bed) || claims.has('bed'),
    box: !!(P && P.box) || claims.has('box'),
    chassis: claims.has('chassis'), rearBumper: claims.has('rearBumper'), markers: claims.has('markers'),
    commercialWheel: claims.has('commercialWheel'),
  };
  if (cat) for (const f of cat.requires) if (!have[f]) fail('features', `missing ${f}`);
  // Windshield: the cockpit view (src/render/carinterior.js measureCabin)
  // finds the windshield as the frontmost glass near the center line; with
  // none in the front half it takes rear glass and the cabin shell lands
  // behind the vehicle.
  let ws = false;
  for (let i = 0; i < glass.position.length && !ws; i += 3) ws = glass.position[i] > 0 && Math.abs(glass.position[i + 2]) < 0.22 * spec.width && glass.position[i + 1] > 0.35 * spec.height;
  if (!ws) fail('features', 'missing windshield glass near the center line in the front half (the cockpit view measures the cabin from it)');
  if (cat && cat.bedDepth) {
    const d = mod.MEASURE?.bedDepth ?? P?.bed?.depth, bl = mod.MEASURE?.bedLength ?? (P?.bed ? P.bed.cab - P.rear[7] : null);
    if (d != null && (d < cat.bedDepth[0] || d > cat.bedDepth[1])) fail('proportions', `bed depth ${d} outside ${cat.bedDepth.join('..')}`);
    if (bl != null && (bl / L < cat.bed_l[0] || bl / L > cat.bed_l[1])) fail('proportions', `bed length ${r3(bl / L)} of the car outside ${cat.bed_l.join('..')}`);
  }
  if (cat && cat.box_l) {
    const bl = mod.MEASURE?.boxLength ?? (P?.box ? P.box.x - P.rear[7] : null);
    if (bl != null && (bl / L < cat.box_l[0] || bl / L > cat.box_l[1])) fail('proportions', `box length ${r3(bl / L)} of the truck outside ${cat.box_l.join('..')}`);
  }
  if (!parts.wheel) warn('wheels', 'design keeps the production wheel');
  return finish(out);
}

function finish(o) { o.verdict = o.fails.length ? 'reject' : 'visual-review'; return o; }
const r3 = (v) => Math.round(v * 1000) / 1000;
function bounds(pos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const a = i % 3; if (pos[i] < mn[a]) mn[a] = pos[i]; if (pos[i] > mx[a]) mx[a] = pos[i]; }
  return { mn, mx };
}
function forVerts(pos, fn) { for (let i = 0; i < pos.length; i += 3) fn(pos[i], pos[i + 1], pos[i + 2]); }
function forTris(part, fn) {
  const P = part.position;
  for (let t = 0; t < P.length; t += 9) {
    const u = [P[t + 3] - P[t], P[t + 4] - P[t + 1], P[t + 5] - P[t + 2]], v = [P[t + 6] - P[t], P[t + 7] - P[t + 1], P[t + 8] - P[t + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    fn([(P[t] + P[t + 3] + P[t + 6]) / 3, (P[t + 1] + P[t + 4] + P[t + 7]) / 3, (P[t + 2] + P[t + 5] + P[t + 8]) / 3], [n[0] / l, n[1] / l, n[2] / l], l / 2, part.cls[t / 3]);
  }
}
// Connected components (by shared vertex position, 1 mm) of the body's
// exterior pieces (paint, chrome) and of the lamps; each must come within
// 3 cm of another component's vertices (the hull or a part it sits on).
// Distance from a point to the triangle whose first coordinate is at P[o].
function pointTri(px, py, pz, P, o) {
  const ax = P[o], ay = P[o + 1], az = P[o + 2];
  const abx = P[o + 3] - ax, aby = P[o + 4] - ay, abz = P[o + 5] - az;
  const acx = P[o + 6] - ax, acy = P[o + 7] - ay, acz = P[o + 8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d00 = abx * abx + aby * aby + abz * abz, d01 = abx * acx + aby * acy + abz * acz, d11 = acx * acx + acy * acy + acz * acz;
  const d20 = apx * abx + apy * aby + apz * abz, d21 = apx * acx + apy * acy + apz * acz;
  const den = d00 * d11 - d01 * d01;
  let v = den > 1e-12 ? (d11 * d20 - d01 * d21) / den : 0, w = den > 1e-12 ? (d00 * d21 - d01 * d20) / den : 0;
  if (v < 0 || w < 0 || v + w > 1) { // outside: nearest of the three edges
    const seg = (sx, sy, sz, ex, ey, ez) => {
      const dx = ex - sx, dy = ey - sy, dz = ez - sz, l = dx * dx + dy * dy + dz * dz;
      const u = l > 1e-12 ? Math.max(0, Math.min(1, ((px - sx) * dx + (py - sy) * dy + (pz - sz) * dz) / l)) : 0;
      return Math.hypot(px - sx - u * dx, py - sy - u * dy, pz - sz - u * dz);
    };
    const bx = ax + abx, by = ay + aby, bz = az + abz, cx = ax + acx, cy = ay + acy, cz = az + acz;
    return Math.min(seg(ax, ay, az, bx, by, bz), seg(bx, by, bz, cx, cy, cz), seg(cx, cy, cz, ax, ay, az));
  }
  return Math.hypot(apx - v * abx - w * acx, apy - v * aby - w * acy, apz - v * abz - w * acz);
}
export function floating(body, lamps) {
  const comps = [];
  for (const [part, what, keep] of [[body, 'part', (c) => c === 0 || c === 1 || c === 3], [lamps, 'lamp', () => true]]) {
    const P = part.position, n = P.length / 3, parent = new Int32Array(n).map((_, i) => i), key = new Map();
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(P[i * 3] * 1000)},${Math.round(P[i * 3 + 1] * 1000)},${Math.round(P[i * 3 + 2] * 1000)}`;
      const j = key.get(k);
      if (j === undefined) key.set(k, i); else parent[find(i)] = find(j);
    }
    for (let t = 0; t < n; t += 3) { parent[find(t + 1)] = find(t); parent[find(t + 2)] = find(t); }
    const groups = new Map();
    for (let t = 0; t < n; t += 3) {
      if (!keep(part.cls[t])) continue;
      const r = find(t);
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r).push(t, t + 1, t + 2);
    }
    for (const vs of groups.values()) comps.push({ what, vs, P });
  }
  // Spatial hash of every body triangle (all classes) by the cells its box
  // covers, so a part lying on a big sparse panel finds the panel itself.
  const cell = 0.05, grid = new Map(), owner = new Map();
  comps.forEach((c, ci) => { for (const v of c.vs) owner.set(c.P === body.position ? v : -1 - v, ci); });
  const bp = body.position;
  for (let t = 0; t < bp.length / 3; t += 3) {
    const lo = [0, 1, 2].map((k) => Math.floor((Math.min(bp[t * 3 + k], bp[t * 3 + 3 + k], bp[t * 3 + 6 + k]) - 0.03) / cell));
    const hi = [0, 1, 2].map((k) => Math.floor((Math.max(bp[t * 3 + k], bp[t * 3 + 3 + k], bp[t * 3 + 6 + k]) + 0.03) / cell));
    for (let gx = lo[0]; gx <= hi[0]; gx++) for (let gy = lo[1]; gy <= hi[1]; gy++) for (let gz = lo[2]; gz <= hi[2]; gz++) {
      const k = `${gx},${gy},${gz}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(t);
    }
  }
  const res = [];
  // The main shell is the body component with the largest surface area.
  const areaOf = (c) => { let a = 0; for (let k = 0; k < c.vs.length; k += 3) { const o = c.vs[k] * 3, P = c.P; const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2]; a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); } return a; };
  const areas = comps.map((c) => (c.what === 'part' ? areaOf(c) : 0));
  const biggest = areas.reduce((m, a, i) => (a > 0 && (m < 0 || a > areas[m]) ? i : m), -1);
  comps.forEach((c, ci) => {
    if (ci === biggest) return;
    let best = Infinity;
    for (const v of c.vs) {
      const x = c.P[v * 3], y = c.P[v * 3 + 1], z = c.P[v * 3 + 2];
      for (const t of grid.get(`${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`) || []) {
        if (c.P === bp && owner.get(t) === ci) continue;
        const dd = pointTri(x, y, z, bp, t * 3);
        if (dd < best) best = dd;
      }
      if (best < 0.03) break;
    }
    if (best >= 0.03 && c.P === bp) {
      // The other way round too: body vertices against this part's triangles
      // (a sparse part resting on a dense body, e.g. a bumper on frame rails).
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const v of c.vs) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], bp[v * 3 + k] - 0.03); hi[k] = Math.max(hi[k], bp[v * 3 + k] + 0.03); }
      for (let i = 0; i < bp.length / 3 && best >= 0.03; i++) {
        const x = bp[i * 3], y = bp[i * 3 + 1], z = bp[i * 3 + 2];
        if (x < lo[0] || x > hi[0] || y < lo[1] || y > hi[1] || z < lo[2] || z > hi[2] || owner.get(i) === ci) continue;
        for (let k = 0; k < c.vs.length; k += 3) { const dd = pointTri(x, y, z, bp, c.vs[k] * 3); if (dd < best) best = dd; }
      }
    }
    if (best >= 0.03) {
      const v = c.vs[0];
      res.push({ what: c.what, gap: Number.isFinite(best) ? r3(best) : '>0.1', x: r3(c.P[v * 3]), y: r3(c.P[v * 3 + 1]) });
    }
  });
  return res;
}

export function reportMd(rows) {
  const lines = ['# V6 quality gates', '', 'Deterministic geometry gates per category (scripts/vehicle-lab-v6/categories.mjs). `visual-review` means every gate passed and the candidate may go to visual review; it approves nothing.', '',
    '| design | spec | category | verdict | h/l | clear m | wr/h | greenhouse | flat | fails |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of rows) {
    const m = r.metrics;
    lines.push(`| ${r.id} | ${r.spec} | ${r.category || '-'} | ${r.verdict} | ${m.h_l ?? '-'} | ${m.clear ?? '-'} | ${m.wr_h ?? '-'} | ${m.gh_h ?? '-'} | ${m.flat ?? '-'} | ${r.fails.length} |`);
  }
  lines.push('', '## Rejection reasons', '');
  for (const r of rows) if (r.fails.length) lines.push(`### ${r.id}`, ...r.fails.map((f) => `- ${f}`), '');
  return lines.join('\n') + '\n';
}

if (process.argv[1] && process.argv[1].endsWith('gates.mjs')) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
  const first = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '';
  const ids = first ? first.split(',') : readdirSync(DESIGNS).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)).sort();
  const out = resolve(arg('out', 'build/vehicle-gates'));
  mkdirSync(out, { recursive: true });
  const rows = [];
  for (const id of ids) rows.push(await gateDesign(id));
  writeFileSync(join(out, 'report.json'), JSON.stringify(rows, null, 1));
  writeFileSync(join(out, 'report.md'), reportMd(rows));
  for (const r of rows) console.log(`${r.verdict === 'reject' ? 'REJECT' : 'review'} ${r.id} (${r.category || '-'}): ${r.fails.length} fails`);
}
