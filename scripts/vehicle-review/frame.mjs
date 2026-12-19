// Pure helpers for the vehicle review package (no DOM, no three.js): the
// scene list, camera framing that keeps the whole vehicle in shot, and the
// automatic findings that open each candidate's rejection report.

// Studio first (neutral light; the hour does not matter), then day, sunset and
// night. az: degrees from the nose toward the vehicle's right (+z local),
// el: degrees above level, fov: vertical degrees.
export const SCENES = [
  { name: 'studio-fq', hour: 13, studio: true, az: 38, el: 13, fov: 30 },
  { name: 'studio-rq', hour: 13, studio: true, az: 142, el: 13, fov: 30 },
  { name: 'studio-side', hour: 13, studio: true, az: 90, el: 3, fov: 26 },
  { name: 'studio-front', hour: 13, studio: true, az: 0, el: 6, fov: 26 },
  { name: 'studio-rear', hour: 13, studio: true, az: 180, el: 6, fov: 26 },
  { name: 'day-fq', hour: 13, az: 38, el: 13, fov: 34 },
  { name: 'day-rq', hour: 13, az: 142, el: 13, fov: 34 },
  { name: 'day-side', hour: 13, az: 90, el: 4, fov: 30 },
  { name: 'day-front', hour: 13, az: 0, el: 7, fov: 30 },
  { name: 'day-rear', hour: 13, az: 180, el: 7, fov: 30 },
  { name: 'day-drive', hour: 13, chase: true, fov: 60 },
  { name: 'day-medium', hour: 13, level: 'medium', az: -14, el: 4, fov: 16, distance: 30 },
  { name: 'sunset-fq', hour: 19.2, az: 38, el: 13, fov: 34 },
  { name: 'sunset-rq', hour: 19.2, az: 142, el: 13, fov: 34 },
  { name: 'sunset-drive', hour: 19.2, chase: true, fov: 60 },
  { name: 'night-fq', hour: 22, az: 38, el: 13, fov: 34 },
  { name: 'night-rq', hour: 22, az: 142, el: 13, fov: 34 },
  { name: 'night-drive', hour: 22, chase: true, fov: 60 },
];

export const ASPECT = 915 / 412;
const D = Math.PI / 180;

// Column-major 4x4 times a point.
const apply = (m, p) => ({ x: m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y: m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], z: m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14] });

// Screen extent [minX, maxX, minY, maxY] (normalized units) of the box
// corners seen from eye e looking at t (both local), or null if a corner is
// behind the eye.
function extent(min, max, e, t, fov, aspect) {
  const f = norm(sub(t, e)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  const tv = Math.tan((fov * D) / 2), th = tv * aspect;
  const x = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const p = [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]];
    const q = sub(p, e), z = dot(q, f);
    if (z <= 0.05) return null;
    const sx = dot(q, r) / (z * th), sy = dot(q, u) / (z * tv);
    x[0] = Math.min(x[0], sx); x[1] = Math.max(x[1], sx); x[2] = Math.min(x[2], sy); x[3] = Math.max(x[3], sy);
  }
  return { x, r, u, th, tv };
}
const worst = (ex) => (ex ? Math.max(-ex.x[0], ex.x[1], -ex.x[2], ex.x[3]) : Infinity);

// Camera for a scene around box { min, max, m } (vehicle frame, world matrix):
// { x, y, z, tx, ty, tz, fov } in world space, as window.__lab.camera takes it.
// Fitted views keep every box corner inside margin of the frame and centre
// the box on screen, so the whole vehicle is in shot from every angle.
export function fitCamera(sc, box, aspect = ASPECT, margin = 0.94) {
  const { min, max, m } = box;
  const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const len = max[0] - min[0], top = max[1];
  let e, t;
  if (sc.chase) {
    // The normal third-person driving view, scaled to the vehicle's length.
    e = [min[0] - Math.max(4.4, 1.05 * len), top + 1.0 + 0.06 * len, c[2]];
    t = [max[0] + 4, Math.min(1.2, top * 0.6), c[2]];
  } else {
    const d = [Math.cos(sc.el * D) * Math.cos(sc.az * D), Math.sin(sc.el * D), Math.cos(sc.el * D) * Math.sin(sc.az * D)];
    t = c;
    const fit = () => {
      if (sc.distance) return Math.max(sc.distance, 4 * len);
      let lo = 0.5, hi = 600;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (worst(extent(min, max, add(t, mul(d, mid)), t, sc.fov, aspect)) > margin) lo = mid; else hi = mid;
      }
      return hi;
    };
    let dist = fit();
    // Centre the projected box (perspective makes the near corners larger).
    for (let k = 0; k < 4 && !sc.distance; k++) {
      const ex = extent(min, max, add(t, mul(d, dist)), t, sc.fov, aspect);
      if (!ex) break;
      const ox = ((ex.x[0] + ex.x[1]) / 2) * dist * ex.th, oy = ((ex.x[2] + ex.x[3]) / 2) * dist * ex.tv;
      t = add(t, add(mul(ex.r, ox), mul(ex.u, oy)));
      dist = fit();
    }
    e = add(t, mul(d, dist));
    e[1] = Math.max(e[1], 0.35);
  }
  const E = apply(m, e), T = apply(m, t);
  return { x: E.x, y: E.y, z: E.z, tx: T.x, ty: T.y, tz: T.z, fov: sc.fov };
}

