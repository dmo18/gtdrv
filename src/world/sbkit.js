// South Beach street kit (docs/DESIGN_SB.md section 8): one table per
// district of what stands along its streets, and the rules that place it.
// The owner (2026-12-07): "your visuals, building types and styles need to
// match"; the district table (world/sbstyle.js) listed signs, furniture and
// lighting as words only. Here they are enforced:
//   - street lights: one pole and lamp style per district (LAMP_STYLES),
//     at a regular spacing along every block, on both sides of the main
//     shopping and hotel streets;
//   - street name signs: one sign style per district (SIGN_STYLES);
//   - sidewalk furniture: benches, bins, bike racks, bollards and planters,
//     chosen per district and only on its main streets, never in the
//     roadway and never in the path from a door to the curb;
//   - palms: on the palm boulevards (world/propsolid.js miamiPalmSpots, a
//     palm every 13 m) a lamp takes every second palm place, so palm and
//     lamp alternate; on the other main streets the kit plants its own
//     trees a quarter of the lamp spacing from each lamp;
//   - neon: the shop fronts on Lincoln Road get neon tubes (shopNeon), as
//     the Ocean Drive hotels have theirs (world/sbfronts.js).
// applyStreetKit runs at the end of the city build (world/miami.js) where
// the district styles apply; it writes street items with a placement spec
// that world/streetscape.js settles on the real curb profile, off the
// drivable surface, as it settles every other street prop. Pure: no
// three.js, no DOM.
import { SB_DISTRICTS, sbDistricts, sbStyled, sbNorthAt } from './sbstyle.js';
import { PALM_STREET, PALM_PLACES, propHash } from './propsolid.js';
import { planFronts } from './sbfronts.js';
import { walkOf, walkLeftOf, medianBand } from './junctions.js';

// Pole and lamp styles. h: m to the lamp; arm: m the lamp hangs out over
// the road (0: on top of the post).
export const LAMP_STYLES = {
  deco: { h: 4.8, arm: 0, name: 'Art Deco post: fluted teal column on a cast base, a round white globe on top' },
  mall: { h: 4.2, arm: 0, name: 'low white mall post with a drum lantern' },
  acorn: { h: 4.4, arm: 0, name: 'black post with an acorn globe' },
  cobra: { h: 7, arm: 1.75, name: 'tall gray pole with a cobra head out over the road' },
};
// Street name sign styles (the plate is the same name plate; post, finial
// and plate tint differ).
export const SIGN_STYLES = {
  deco: { post: 0xe9f4f0, band: 0x2a9d9d, finial: true, tint: 0x8fe8e0, name: 'white post with a teal band and a ball finial, aqua plates' },
  commercial: { post: 0x34302c, band: 0x34302c, finial: true, tint: 0xa8c0ff, name: 'dark bronze post with a cap, blue plates' },
  standard: { post: 0x6a7076, band: 0x6a7076, finial: false, tint: 0xffffff, name: 'gray post, green plates' },
};
// Sidewalk furniture the kit may place, and the least walk (m) each needs
// beside a road (a pedestrian mall has no such limit: it is all walk).
export const KIT_FURNITURE = { bench: 1.8, bin: 1.6, bikes: 1.8, bollard: 1.5, planter: 3.2, meter: 1.5, mailbox: 1.6, hydrant: 1.5 };
// Lamp spacing on a palm boulevard: every second palm place (world/propsolid.js, 13 m).
export const PALM_SLOT = 13;
export const PALM_LAMP_STEP = 2 * PALM_SLOT;
// m kept clear either side of the line from a door to the curb.
export const DOOR_CLEAR = 1.3;
// m from a junction's trimmed strip end to the first and last kit item.
export const END_PAD = 6;

