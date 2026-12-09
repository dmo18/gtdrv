// Walk-in rooms (docs/DESIGN_SB.md 2.7, D2). Pure: no three.js, no DOM.
// A room is a small box behind a street door, described in the door's own
// frame: u runs along the building face (to the right, seen from the
// street), v runs into the building (0 at the face), y is up. The room is a
// pocket world: its own small collision world, handed to stepWalker in
// place of the street world, so no building box on the street is cut open.
//
// A layout lists what the mesh draws and what is solid, and where things
// stand. `boxes` are the plain shell (floor, walls, ceiling, trims) with a
// color name each; `props` are furnished things by kind (a palm, a plinth,
// a paint chip wall, a rack of clothes...), which render/interiormesh.js
// builds from real parts. Props on a wall name it: 'back' (v = d), 'left'
// (u = -w/2), 'right' (u = w/2) or 'front' (the door wall); `a` is the
// place along it (u on the back and front walls, v on the side walls).

export const DOOR_HALF = 0.85; // half the door opening, m
export const WALL_T = 0.3; // v of the inside of the front wall
export const WALL_R = 0.5; // radius of a wall's solid (thick: the camera never samples past it)
export const ENTER_R = 3.5; // m from a street door that offers ENTER (a shop front, not a keyhole)
export const CAR_HINT_R = 14; // m from a door in a car: the prompt says to get out
export const LEAVE_V = 0.5; // walking back to this v inside the door opening leaves
export const ARRIVE_V = 2.4; // where the player stands after coming in
export const COUNTER_R = 1.7; // m from the counter's customer spot that offers the panel

// Rooms: width (u), depth (v), height. The counter is a bar across u at
// depth `cv`; the clerk stands behind it and faces the door. Colors are
// names of render/interiormesh.js; `neon` is the shop's light color.
export const ROOMS = {
  showroom: { w: 12, d: 10.5, h: 3.6, counter: { u0: 2.6, u1: 5.2, v: 7.6 }, floor: 'tile', wall: 'white', trim: 'mint', accent: 'coral', neon: 'coral' },
  // Owner feedback 2026-12-08 ("in a store it's hard to navigate around"): the two small rooms were 8 by 7.5 m with
  // props in the aisles; the gear room is now 9 m deep and the clothing room 10 by 9 m, the aisles 1.8 m or more.
  gear: { w: 8, d: 9, h: 3.2, counter: { u0: -1.6, u1: 1.6, v: 6.3 }, floor: 'concrete', wall: 'sea', trim: 'wood', accent: 'steel', neon: 'aqua' },
  clothing: { w: 10, d: 9, h: 3.4, counter: { u0: 1.8, u1: 4.3, v: 4.7 }, floor: 'wood', wall: 'cream', trim: 'blush', accent: 'teal', neon: 'lime' },
};

// Every prop kind render/interiormesh.js knows how to build.
export const PROP_KINDS = [
  'counter', 'ceiling', 'glassfront', 'windows', 'sign', 'palm', 'plant', 'plinth', 'spot', 'sunburst', 'chips', 'sofa', 'chair', 'table',
  'weaponwall', 'shelf', 'lockers', 'target', 'crates', 'rail', 'rack', 'mirror', 'form', 'arches', 'stage', 'pouf', 'rug', 'speedlines', 'bench',
];

/**
 * The layout of a room: { id, w, d, h, boxes, props, solids, clerk,
 * customer, display, figures }. boxes: { u, v, y, su, sv, sy, color }
 * (center and size); props: { kind, ... } (see PROP_KINDS); solids:
 * { kind: 'seg', u0, v0, u1, v1, r, h } or { kind: 'circle', u, v, r, h }.
 */
