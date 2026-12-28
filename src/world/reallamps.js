// The street lights that public lists place (docs/REAL_BUILDINGS.md "The
// ground"): along a street they know, their lights stand in place of the
// evenly spaced ones. Pure: no three.js, no DOM.
import { REAL_LAMPS } from './realfurniture.gen.js';
import { sbKits, SB_KIT, LAMP_STYLES } from './sbkit.js';

const REACH = 6; // m past the curb: farther off is a park's or a yard's light
const CLEAR = 40; // m along the same street: an evenly spaced lamp this close to a real one goes
const ROW = 90, ALONE = 15; // m: a real light with no other this near stands in for its next neighbor only

/**
 * Puts the listed lights on the streets of a city: `props` gets them, with a
 * placement each (spec(item, edge, side, d, want), as world/miami.js keeps
 * them), and loses the made-up lamps they stand in for. specOf(item): the
 * placement of a lamp already there. Returns { placed, removed }.
 */
export function placeRealLamps(city, props, spec, specOf, list = REAL_LAMPS) {
  const { nodes, edges } = city, near = [], real = [], out = { placed: 0, removed: 0 };
  const inner = city.roadGeo ? city.roadGeo.inner : [];
  for (let i = 0; i < list.length; i += 2) {
    const x = list[i] / 10, z = list[i + 1] / 10;
    city.edgesNear(x, z, REACH + 14, near);
    let best = null, bd = Infinity, bo = 0, bt = 0;
    for (const id of near) {
      const e = edges[id], a = nodes[e.a];
      const t = (x - a.x) * e.ux + (z - a.z) * e.uz, o = (x - a.x) * -e.uz + (z - a.z) * e.ux - (e.off || 0);
      if (t < 0 || t > e.length) continue;
      const d = Math.abs(o) - e.width / 2;
      if (d < bd) { bd = d; best = e; bo = o; bt = t; }
    }
    // (Bridges and causeways have their own rows of lamps.)
    if (!best || bd > REACH || bd < -3 || best.bridge || best.causeway || inner[best.id]) continue;
    // (At the curb of the street as the game has it: a light mapped on the roadway steps back to the sidewalk.)
    const side = bo > 0 ? 1 : -1, want = Math.max(0.6, bd), a = nodes[best.a], o = (best.off || 0) + side * (best.width / 2 + want);
    const lx = a.x + best.ux * bt - best.uz * o, lz = a.z + best.uz * bt + best.ux * o;
    if (city.onRoad(lx, lz) || city.inBuilding(lx, lz)) continue;
    real.push({ x: lx, z: lz, e: best, side, d: bt, want });
  }
  if (!real.length) return out;
  for (const r of real) r.clear = real.some((q) => q !== r && q.e.name === r.e.name && Math.hypot(q.x - r.x, q.z - r.z) < ROW) ? CLEAR : ALONE;
  let n = 0;
  for (let i = 0; i < props.length; i++) {
    const p = props[i], sp = p.type === 'lamp' ? specOf(p) : null;
    if (sp) {
      const name = edges[sp[0]].name;
      if (name && real.some((r) => r.e.name === name && Math.hypot(r.x - p.x, r.z - p.z) < r.clear)) { out.removed++; continue; }
    }
    props[n++] = p;
  }
  props.length = n;
  // A real light looks like the others of its block (world/sbkit.js).
  const kitAt = sbKits(city);
  for (const r of real) {
    const e = r.e, a = nodes[e.a], b = nodes[e.b], id = kitAt((a.x + b.x) / 2, (a.z + b.z) / 2);
    const lamp = { type: 'lamp', x: r.x, z: r.z, r: 0.18, h: 7, rot: Math.atan2(-r.side * e.ux, r.side * e.uz), real: true };
    if (id) {
      const L = LAMP_STYLES[SB_KIT[id].lamp];
      lamp.h = L.h; lamp.style = SB_KIT[id].lamp; lamp.arm = L.arm; lamp.kit = id; lamp.e = e.id;
    }
    props.push(spec(lamp, e.id, r.side, r.d, r.want));
    out.placed++;
  }
  return out;
}