/**
 * Per kit (a district row of world/sbstyle.js; the Collins and oceanfront
 * rows north of the style box are the Mid-Beach kits collinsNorth and
 * oceanfrontNorth):
 *   family   'deco' (Art Deco Ocean Drive and Collins south of 15th, the
 *            park, Espanola Way and the Flamingo Park blocks), 'commercial'
 *            (Lincoln Road, Washington Avenue, 5th Street, City Center) or
 *            'midbeach' (north of the style box)
 *   lamp     LAMP_STYLES key        step  m between lamps along a lit side
 *   both     lamps on both sides (staggered by half a step), else the
 *            sides take turns
 *   sign     SIGN_STYLES key
 *   main     the streets that get furniture and (tree) kit trees
 *   furniture  the furniture cycle along a main street's side
 *   extra    (optional) a second cycle, placed past the half way to the
 *            next lamp place (2026-12-20, directive section 17: a fuller
 *            street of bike racks, planters, meters and mailboxes)
 *   tree     'palmtree' | 'streettree' | '': the kit's own trees on a main
 *            street that is not a palm boulevard
 */
export const SB_KIT = {
  oceandrive: { family: 'deco', lamp: 'deco', step: 26, both: true, sign: 'deco', main: ['Ocean Drive'], furniture: ['bench', 'bin'], extra: ['bikes', 'planter', 'meter', 'bench'], tree: '' },
  lummus: { family: 'deco', lamp: 'deco', step: 26, both: true, sign: 'deco', main: ['Ocean Drive'], furniture: ['bench', 'bin'], extra: ['planter', 'bikes', 'bench'], tree: '' },
  collins: { family: 'deco', lamp: 'deco', step: 30, both: true, sign: 'deco', main: ['Collins Avenue'], furniture: ['bikes', 'bin'], extra: ['meter', 'mailbox', 'planter', 'meter'], tree: '' },
  oceanfront: { family: 'deco', lamp: 'deco', step: 30, both: true, sign: 'deco', main: ['Collins Avenue'], furniture: ['bin'], tree: '' },
  espanola: { family: 'deco', lamp: 'acorn', step: 24, both: true, sign: 'deco', main: ['Española Way', 'Espanola Way'], furniture: ['planter', 'bench'], tree: 'streettree' },
  flamingo: { family: 'deco', lamp: 'acorn', step: 36, both: false, sign: 'deco', main: [], furniture: [], tree: '' },
  washington: { family: 'commercial', lamp: 'cobra', step: 30, both: true, sign: 'commercial', main: ['Washington Avenue'], furniture: ['bin', 'bikes', 'bench'], extra: ['meter', 'hydrant', 'mailbox', 'meter'], tree: 'palmtree' },
  lincoln: { family: 'commercial', lamp: 'mall', step: 24, both: true, sign: 'commercial', main: ['Lincoln Road'], furniture: ['planter', 'bench', 'planter', 'bin'], tree: 'palmtree' },
  fifth: { family: 'commercial', lamp: 'cobra', step: 30, both: true, sign: 'commercial', main: ['5th Street'], furniture: ['bin', 'bench'], tree: 'palmtree' },
  citycenter: { family: 'commercial', lamp: 'cobra', step: 32, both: true, sign: 'commercial', main: ['Washington Avenue', '17th Street', 'Convention Center Drive'], furniture: ['bollard', 'bin', 'bollard', 'bench'], tree: 'palmtree' },
  collinsNorth: { family: 'midbeach', lamp: 'cobra', step: 32, both: true, sign: 'standard', main: ['Collins Avenue'], furniture: ['bin'], tree: '' },
  oceanfrontNorth: { family: 'midbeach', lamp: 'cobra', step: 32, both: true, sign: 'standard', main: ['Collins Avenue'], furniture: ['bin'], tree: '' },
  arthurgodfrey: { family: 'midbeach', lamp: 'cobra', step: 30, both: true, sign: 'standard', main: ['41st Street'], furniture: ['bin', 'bikes', 'bench'], tree: 'palmtree' },
  midbeachhomes: { family: 'midbeach', lamp: 'cobra', step: 40, both: false, sign: 'standard', main: [], furniture: [], tree: '' },
  // The bay side (2026-12-10).
  westave: { family: 'commercial', lamp: 'cobra', step: 32, both: true, sign: 'commercial', main: ['West Avenue', 'Purdy Avenue'], furniture: ['bin', 'bikes', 'bench'], tree: 'palmtree' },
  bayhomes: { family: 'midbeach', lamp: 'cobra', step: 40, both: false, sign: 'standard', main: [], furniture: [], tree: '' },
  // South Pointe (2026-12-13).
  southpointe: { family: 'deco', lamp: 'acorn', step: 30, both: true, sign: 'deco', main: ['South Pointe Drive'], furniture: ['bench', 'bin'], tree: 'palmtree' },
};
export const SB_KIT_IDS = Object.keys(SB_KIT);

