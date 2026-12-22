// Streetwear pieces for the player's outfits (owner 2026-12-22: "have a
// little fun with these people and remember the TikTok generation"): the
// look field `gear` names a set below, and this module dresses the body the
// builder makes (render/personbody.js setPersonGear): colors and extra cloth
// on the builder's own torso, sleeve and leg surfaces, and added pieces
// (block numbers and letters, a smiley, stars, a bucket hat, a cap worn
// backwards, a cowboy hat, headphones, a belt buckle). Build time only;
// nothing here runs per frame. The colors come from the look itself:
// shirt, trousers, hat, accent (trim) and accent2 (print).
import { setPersonGear, lin } from './personbody.js';

const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// The sets. Surface keys: side (trim panels down the torso's sides), rib
// (trim at the hem), sleeve ('trim' | 'print' color), legStripe, dye (three
// tie-dye colors), yoke, flames, loose/legLoose (extra cloth, meters).
// Pieces: number, letter, smiley, stars, back (the print again on the back),
// hat ('bucket' | 'backcap' | 'cowboy'), phones (headphones on the neck), buckle.
export const GEAR_SETS = {
  hoops: { side: true, number: '18', back: true, loose: 0.006, legLoose: 0.014, legStripe: true },
  gameday: { number: '7', back: true, sleeve: 'print', loose: 0.012, legLoose: 0.012, hat: 'backcap' },
  varsity: { sleeve: 'print', rib: true, letter: 'P', hat: 'backcap' },
  bighoodie: { smiley: true, loose: 0.018, legLoose: 0.02, phones: true },
  tiedye: { dye: [0x19c3c0, 0xff7aa2, 0xffd23f], hat: 'bucket' },
  tracksuit: { sleeve: 'stripe', legStripe: true, loose: 0.006, legLoose: 0.01, hat: 'bucket' },
  rodeo: { yoke: true, hat: 'cowboy', buckle: true },
  flames: { flames: true, legLoose: 0.012 },
  allstar: { stars: true, legStripe: true, legLoose: 0.01 },
};
export const gearOf = (id) => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(GEAR_SETS, id) ? GEAR_SETS[id] : null);

// ---- block glyphs on a 3 x 5 grid (rows top to bottom) -----------------------------
const GLYPHS = {
  0: ['###', '# #', '# #', '# #', '###'], 1: [' # ', '## ', ' # ', ' # ', '###'], 2: ['###', '  #', '###', '#  ', '###'],
  3: ['###', '  #', '###', '  #', '###'], 4: ['# #', '# #', '###', '  #', '  #'], 5: ['###', '#  ', '###', '  #', '###'],
  6: ['###', '#  ', '###', '# #', '###'], 7: ['###', '  #', '  #', ' # ', ' # '], 8: ['###', '# #', '###', '# #', '###'],
  9: ['###', '# #', '###', '  #', '###'], P: ['###', '# #', '###', '#  ', '#  '],
};
/** The filled cells of a text as rectangles [u0, v0, u1, v1] in cells (u right, v up), runs merged along u. */
export function glyphRects(text) {
  const out = [];
  let u = 0;
  for (const ch of String(text)) {
    const g = GLYPHS[ch];
    if (!g) continue;
    for (let r = 0; r < 5; r++) {
      let c = 0;
      while (c < 3) {
        if (g[r][c] !== '#') { c++; continue; }
        let e = c;
        while (e < 3 && g[r][e] === '#') e++;
        out.push([u + c, 4 - r, u + e, 5 - r]);
        c = e;
      }
    }
    u += 4;
  }
  return out;
}

// ---- where the torso's cloth is -----------------------------------------------------
// The builder's trunk rings (render/personbody.js buildPerson: y, front, back,
// half width, center x) for a figure with no belly: prints sit on them.
const RINGS = [[1.045, 0.094, 0.096, 0.152, -0.002], [1.1, 0.094, 0.084, 0.131, 0.002], [1.17, 0.102, 0.088, 0.1385, 0.005],
  [1.25, 0.114, 0.1, 0.156, 0.007], [1.32, 0.122, 0.112, 0.166, 0.007], [1.38, 0.114, 0.118, 0.177, 0.003], [1.42, 0.102, 0.106, 0.186, -0.004]];