const ext = (b) => (b ? [b.max[0] - b.min[0], b.max[1], b.max[2] - b.min[2]] : null);

// Automatic findings (defects block review; flags need a person's look). The
// visual verdict is never automatic: these only open the rejection report.
export function findings(s, kind, errors = []) {
  const out = [];
  const defect = (text) => out.push({ level: 'defect', text }), flag = (text) => out.push({ level: 'flag', text });
  const P = s.drawn && s.drawn.production, C = s.drawn && s.drawn.candidate;
  if (!s.box || !s.box.candidate) defect('candidate was not drawn (no visible geometry measured)');
  if (kind === 'car' && s.hero) for (const side of ['production', 'candidate']) if (s.hero[side] === false) defect(`${side}: the full hero model never drew; its close shots show the near reduction instead`);
  if (kind === 'car' && s.framing) {
    const low = Object.entries(s.framing).filter(([k, f]) => /:(studio|day|sunset|night)-(fq|rq|side|front|rear)$/.test(k) && f.level && f.level !== 'near-full').map(([k]) => k);
    if (low.length) defect(`close shots drawn without the full hero model: ${low.join(', ')}`);
  }
  if (C && C.source === 'procedural' && kind === 'car') defect('the procedural stand-in was drawn instead of the candidate model');
  if (kind === 'car' && s.build && s.build.checks) {
    const flipped = Object.values(s.build.checks).reduce((a, v) => a + v.flipped, 0), nan = Object.values(s.build.checks).reduce((a, v) => a + v.nan, 0);
    if (flipped) defect(`${flipped} triangles with normals against their winding (dark or see-through patches)`);
    if (nan) defect(`${nan} triangles with invalid numbers`);
  }
  if (s.gates) {
    for (const f of s.gates.fails || []) defect('category gate: ' + (typeof f === 'string' ? f : JSON.stringify(f)));
    for (const w of s.gates.warns || []) flag('category gate: ' + (typeof w === 'string' ? w : JSON.stringify(w)));
  }
  if (kind === 'craft' && s.build && s.build.qa) for (const q of s.build.qa) defect(q);
  if (P && C && P.tris) {
    const r = C.tris / P.tris;
    if (r > 1.3) flag(`draws ${C.tris} triangles at the hero level, ${r.toFixed(2)}x production (${P.tris})`);
  }
  if (P && C && C.draws > P.draws) flag(`${C.draws} draw calls against production's ${P.draws}`);
  if (s.bytes && s.bytes.production && s.bytes.candidate / s.bytes.production > 1.5) flag(`compressed model ${(s.bytes.candidate / 1024).toFixed(0)} KB, ${(s.bytes.candidate / s.bytes.production).toFixed(2)}x production`);
  const a = ext(s.box && s.box.production), b = ext(s.box && s.box.candidate);
  if (a && b) {
    const names = ['length', 'height', 'width'];
    for (let i = 0; i < 3; i++) {
      const d = (b[i] - a[i]) / a[i];
      if (Math.abs(d) > 0.04) flag(`${names[i]} ${b[i].toFixed(2)} m against production ${a[i].toFixed(2)} m (${d > 0 ? '+' : ''}${(d * 100).toFixed(0)}%): identity and the collision box follow production`);
    }
  }
  if (s.missing && s.missing.length) defect(`shots missing after a retry (renderer stall): ${s.missing.join(', ')}`);
  for (const e of errors) defect('page error during the shots: ' + e);
  return out;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