/** The kit at a point: (city) -> (x, z) -> an SB_KIT id, or '' where no district rule dresses the place. */
export function sbKits(city) {
  const at = sbDistricts(city);
  return (x, z) => {
    if (!sbStyled(city, x, z)) return '';
    const id = at(x, z);
    if (sbNorthAt(city, x, z) && (id === 'collins' || id === 'oceanfront')) return id + 'North';
    return id;
  };
}

/** True when world/propsolid.js miamiPalmSpots plants its 13 m palm row along e. */
export function palmBoulevard(city, e) {
  if (e.causeway || e.bridge) return false;
  if (e.name && PALM_STREET.test(e.name)) return true;
  if (e.width < 18 || typeof city.placeOf !== 'function') return false;
  const a = city.nodes[e.a], b = city.nodes[e.b];
  return PALM_PLACES.has(city.placeOf((a.x + b.x) / 2, (a.z + b.z) / 2));
}

// ---- Lincoln Road shop neon ----
const LINCOLN = 'Lincoln Road';
// A shop face takes neon when it stands within this of the mall's middle
// line, is this wide and this tall at least.
export const NEON_REACH = 30, NEON_MIN_W = 4, NEON_MIN_H = 4;
const dot2 = (ax, az, bx, bz) => ax * bx + az * bz;

/**
 * The shop fronts along Lincoln Road (the lincoln district): one face per
 * footprint whose boxes face the mall, as
 * { fp, ox, oz, tx, tz, nx, nz, w, h, gap, door: {x, z}, neon, neon2 }
 * ((ox, oz) the left end seen from the mall, t along the face, n toward
 * the mall; gap m from the face to the mall's middle line). The door is
 * in the middle of the face. [] where the map has no Lincoln Road.
 */