export function roomLayout(id) {
  const R = ROOMS[id];
  if (!R) return null;
  const { w, d, h } = R;
  const hw = w / 2;
  const boxes = [], solids = [], props = [];
  const box = (u, v, y, su, sv, sy, color) => boxes.push({ u, v, y, su, sv, sy, color });
  const seg = (u0, v0, u1, v1, r, hh) => solids.push({ kind: 'seg', u0, v0, u1, v1, r, h: hh });
  const circle = (u, v, r, hh) => solids.push({ kind: 'circle', u, v, r, h: hh });
  const prop = (kind, o) => { props.push({ kind, ...o }); };
  // Shell: floor, ceiling, four walls (the front one with the door opening).
  box(0, d / 2, -0.05, w + 0.4, d + 0.4, 0.1, R.floor);
  box(0, d / 2, h + 0.05, w + 0.4, d + 0.4, 0.1, 'ceiling');
  box(-hw - 0.1, d / 2, h / 2, 0.2, d + 0.4, h, R.wall);
  box(hw + 0.1, d / 2, h / 2, 0.2, d + 0.4, h, R.wall);
  box(0, d + 0.1, h / 2, w, 0.2, h, R.wall);
  const side = (hw - DOOR_HALF) / 2 + DOOR_HALF;
  box(-side, WALL_T - 0.1, h / 2, hw - DOOR_HALF, 0.2, h, 'frame');
  box(side, WALL_T - 0.1, h / 2, hw - DOOR_HALF, 0.2, h, 'frame');
  box(0, WALL_T - 0.1, (h + 2.3) / 2, DOOR_HALF * 2, 0.2, h - 2.3, 'frame');
  // The open door: daylight in the opening, a mat on the floor.
  box(0, WALL_T - 0.16, 1.15, DOOR_HALF * 2, 0.06, 2.3, 'daylight');
  box(0, 1.0, 0.012, 1.5, 0.9, 0.02, R.accent);
  // A wainscot of the trim color and a skirting line round the three walls.
  const wt = 0.9;
  box(0, d - 0.03, wt / 2, w, 0.06, wt, R.trim);
  box(-hw + 0.03, d / 2, wt / 2, 0.06, d, wt, R.trim);
  box(hw - 0.03, d / 2, wt / 2, 0.06, d, wt, R.trim);
  box(0, d - 0.07, wt + 0.03, w, 0.05, 0.06, 'chrome');
  box(-hw + 0.07, d / 2, wt + 0.03, 0.05, d, 0.06, 'chrome');
  box(hw - 0.07, d / 2, wt + 0.03, 0.05, d, 0.06, 'chrome');
  // Walls as thick solids just outside the room, so the inside face is the wall.
  const r = WALL_R, H = 10;
  seg(-hw - r, -1, -hw - r, d + r, r, H);
  seg(hw + r, -1, hw + r, d + r, r, H);
  seg(-hw - r, d + r, hw + r, d + r, r, H);
  seg(-hw - r, WALL_T - r, -DOOR_HALF - r, WALL_T - r, r, H);
  seg(DOOR_HALF + r, WALL_T - r, hw + r, WALL_T - r, r, H);
  seg(-DOOR_HALF - r, -1.2, DOOR_HALF + r, -1.2, r, H); // behind the doorway: nobody walks out through the pocket
  // Square door jambs: the rounded wall ends left a pocket beside the opening where a walker stood half in the
  // wall, neither in the room nor in the doorway; these fill it, so the way out is the opening itself.
  circle(-DOOR_HALF - 0.3, WALL_T - 0.3, 0.3, H);
  circle(DOOR_HALF + 0.3, WALL_T - 0.3, 0.3, H);
  // The counter (drawn as a prop: base, top, till, a small sign) and its solid.
  const c = R.counter, cu = (c.u0 + c.u1) / 2;
  seg(c.u0 + 0.35, c.v, c.u1 - 0.35, c.v, 0.4, 1.1);
  const clerk = { u: cu, v: c.v + 1.05 };
  const customer = { u: cu, v: c.v - 1.0 };
  circle(clerk.u, clerk.v, 0.3, 1.8);
  prop('counter', { u0: c.u0, u1: c.u1, v: c.v, style: id });
  prop('ceiling', { style: id });
  prop('glassfront', {});
  const out = { id, w, d, h, boxes, props, solids, clerk, customer, counter: c, display: null, figures: [], neon: R.neon, accent: R.accent };
  if (id === 'showroom') {
    // The hero car on a low turntable in a square of black glass (the polished stage: render/interiormesh.js
    // mirrors the car in it), three spots on it, a sunburst behind it. `well`: the floor left open under the
    // glass, `depth` m deep, so the mirrored car has room under it.
    const du = -1.5, dv = 5.6;
    prop('plinth', { u: du, v: dv, r: 2.75, h: 0.14, deco: true });
    circle(du, dv, 2.9, 1.5);
    out.display = { u: du, v: dv, y: 0.14, yaw: 0.35, spin: 0.22 };
    out.well = { u0: du - 3.3, u1: du + 3.3, v0: dv - 3.2, v1: dv + 3.3, depth: 2.6 };
    for (const s of [[-3.6, 3.9], [0.6, 3.9], [-1.5, 8.2]]) prop('spot', { u: s[0], v: s[1], tu: du, tv: dv, ty: 0.9 });
    prop('sunburst', { wall: 'back', a: du, y: 0.92, r: 1.85 });
    prop('speedlines', { wall: 'left', a0: 0.8, a1: 9.9, y: 3.05 });
    prop('speedlines', { wall: 'right', a0: 0.8, a1: 9.9, y: 3.05 });
    prop('sign', { wall: 'back', a: cu, y: 2.42, lh: 0.25, text: 'CORAL MOTORS', board: true });
    // The paint wall: twelve framed chips with their names, the colors the panel sells.
    prop('chips', { wall: 'left', a0: 2.1, y: 1.05, cols: 6, rows: 2, step: 0.98, size: 0.62, title: 'PAINT' });
    // Sun through tall windows on the right wall, a lounge under them.
    prop('windows', { wall: 'right', spans: [[1.3, 3.5], [4.1, 6.3]], y0: 1.0, y1: 3.0 });
    prop('sofa', { u: 5.45, v: 2.4, along: 'v', len: 1.9, facing: -1, color: 'teal' });
    seg(5.45, 1.6, 5.45, 3.2, 0.5, 1);
    prop('table', { u: 4.4, v: 2.4, r: 0.36 });
    circle(4.4, 2.4, 0.42, 0.6);
    prop('chair', { u: 4.4, v: 4.05, facing: 'u-', color: 'coral' });
    circle(4.4, 4.05, 0.42, 0.9);
    prop('rug', { u: 4.6, v: 3.0, su: 2.4, sv: 3.4, color: 'peach' });
    for (const p of [[-5.2, 1.2, 1.15], [-5.25, 9.8, 1.05], [5.3, 9.8, 0.95]]) {
      prop('palm', { u: p[0], v: p[1], s: p[2] });
      circle(p[0], p[1], 0.45, 1.5);
    }
    prop('plant', { u: c.u0 + 0.22, v: c.v - 0.1, y: 1.06, s: 0.45 });
  } else if (id === 'gear') {
    // A lit wall of weapons behind a glass case, shelves of kit, lockers, a range target; the middle kept clear.
    prop('weaponwall', { wall: 'back', a0: -2.8, a1: 2.8, y0: 1.0, y1: 2.3 });
    prop('sign', { wall: 'back', a: 0, y: 2.62, lh: 0.16, text: 'TIDEWATER GEAR', board: true, boardColor: 'navy' });
    prop('shelf', { wall: 'left', a0: 1.8, a1: 4.0, items: 'kit', levels: 4 });
    prop('shelf', { wall: 'left', a0: 4.6, a1: 6.8, items: 'boxes', levels: 4 });
    seg(-3.65, 1.7, -3.65, 6.9, 0.4, 2.2);
    prop('lockers', { wall: 'right', a0: 2.9, n: 3 });
    seg(3.6, 2.9, 3.6, 5.1, 0.45, 2.2);
    prop('target', { wall: 'right', a: 6.6, y: 1.6, r: 0.42 });
    // A form in a field vest at the back, beside the palm (by the door it stood in the camera's way).
    prop('form', { u: 2.2, v: 8.2, color: 'olive' });
    circle(2.2, 8.2, 0.35, 1.6);
    prop('crates', { u: -3.2, v: 8.1 });
    circle(-3.2, 8.1, 0.7, 1.4);
    prop('palm', { u: 3.35, v: 8.3, s: 0.85 });
    circle(3.35, 8.3, 0.45, 1.5);
    prop('speedlines', { wall: 'left', a0: 0.7, a1: 8.7, y: 2.75 });
    prop('speedlines', { wall: 'right', a0: 0.7, a1: 8.7, y: 2.75 });
    prop('rug', { u: 0, v: 3.8, su: 2.2, sv: 3.0, color: 'navy' });
  } else {
    // A boutique: Deco arches behind three dressed figures, a rail and a round rack, a tall mirror.
    prop('arches', { wall: 'back', a: [-2.0, 0, 2.0], y1: 2.25, wa: 1.3 });
    prop('stage', { u: 0, v: d - 0.9, su: 6.0, sv: 1.2 });
    seg(-2.7, d - 0.9, 2.7, d - 0.9, 0.6, 1.9);
    prop('sign', { wall: 'back', a: 0, y: 2.84, lh: 0.14, text: 'SEAGRAPE THREADS', board: true, boardColor: 'teal' });
    prop('rail', { wall: 'left', a0: 2.0, a1: 6.6, y: 1.6 });
    seg(-4.6, 2.0, -4.6, 6.7, 0.4, 1.9);
    prop('rack', { u: -1.6, v: 4.6, r: 0.55 });
    circle(-1.6, 4.6, 0.72, 1.6);
    prop('mirror', { wall: 'right', a: 1.9, y0: 0.15, y1: 2.35, wa: 0.95 });
    prop('form', { u: 4.0, v: 7.9, color: 'blush' });
    prop('form', { u: -4.0, v: 7.9, color: 'mint' });
    circle(4.0, 7.9, 0.35, 1.6);
    circle(-4.0, 7.9, 0.35, 1.6);
    prop('pouf', { u: 0.9, v: 6.6, r: 0.38, color: 'peach' });
    circle(0.9, 6.6, 0.42, 0.5);
    prop('palm', { u: 4.4, v: 0.95, s: 0.75 });
    circle(4.4, 0.95, 0.4, 1.5);
    prop('plant', { u: -4.45, v: 0.85, y: 0, s: 0.8 });
    circle(-4.45, 0.85, 0.35, 1);
    prop('rug', { u: -0.3, v: 4.2, su: 3.6, sv: 3.0, color: 'sage' });
    out.figures = [{ u: -2.0, v: d - 0.9, y: 0.2, outfit: 'beach' }, { u: 0, v: d - 0.9, y: 0.2, outfit: 'night' }, { u: 2.0, v: d - 0.9, y: 0.2, outfit: 'linen' }];
  }
  return out;
}