const CLOTH = { jacket: 0.01, hoodie: 0.01 };
/** x of the torso's cloth at height y and side z (meters), on the front (dir 1) or the back (dir -1). */
export function torsoX(L, set, y, z, dir = 1) {
  let k = 1;
  while (k < RINGS.length - 1 && RINGS[k][0] < y) k++;
  const a = RINGS[k - 1], b = RINGS[k];
  const t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
  const at = (i) => a[i] + (b[i] - a[i]) * t;
  const bw = 0.93 + L.build * 0.15;
  const d = (set.loose || 0) + (CLOTH[L.outfit] ?? (L.camp ? 0.007 : 0.004));
  const r = (dir > 0 ? at(1) : at(2)) + d;
  const w = at(3) * (y > 1.17 ? bw : 1) + d;
  const q = Math.min(0.98, Math.abs(z) / w);
  return at(4) + dir * r * Math.pow(1 - Math.pow(q, 2.2), 1 / 2.2);
}

const near3 = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 0.004;

// A flat patch on the torso's cloth: the rectangle z0..z1, y0..y1 on the front or back, cut into strips
// that follow the chest's curve. Written straight into the build (one-sided, lit like the cloth).
function patch(bd, L, set, T, z0, y0, z1, y1, col, dir, lift = 0.004) {
  const n = Math.max(1, Math.ceil(Math.abs(z1 - z0) / 0.03));
  const bone = y0 > 1.1 ? T.B.torso : T.B.body;
  const base = bd.count;
  for (let i = 0; i <= n; i++) {
    const z = z0 + (z1 - z0) * (i / n);
    for (const y of [y0, y1]) {
      bd.p.push(torsoX(L, set, y, z, dir) + dir * lift, y, z);
      bd.n.push(dir, 0, 0);
      bd.c.push(col[0], col[1], col[2]);
      bd.si.push(bone, 0, 0, 0);
      bd.sw.push(1, 0, 0, 0);
      bd.count++;
    }
  }
  // Wound so the face looks along `dir` whichever way z runs.
  const flip = (z1 - z0) * dir > 0;
  for (let i = 0; i < n; i++) {
    const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
    if (flip) bd.i.push(a, b, c, b, d, c);
    else bd.i.push(a, c, b, b, c, d);
  }
}
// Block text centered at (zc, yc): `cell` meters a cell wide, 1.25 cells tall. On the back it reads from behind.
function text(bd, L, set, T, str, zc, yc, cell, col, dir) {
  const rects = glyphRects(str);
  const wide = String(str).length * 4 - 1, ch = cell * 1.25;
  for (const [u0, v0, u1, v1] of rects) {
    const za = (u0 - wide / 2) * cell, zb = (u1 - wide / 2) * cell;
    // Seen from the front, the figure's own +z is on the viewer's left: text runs toward -z there, +z on the back.
    patch(bd, L, set, T, zc - dir * za, yc + (v0 - 2.5) * ch, zc - dir * zb, yc + (v1 - 2.5) * ch, col, dir);
  }
}
// A filled shape from a center and a rim of [z, y] points, as thin wedges of patches is costly: one fan, flat on the chest.
function fan(bd, L, set, T, zc, yc, rim, col, dir, lift) {
  const base = bd.count;
  const put = (z, y) => {
    bd.p.push(torsoX(L, set, y, z, dir) + dir * lift, y, z);
    bd.n.push(dir, 0, 0);
    bd.c.push(col[0], col[1], col[2]);
    bd.si.push(T.B.torso, 0, 0, 0);
    bd.sw.push(1, 0, 0, 0);
    bd.count++;
  };
  put(zc, yc);
  for (const [z, y] of rim) put(zc + z, yc + y);
  const N = rim.length;
  for (let i = 0; i < N; i++) {
    const a = base, b = base + 1 + i, c = base + 1 + ((i + 1) % N);
    // The rim runs counter-clockwise in (z, y); facing +x that is clockwise from outside, so swap for the front.
    if (dir > 0) bd.i.push(a, c, b);
    else bd.i.push(a, b, c);
  }
}
const ring = (n, r, r2 = r, turn = 0) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2, k = i & 1 ? r2 : r;
    out.push([Math.cos(a) * k, Math.sin(a) * k]);
  }
  return out;
};