export function shopNeon(city) {
  const segs = [];
  for (const e of city.edges || []) {
    if (e.name !== LINCOLN) continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    segs.push(a.x, a.z, b.x, b.z);
  }
  if (!segs.length) return [];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < segs.length; i += 2) { x0 = Math.min(x0, segs[i]); x1 = Math.max(x1, segs[i]); z0 = Math.min(z0, segs[i + 1]); z1 = Math.max(z1, segs[i + 1]); }
  // The nearest point of the mall's line to (x, z) into NP.
  const NP = [0, 0, 0];
  const near = (x, z) => {
    let bd = Infinity;
    for (let i = 0; i < segs.length; i += 4) {
      const sx = segs[i + 2] - segs[i], sz = segs[i + 3] - segs[i + 1], l2 = sx * sx + sz * sz || 1;
      const t = Math.max(0, Math.min(1, ((x - segs[i]) * sx + (z - segs[i + 1]) * sz) / l2));
      const px = segs[i] + sx * t, pz = segs[i + 1] + sz * t, d = Math.hypot(px - x, pz - z);
      if (d < bd) { bd = d; NP[0] = px; NP[1] = pz; NP[2] = d; }
    }
    return NP;
  };
  const groups = new Map();
  for (const b of city.buildings || []) {
    if (b.landmark || b.fp < 0 || b.sb !== 'lincoln') continue;
    if (b.x1 < x0 - NEON_REACH || b.x0 > x1 + NEON_REACH || b.z1 < z0 - NEON_REACH || b.z0 > z1 + NEON_REACH) continue;
    const g = groups.get(b.fp);
    if (g) g.push(b); else groups.set(b.fp, [b]);
  }
  const out = [];
  const pal = SB_DISTRICTS.lincoln.neon;
  const keys = [...groups.keys()].sort((p, q) => p - q);
  for (const fp of keys) {
    const boxes = groups.get(fp);
    let cx = 0, cz = 0;
    for (const b of boxes) { cx += (b.x0 + b.x1) / 2; cz += (b.z0 + b.z1) / 2; }
    cx /= boxes.length; cz /= boxes.length;
    const p = near(cx, cz);
    if (p[2] > NEON_REACH + 25) continue;
    // n: the box axis that points most toward the mall.
    const dx = p[0] - cx, dz = p[1] - cz;
    let nx = 0, nz = 0;
    if (Math.abs(dx) > Math.abs(dz)) nx = Math.sign(dx); else nz = Math.sign(dz) || 1;
    const tx = nz, tz = -nx;
    const reach = (b) => Math.max(dot2(b.x0, b.z0, nx, nz), dot2(b.x1, b.z1, nx, nz), dot2(b.x0, b.z1, nx, nz), dot2(b.x1, b.z0, nx, nz));
    let maxN = -Infinity;
    for (const b of boxes) maxN = Math.max(maxN, reach(b));
    let t0 = Infinity, t1 = -Infinity, h = 0;
    for (const b of boxes) {
      if (reach(b) < maxN - 1) continue;
      h = Math.max(h, b.h);
      for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]) {
        const t = dot2(x, z, tx, tz);
        t0 = Math.min(t0, t); t1 = Math.max(t1, t);
      }
    }
    const w = t1 - t0, plane = maxN + 0.12;
    const mid = (t0 + t1) / 2;
    const fx = mid * tx + plane * nx, fz = mid * tz + plane * nz;
    const q = near(fx, fz);
    const gap = q[2];
    if (w < NEON_MIN_W || h < NEON_MIN_H || gap > NEON_REACH || dot2(q[0] - fx, q[1] - fz, nx, nz) < gap * 0.7) continue;
    // Hidden behind another building: no face on the mall.
    let hidden = false;
    for (let o = 1.5; o < gap - 4 && !hidden; o += 1.5) if (city.inBuilding && city.inBuilding(fx + nx * o, fz + nz * o)) hidden = true;
    if (hidden) continue;
    const k = Math.floor(propHash(fx, fz) * pal.length) % pal.length;
    out.push({
      fp, ox: t0 * tx + plane * nx, oz: t0 * tz + plane * nz, tx, tz, nx, nz, w, h, gap,
      door: { x: fx + nx * 0.6, z: fz + nz * 0.6 }, neon: pal[k], neon2: pal[(k + 2) % pal.length],
    });
  }
  return out;
}

/** The quads of the neon on one Lincoln Road shop face, through quad(ax, ay, az, ..., dx, dy, dz, color). Returns the count. */
export function emitShopNeon(face, quad) {
  const { ox, oz, tx, tz, nx, nz, w } = face;
  const o = 0.1;
  let n = 0;
  const stroke = (a0, y0, a1, y1, th, color) => {
    let dx = a1 - a0, dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const ex = dx * th * 0.5, ey = dy * th * 0.5, wx = -dy * th * 0.5, wy = dx * th * 0.5;
    const P = (a, y) => [ox + tx * a + nx * o, y, oz + tz * a + nz * o];
    const A = P(a0 - ex - wx, y0 - ey - wy), B = P(a1 + ex - wx, y1 + ey - wy), C = P(a1 + ex + wx, y1 + ey + wy), D = P(a0 - ex + wx, y0 - ey + wy);
    quad(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], D[0], D[1], D[2], color);
    n++;
  };
  const gf = Math.min(4.2, Math.max(3.4, face.h * 0.34));
  // A tube along the top of the shop window, and one under the parapet.
  stroke(0.4, gf, w - 0.4, gf, 0.09, face.neon);
  stroke(0.4, Math.min(face.h - 0.5, gf + 3.6), w - 0.4, Math.min(face.h - 0.5, gf + 3.6), 0.07, face.neon2);
  // The door frame in the middle of the face.
  const m = w / 2;
  stroke(m - DOOR_CLEAR, 0.25, m - DOOR_CLEAR, 2.9, 0.08, face.neon2);
  stroke(m + DOOR_CLEAR, 0.25, m + DOOR_CLEAR, 2.9, 0.08, face.neon2);
  stroke(m - DOOR_CLEAR, 2.9, m + DOOR_CLEAR, 2.9, 0.08, face.neon2);
  // A stepped deco flourish at each end of the window tube.
  if (w >= 8) {
    for (const s of [0, 1]) {
      const a = s ? w - 0.4 : 0.4, d = s ? -1 : 1;
      stroke(a, gf - 1.4, a, gf, 0.07, face.neon);
      stroke(a + d * 0.35, gf - 1.0, a + d * 0.35, gf, 0.07, face.neon);
    }
  }
  return n;
}