// ---- the door's frame ------------------------------------------------------------
// frame: { ox, oz, tx, tz, nx, nz }: the door's center on the building face,
// t to the right seen from the street, n from the building toward the street.
export function toWorld(frame, u, v, out = { x: 0, z: 0 }) {
  out.x = frame.ox + frame.tx * u - frame.nx * v;
  out.z = frame.oz + frame.tz * u - frame.nz * v;
  return out;
}
export function toLocal(frame, x, z, out = { u: 0, v: 0 }) {
  const dx = x - frame.ox, dz = z - frame.oz;
  out.u = dx * frame.tx + dz * frame.tz;
  out.v = -(dx * frame.nx + dz * frame.nz);
  return out;
}
/** Heading (0 = +x, growing toward +z) of a walker facing into the room, or out of it. */
export const headingIn = (frame) => Math.atan2(-frame.nz, -frame.nx);
export const headingOut = (frame) => Math.atan2(frame.nz, frame.nx);

/** Fill a collision world (world/collision.js createCollisionWorld()) with a layout's solids. */
export function fillPocket(collision, layout, frame) {
  const a = { x: 0, z: 0 }, b = { x: 0, z: 0 };
  for (const s of layout.solids) {
    if (s.kind === 'seg') {
      toWorld(frame, s.u0, s.v0, a);
      toWorld(frame, s.u1, s.v1, b);
      collision.addSegment(a.x, a.z, b.x, b.z, s.r, s.h, 'room');
    } else {
      toWorld(frame, s.u, s.v, a);
      collision.addCircle(a.x, a.z, s.r, s.h, 'room');
    }
  }
  return collision;
}

/** Is a point (local) inside the room's walkable box, `m` m clear of the walls? */
export function inRoom(layout, u, v, m = 0) {
  return Math.abs(u) <= layout.w / 2 - m && v >= WALL_T + m && v <= layout.d - m;
}
/** Standing in the door opening on the way out. */
export function leaving(layout, u, v) {
  return v < LEAVE_V && Math.abs(u) < DOOR_HALF + 0.2;
}
/** Keep a point (the camera) inside the room: clamps u, v and y in place. */
export function clampInside(layout, p, m = 0.25) {
  const hw = layout.w / 2 - m;
  p.u = Math.max(-hw, Math.min(hw, p.u));
  p.v = Math.max(WALL_T + m, Math.min(layout.d - m, p.v));
  p.y = Math.max(0.3, Math.min(layout.h - m, p.y));
  return p;
}