// ---- the surfaces: colors and cloth on the builder's own torso, sleeves and legs ------
function surface(L, far) {
  const set = gearOf(L.gear);
  if (!set) return null;
  const shirt = lin(L.shirt), trim = lin(L.accent ?? 0xffffff), print = lin(L.accent2 ?? 0xffffff);
  const out = {};
  const dye = set.dye ? set.dye.map(lin) : null;
  if (set.side || set.rib || dye || set.yoke || set.flames) {
    out.torso = (c, ca, sa, y) => {
      if (!near3(c, shirt)) return c; // the trousers under the hem, a jacket's inner shirt, a pocket
      const ang = Math.atan2(sa, ca);
      if (set.rib && y < 0.925) return trim;
      if (set.side && Math.abs(sa) > 0.9 && y < 1.36) return trim;
      if (dye) {
        // Soft rings round a point on the chest, pushed about so no two shirts of cloth read alike.
        const dz = sa * 0.16, dy = y - 1.24, r = Math.hypot(dz * (ca > 0 ? 1 : 1.4), dy) * 21 + Math.sin(ang * 3 + y * 9) * 0.7;
        const f = ((r % 3) + 3) % 3, i = Math.floor(f), t = f - i;
        return mix(dye[i], dye[(i + 1) % 3], t < 0.5 ? 0 : (t - 0.5) * 2);
      }
      if (set.yoke && ca > 0.985 && y < 1.4) return mul(c, 0.72); // a button line down the front
      if (set.flames) {
        const h = 0.07 + 0.11 * Math.abs(Math.sin(ang * 4 + 0.6)), up = y - 0.965;
        return up < h * 0.45 ? print : up < h ? trim : c;
      }
      return c;
    };
  }
  if (set.sleeve === 'print') out.sleeve = print;
  else if (set.sleeve === 'trim') out.sleeve = trim;
  else if (set.sleeve === 'stripe') out.sleeve = (ca, sa) => (Math.abs(ca) < 0.3 && sa > 0 ? trim : shirt);
  if (set.legStripe) out.leg = (c, ca, sa) => (sa > 0.86 ? trim : c);
  if (set.loose) out.torsoLoose = (y) => set.loose * (y > 1.4 ? Math.max(0, (1.5 - y) / 0.1) : 1);
  if (set.legLoose) out.legLoose = () => set.legLoose * (far ? 0.8 : 1);
  return out;
}