// ---- Doors: the line from each door to the curb stays clear ----
// Each door: x, z, nx, nz (toward the street), reach (m out to past the curb).
function doorList(city, shops) {
  const doors = [];
  let fronts;
  const had = Object.prototype.hasOwnProperty.call(city, 'frontBoxes'), prev = city.frontBoxes;
  try {
    fronts = planFronts(city);
  } finally {
    // (planFronts notes the fronted boxes on the city; the game plans the
    // fronts again at load, so the build leaves the city as it found it.)
    if (had) city.frontBoxes = prev; else delete city.frontBoxes;
  }
  for (const f of fronts) doors.push(f.door.x, f.door.z, f.nx, f.nz, f.gap + 2);
  for (const f of shops) doors.push(f.door.x, f.door.z, f.nx, f.nz, f.gap + 1);
  return doors;
}
// The along-the-face distance from (x, z) to the nearest door whose path
// to the curb passes beside it (Infinity when none), its sign into DS[1].
const DS = [0, 0];
function doorAlong(doors, x, z) {
  let best = Infinity, sgn = 1;
  for (let i = 0; i < doors.length; i += 5) {
    const rx = x - doors[i], rz = z - doors[i + 1], nx = doors[i + 2], nz = doors[i + 3];
    const o = rx * nx + rz * nz;
    if (o < -1 || o > doors[i + 4]) continue;
    const a = -rx * nz + rz * nx; // along the face (t = (-nz, nx) seen from the door)
    if (Math.abs(a) < best) { best = Math.abs(a); sgn = a >= 0 ? 1 : -1; }
  }
  DS[0] = best; DS[1] = sgn;
  return best;
}

/**
 * The street kit of a city (see the top of this file), where the district
 * rules dress the place: generic lamps and the random street trees of kit
 * streets are replaced, kit lamps, furniture and trees are added with a
 * placement spec (spec(item, edge, side, d, want, slide), as world/miami.js
 * keeps them for world/streetscape.js), street name signs get their style.
 * Sets city.shopNeon (Lincoln Road shop fronts). Returns counts.
 * specOf(item): the spec of an item already placed ([edge, ...]) or undefined.
 */
