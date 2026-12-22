// The narrow-gap net of the streets (world/ground.js netQuads) worked out
// at build time for the launch map (scripts/bakenet.mjs), so a phone does
// not flood it while the player drives: the flood was the longest piece of
// a street tile, up to 65 ms a 60 m box on a desktop, and the largest
// single source of garbage on a drive. One file per map, net/<map id>.js
// next to game.js (a module of one base64 string, as render/lodpack.js:
// the page's CSP allows no fetch). A map without a file floods as before.
//
// Layout (bytes): boxes in ascending order, each
//   box index step (varint, from the last box), kind (1 flat, 2 raised),
//   quad count (varint), 4 bytes a quad (first column, first row, end
//   column, end row on the net's lattice, from the box's own first), then
//   for a raised box one bit a quad: drawn as lawn (a median beside it).
// The quads and their order are exactly netQuads'. Pure: node tests too.

import { isLaunchMap } from './regions.js';

const STEP = 0.25; // m, world/ground.js NET_STEP
const first = (v) => Math.ceil(v / STEP - 1e-9);

/** Columns and rows of `box` m boxes over the `tile` m tiles of a city's bounds. */
export function netGrid(bounds, tile, box) {
  const per = Math.round(tile / box);
  return { x0: bounds.x0, z0: bounds.z0, box, nx: Math.ceil((bounds.x1 - bounds.x0) / tile) * per, nz: Math.ceil((bounds.z1 - bounds.z0) / tile) * per };
}

/** Packs the net: ask(x0, z0, x1, z1, kind) gives a box's quads, lawn(xa, za, xb, zb) a raised quad's look. */
export function encodeNet(grid, ask, lawn) {
  const out = [];
  const varint = (v) => { while (v > 127) { out.push((v & 127) | 128); v >>>= 7; } out.push(v); };
  let last = 0;
  for (let b = 0; b < grid.nx * grid.nz; b++) {
    const x0 = grid.x0 + (b % grid.nx) * grid.box, z0 = grid.z0 + Math.floor(b / grid.nx) * grid.box;
    for (let kind = 1; kind <= 2; kind++) {
      const q = ask(x0, z0, x0 + grid.box, z0 + grid.box, kind);
      if (!q.length) continue;
      varint(b - last);
      last = b;
      out.push(kind);
      varint(q.length / 4);
      for (let i = 0; i < q.length; i++) {
        const c = Math.round(q[i] / STEP + 0.5) - first(i % 2 ? z0 : x0);
        if (c < 0 || c > 255) throw new Error('net pack: quad outside its box');
        out.push(c);
      }
      if (kind === 2) {
        for (let i = 0; i < q.length; i += 32) {
          let bits = 0;
          for (let k = 0; k < 8 && i + k * 4 < q.length; k++) if (lawn(q[i + k * 4], q[i + k * 4 + 1], q[i + k * 4 + 2], q[i + k * 4 + 3])) bits |= 1 << k;
          out.push(bits);
        }
      }
    }
  }
  return Uint8Array.from(out);
}

/**
 * Reads a pack. `ask(x0, z0, x1, z1, kind)` returns { quads, lawn } of a
 * box (lawn: a flag a quad, null on a flat box), or null when the box is
 * not one of the pack's (the caller floods it then).
 */
export function decodeNet(bytes, grid) {
  const at = new Map(); // box * 2 + kind - 1: where its quad count starts
  let p = 0;
  const varint = () => { let v = 0, s = 0, b; do { b = bytes[p++]; v |= (b & 127) << s; s += 7; } while (b > 127); return v; };
  for (let b = 0; p < bytes.length;) {
    b += varint();
    const kind = bytes[p++];
    at.set(b * 2 + kind - 1, p);
    const n = varint();
    p += n * 4 + (kind === 2 ? (n + 7) >> 3 : 0);
  }
  if (p !== bytes.length) throw new Error('net pack: cut short');
  const NONE = { quads: new Float64Array(0), lawn: null };
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  return {
    boxes: at.size,
    ask(x0, z0, x1, z1, kind) {
      const i = Math.round((x0 - grid.x0) / grid.box), j = Math.round((z0 - grid.z0) / grid.box);
      if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) return null;
      if (!near(x0, grid.x0 + i * grid.box) || !near(z0, grid.z0 + j * grid.box) || !near(x1, x0 + grid.box) || !near(z1, z0 + grid.box)) return null;
      const s = at.get((j * grid.nx + i) * 2 + kind - 1);
      if (s === undefined) return NONE;
      p = s;
      const n = varint(), quads = new Float64Array(n * 4), qx = first(x0), qz = first(z0);
      for (let k = 0; k < n * 4; k++) quads[k] = ((k % 2 ? qz : qx) + bytes[p++] - 0.5) * STEP;
      let lawn = null;
      if (kind === 2) {
        lawn = new Uint8Array(n);
        for (let k = 0; k < n; k++) lawn[k] = (bytes[p + (k >> 3)] >> (k & 7)) & 1;
      }
      return { quads, lawn };
    },
  };
}

/** The packed bytes of a map, or null (no file for it, node, or unreadable). */
export async function loadNetPack(id) {
  if (!isLaunchMap(id) || typeof document === 'undefined' || typeof atob !== 'function') return null;
  try {
    const m = await import(/* @vite-ignore */ new URL(`./net/${id}.js`, import.meta.url).href);
    const s = atob(m.default), u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  } catch {
    return null;
  }
}