// ---- the pieces --------------------------------------------------------------------
function add(bd, L, far, T) {
  const set = gearOf(L.gear);
  if (!set) return;
  const trim = T.lin(L.accent ?? 0xffffff), print = T.lin(L.accent2 ?? 0xffffff), hat = T.lin(L.hat ?? 0x1a1c20);
  const H = T.HEAD, B = T.B;
  if (!far) {
    if (set.number) {
      text(bd, L, set, T, set.number, 0, 1.25, set.number.length > 1 ? 0.026 : 0.034, print, 1);
      if (set.back) text(bd, L, set, T, set.number, 0, 1.27, set.number.length > 1 ? 0.03 : 0.04, print, -1);
    }
    if (set.letter) text(bd, L, set, T, set.letter, 0.088, 1.31, 0.02, trim, 1);
    if (set.smiley) {
      fan(bd, L, set, T, 0, 1.26, ring(14, 0.07), print, 1, 0.004);
      const ink = T.lin(0x1b1b20);
      patch(bd, L, set, T, 0.034, 1.27, 0.016, 1.298, ink, 1, 0.006);
      patch(bd, L, set, T, -0.016, 1.27, -0.034, 1.298, ink, 1, 0.006);
      for (let i = 0; i < 5; i++) {
        const z = 0.04 - i * 0.016, lift = Math.abs(i - 2) * Math.abs(i - 2) * 0.006;
        patch(bd, L, set, T, z, 1.224 + lift, z - 0.016, 1.236 + lift, ink, 1, 0.006);
      }
    }
    if (set.stars) for (const [z, y, r] of [[0, 1.27, 0.062], [0.085, 1.345, 0.026], [-0.085, 1.345, 0.026]]) fan(bd, L, set, T, z, y, ring(10, r, r * 0.42, Math.PI / 2), print, 1, 0.004);
    if (set.buckle) T.blob(bd, torsoX(L, set, 1.04, 0, 1) + 0.006, 1.04, 0, 0.008, 0.022, 0.03, T.lin(0xe0b040), B.body, { seg: 8, rows: 3, p: 4 });
    if (set.phones) {
      // Headphones round the neck: the band behind, a cup resting on each collarbone.
      const path = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 9) * Math.PI * 1.25 + Math.PI * 0.375; // open at the front
        path.push([-0.012 + Math.cos(a) * 0.085, 1.5 - Math.max(0, Math.cos(a)) * 0.05, Math.sin(a) * 0.085]);
      }
      for (let i = 8; i > 0; i--) path.push([path[i][0], path[i][1] - 0.012, path[i][2]]);
      T.loop(bd, path, 0.008, T.lin(0x1b1b20), B.torso, 5);
      for (const s of [-1, 1]) T.blob(bd, 0.052, 1.452, s * 0.07, 0.03, 0.038, 0.018, (nx, ny, nz) => (nz * s > 0.5 ? trim : T.lin(0x1b1b20)), B.torso, { seg: 8, rows: 4, p: 2.6 });
    }
  }
  if (set.hat === 'backcap') {
    // A cap worn backwards: the crown, its peak behind and tipped down, the strap's gap over the brow.
    T.shell(bd, (r, v, ca) => (r === 0 && ca > 0.75 ? T.mul(hat, 0.55) : hat), 0.5, 0.26, 0.1, 0.1, { lift: 0.04, rows: 4 });
    const xb = H.x - (T.headFront(H.y + 0.05, 0) - H.x) - 0.03;
    T.blob(bd, xb, H.y + 0.05, 0, 0.062, 0.012, 0.08, hat, B.head, { seg: 10, rows: 3, deform: (pt) => { pt.y -= Math.max(0, -pt.x) * 0.3; } });
  } else if (set.hat === 'bucket') {
    // A bucket hat: a soft crown and a short brim that slopes down all round.
    T.shell(bd, (r) => (r === 1 ? trim : hat), 0.4, 0.3, 0.24, 0.15, { lift: 0.02, rows: 4, seg: 12 });
    T.blob(bd, H.x - 0.004, H.y + 0.062, 0, 0.158, 0.012, 0.146, (nx, ny) => (ny > 0 ? hat : T.mul(hat, 0.72)), B.head, {
      seg: 14, rows: 3, deform: (pt) => { const r2 = (pt.x * pt.x + pt.z * pt.z) / 0.022; pt.y -= Math.max(0, r2 - 0.3) * 0.055; },
    });
  } else if (set.hat === 'cowboy') {
    // A cowboy hat: a tall creased crown, a wide brim rolled up at the sides.
    T.shell(bd, (r) => (r === 0 ? trim : hat), 0.42, 0.32, 0.24, 0.17, { lift: 0.3, rows: 5, seg: 12 });
    T.blob(bd, H.x - 0.004, H.y + 0.066, 0, 0.225, 0.011, 0.19, (nx, ny) => (ny > 0 ? hat : T.mul(hat, 0.7)), B.head, {
      seg: 16, rows: 3, deform: (pt) => { pt.y += (pt.z * pt.z) / 0.036 * 0.07 - (pt.x * pt.x) / 0.05 * 0.02; },
    });
  }
}

setPersonGear({ surface, add });