export function applyStreetKit(city, props, furniture, spec, specOf, trimAt) {
  const kitAt = sbKits(city);
  const shops = shopNeon(city);
  city.shopNeon = shops;
  const stats = { lamps: 0, furniture: 0, trees: 0, removedLamps: 0, removedTrees: 0, signs: 0, shops: shops.length, doorShift: 0 };
  if (!city.roadGeo) return stats;
  const doors = doorList(city, shops);
  const { nodes, edges } = city;
  const inner = city.roadGeo.inner;
  // Kit per edge (by its middle), and the edges whose own trees the kit replaces.
  const kitOfEdge = new Array(edges.length).fill('');
  const treeEdge = new Uint8Array(edges.length);
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k];
    if (e.bridge || e.causeway) continue;
    const a = nodes[e.a], b = nodes[e.b];
    kitOfEdge[k] = kitAt((a.x + b.x) / 2, (a.z + b.z) / 2);
    if (!kitOfEdge[k]) continue;
    const K = SB_KIT[kitOfEdge[k]];
    if (palmBoulevard(city, e) || (K.tree && K.main.includes(e.name))) treeEdge[k] = 1;
  }
  // The generic lamps of kit edges, and the random trees of edges the kit plants, go.
  let n = 0;
  for (let i = 0; i < props.length; i++) {
    const p = props[i], sp = specOf(p);
    if (p.type === 'lamp' && sp && kitOfEdge[sp[0]]) { stats.removedLamps++; continue; }
    props[n++] = p;
  }
  props.length = n;
  n = 0;
  for (let i = 0; i < furniture.length; i++) {
    const f = furniture[i], sp = specOf(f);
    if ((f.type === 'streettree' || f.type === 'palmtree') && sp && treeEdge[sp[0]]) { stats.removedTrees++; continue; }
    furniture[n++] = f;
  }
  furniture.length = n;
  // Street name signs: the kit's sign style where it stands.
  for (const f of furniture) {
    if (f.type !== 'streetsign') continue;
    const id = kitAt(f.x, f.z);
    if (!id) continue;
    f.style = SB_KIT[id].sign;
    f.kit = id;
    stats.signs++;
  }
  // One item: at d along e on side, with the door rule. Returns the item or null.
  const place = (item, e, side, d, want, lo, hi) => {
    const a = nodes[e.a], rx = -e.uz, rz = e.ux;
    const half = e.width / 2, off = (e.off || 0) + side * (half + want);
    let x = a.x + e.ux * d + rx * off, z = a.z + e.uz * d + rz * off;
    let slide = 0;
    const r = item.type === 'planter' ? 0.65 : item.type === 'bench' ? 0.9 : item.type === 'bikes' ? 1.3 : 0.4;
    const clear = DOOR_CLEAR + r + 0.3;
    // The settle (world/streetscape.js) slides an item up to 4.5 m along
    // its edge: near a door it may slide away from the door only.
    if (doorAlong(doors, x, z) < clear + 4.6) {
      if (DS[0] < clear) {
        // In a door's path: step out of it along the edge, the shorter way.
        let moved = false;
        for (let step = 0.5; step <= 2 * clear + 0.5 && !moved; step += 0.5) {
          for (let dir = 1; dir >= -1 && !moved; dir -= 2) {
            const d2 = d + dir * step;
            if (d2 < lo || d2 > hi) continue;
            const x2 = a.x + e.ux * d2 + rx * off, z2 = a.z + e.uz * d2 + rz * off;
            if (doorAlong(doors, x2, z2) >= clear) { d = d2; x = x2; z = z2; moved = true; }
          }
        }
        if (!moved) return null;
        stats.doorShift++;
      }
      // Slide away from the door only (the way its path gets further off).
      const ahead = doorAlong(doors, x + e.ux * 0.5, z + e.uz * 0.5);
      const back = doorAlong(doors, x - e.ux * 0.5, z - e.uz * 0.5);
      slide = ahead >= back ? 1 : -1;
    }
    item.x = x; item.z = z;
    spec(item, e.id, side, d, want, slide);
    return item;
  };
  const roadRot = (e, side) => Math.atan2(-side * e.ux, side * e.uz);
  for (let k = 0; k < edges.length; k++) {
    const id = kitOfEdge[k];
    if (!id || inner[k]) continue;
    const e = edges[k], K = SB_KIT[id], L = LAMP_STYLES[K.lamp];
    const a = nodes[e.a], b = nodes[e.b];
    const lo = trimAt(e, e.a) + END_PAD, hi = e.length - trimAt(e, e.b) - END_PAD;
    if (hi < lo) continue;
    const main = K.main.includes(e.name);
    const boulevard = palmBoulevard(city, e);
    const walkR = walkOf(e), walkL = walkLeftOf(e);
    const furnOk = (type, side) => {
      if (e.ped) return true;
      const w = side > 0 ? walkR : walkL;
      return w >= KIT_FURNITURE[type] && !(side < 0 && medianBand(e) > 0);
    };
    // Lamp places per side: [d, ...] and the gap to the next one.
    for (let side = -1; side <= 1; side += 2) {
      const slots = [];
      let gap;
      if (boulevard) {
        // The palm places (miamiPalmSpots: from hx + 8 every 13 m to 8 m
        // short of the far node); a lamp on every second one, the sides
        // staggered by one place.
        gap = PALM_LAMP_STEP;
        const d0 = (a.hx || 0) + 8, d1 = e.length - (b.hx || 0) - 8;
        for (let q = 0, d = d0; d <= d1; q++, d += PALM_SLOT) {
          if ((q & 1) !== (side > 0 ? 1 : 0)) continue;
          if (d >= lo - 3 && d <= hi + 3) slots.push(d);
        }
      } else {
        // As many lamps as fit the block at about `step`, evenly spaced (a
        // block under half a step has none).
        const len = hi - lo;
        const nl = Math.max(len >= K.step * 0.5 ? 1 : 0, Math.round(len / K.step));
        if (!nl) continue;
        gap = len / nl;
        for (let i = 0; i < nl; i++) {
          if (K.both) slots.push(lo + gap * (i + (side > 0 ? 0.25 : 0.75)));
          else if ((i & 1) === (side > 0 ? 0 : 1)) slots.push(lo + gap * (i + 0.5));
        }
        if (!K.both) gap *= 2;
      }
      for (let i = 0; i < slots.length; i++) {
        const d = slots[i];
        const lamp = place({ type: 'lamp', x: 0, z: 0, r: 0.18, h: L.h, rot: roadRot(e, side), style: K.lamp, arm: L.arm, kit: id, e: k }, e, side, d, 0.8, lo - 3, hi + 3);
        if (lamp) { props.push(lamp); stats.lamps++; }
        if (!main) continue;
        // Furniture a quarter of the way to the next lamp place (on a
        // boulevard: half way to the next palm), a kit tree half way.
        const fd = boulevard ? d + PALM_SLOT / 2 : d + gap / 4;
        if (K.furniture.length && fd <= hi) {
          const type = K.furniture[(i + (side > 0 ? 0 : 1)) % K.furniture.length];
          if (furnOk(type, side)) {
            const want = e.ped ? (type === 'planter' ? 2.2 : 1.6) : 0.5;
            const f = place({ type, x: 0, z: 0, rot: roadRot(e, side), q: 0, v: propHash(d * 7 + k, side), kit: id, e: k }, e, side, fd, want, lo, hi);
            if (f) { furniture.push(f); stats.furniture++; stats[type] = (stats[type] || 0) + 1; }
          }
        }
        const fd2 = boulevard ? d + PALM_SLOT * 1.5 : d + gap * 0.68;
        if (K.extra && fd2 <= hi) {
          const type = K.extra[(i + (side > 0 ? 0 : 1)) % K.extra.length];
          if (furnOk(type, side)) {
            const want = e.ped ? (type === 'planter' ? 2.2 : 1.6) : 0.5;
            const f = place({ type, x: 0, z: 0, rot: roadRot(e, side), q: 0, v: propHash(d * 11 + k, side + 5), kit: id, e: k }, e, side, fd2, want, lo, hi);
            if (f) { furniture.push(f); stats.furniture++; stats[type] = (stats[type] || 0) + 1; }
          }
        }
        if (K.tree && !boulevard && !city.cover) {
          // Half way to the next lamp place; before the first lamp half
          // way back as well.
          for (let q = i ? 1 : 0; q <= 1; q++) {
            const td = d + (q ? gap / 2 : -gap / 2);
            if (td < lo || td > hi) continue;
            const t = place({ type: K.tree, x: 0, z: 0, rot: (td * 0.61) % 6.283, q: 0, v: propHash(td + k, side * 3), kit: id, e: k }, e, side, td, e.ped ? 1.2 : 1.15, lo, hi);
            // Only inside the kit's own district (a main street can run
            // across a district line, where the other district's trees go).
            if (!t || kitAt(t.x, t.z) !== id) continue;
            furniture.push(t);
            stats.trees++;
          }
        }
      }
    }
  }
  return stats;
}
