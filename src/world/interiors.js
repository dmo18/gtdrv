// Walk-in rooms (docs/DESIGN_SB.md 2.7, D2). Pure: no three.js, no DOM.
// A room is a small box behind a street door, described in the door's own
// frame: u runs along the building face (to the right, seen from the
// street), v runs into the building (0 at the face), y is up. The room is a
// pocket world: its own small collision world, handed to stepWalker in
// place of the street world, so no building box on the street is cut open.
//
// A layout lists what the mesh draws (boxes with a color name) and what is
// solid (walls, the counter, props), and where things stand.

export const DOOR_HALF = 0.85; // half the door opening, m
export const WALL_T = 0.3; // v of the inside of the front wall
export const WALL_R = 0.5; // radius of a wall's solid (thick: the camera never samples past it)
export const ENTER_R = 3.5; // m from a street door that offers ENTER (a shop front, not a keyhole)
export const CAR_HINT_R = 14; // m from a door in a car: the prompt says to get out
export const LEAVE_V = 0.5; // walking back to this v inside the door opening leaves
export const ARRIVE_V = 2.4; // where the player stands after coming in
export const COUNTER_R = 1.7; // m from the counter's customer spot that offers the panel

// Rooms: width (u), depth (v), height. The counter is a bar across u at
// depth `cv`; the clerk stands behind it and faces the door.
export const ROOMS = {
  showroom: { w: 12, d: 10.5, h: 3.6, counter: { u0: 2.6, u1: 5.2, v: 7.6 }, floor: 'tile', wall: 'white', accent: 'coral' },
  gear: { w: 8, d: 7.5, h: 3.2, counter: { u0: -1.6, u1: 1.6, v: 5.2 }, floor: 'concrete', wall: 'olive', accent: 'steel' },
  clothing: { w: 8, d: 7.5, h: 3.2, counter: { u0: 1.4, u1: 3.6, v: 3.9 }, floor: 'wood', wall: 'cream', accent: 'teal' },
};

/**
 * The layout of a room: { id, w, d, h, boxes, solids, clerk, customer,
 * display }. boxes: { u, v, y, su, sv, sy, color } (center and size);
 * solids: { kind: 'seg', u0, v0, u1, v1, r, h } or { kind: 'circle', u, v, r, h }.
 */
export function roomLayout(id) {
  const R = ROOMS[id];
  if (!R) return null;
  const { w, d, h } = R;
  const hw = w / 2;
  const boxes = [], solids = [];
  const box = (u, v, y, su, sv, sy, color) => boxes.push({ u, v, y, su, sv, sy, color });
  const seg = (u0, v0, u1, v1, r, hh) => solids.push({ kind: 'seg', u0, v0, u1, v1, r, h: hh });
  const circle = (u, v, r, hh) => solids.push({ kind: 'circle', u, v, r, h: hh });
  // Shell: floor, ceiling, four walls (the front one with the door opening).
  box(0, d / 2, -0.05, w + 0.4, d + 0.4, 0.1, R.floor);
  box(0, d / 2, h + 0.05, w + 0.4, d + 0.4, 0.1, 'ceiling');
  box(-hw - 0.1, d / 2, h / 2, 0.2, d + 0.4, h, R.wall);
  box(hw + 0.1, d / 2, h / 2, 0.2, d + 0.4, h, R.wall);
  box(0, d + 0.1, h / 2, w, 0.2, h, R.wall);
  const side = (hw - DOOR_HALF) / 2 + DOOR_HALF;
  box(-side, WALL_T - 0.1, h / 2, hw - DOOR_HALF, 0.2, h, R.wall);
  box(side, WALL_T - 0.1, h / 2, hw - DOOR_HALF, 0.2, h, R.wall);
  box(0, WALL_T - 0.1, (h + 2.3) / 2, DOOR_HALF * 2, 0.2, h - 2.3, R.wall);
  // The open door: daylight in the opening, a mat on the floor.
  box(0, WALL_T - 0.16, 1.15, DOOR_HALF * 2, 0.06, 2.3, 'daylight');
  box(0, 1.0, 0.012, 1.5, 0.9, 0.02, R.accent);
  // A band of the accent color round the walls, and ceiling lights.
  box(0, d - 0.02, h - 0.5, w, 0.05, 0.25, R.accent);
  box(-hw + 0.02, d / 2, h - 0.5, 0.05, d, 0.25, R.accent);
  box(hw - 0.02, d / 2, h - 0.5, 0.05, d, 0.25, R.accent);
  for (let k = 0; k < 3; k++) box(0, d * (k + 0.5) / 3 + 0.2, h - 0.04, w * 0.45, 0.5, 0.06, 'lamp');
  // Walls as thick solids just outside the room, so the inside face is the wall.
  const r = WALL_R, H = 10;
  seg(-hw - r, -1, -hw - r, d + r, r, H);
  seg(hw + r, -1, hw + r, d + r, r, H);
  seg(-hw - r, d + r, hw + r, d + r, r, H);
  seg(-hw - r, WALL_T - r, -DOOR_HALF - r, WALL_T - r, r, H);
  seg(DOOR_HALF + r, WALL_T - r, hw + r, WALL_T - r, r, H);
  seg(-DOOR_HALF - r, -1.2, DOOR_HALF + r, -1.2, r, H); // behind the doorway: nobody walks out through the pocket
  // Counter: a bar with a top, a till on it.
  const c = R.counter, cu = (c.u0 + c.u1) / 2, cl = c.u1 - c.u0;
  box(cu, c.v, 0.5, cl, 0.7, 1.0, 'counter');
  box(cu, c.v, 1.03, cl + 0.12, 0.82, 0.06, R.accent);
  box(c.u1 - 0.45, c.v, 1.2, 0.4, 0.35, 0.28, 'dark');
  seg(c.u0 + 0.35, c.v, c.u1 - 0.35, c.v, 0.4, 1.1);
  const clerk = { u: cu, v: c.v + 1.05 };
  const customer = { u: cu, v: c.v - 1.0 };
  circle(clerk.u, clerk.v, 0.3, 1.8);
  const out = { id, w, d, h, boxes, solids, clerk, customer, counter: c, display: null, figures: [] };
  if (id === 'showroom') {
    // One car on a low round-cornered stand, turned a little to the door.
    const du = -1.8, dv = 5.0;
    box(du, dv, 0.06, 6.6, 3.6, 0.12, 'stand');
    box(du, dv, 0.13, 6.2, 3.2, 0.02, 'dark');
    seg(du - 1.5, dv, du + 1.5, dv, 1.25, 1.5);
    out.display = { u: du, v: dv, y: 0.14, yaw: 0.0 };
    // Posts with a rope line by the stand, a plant, a paint sample board on the wall.
    for (let k = 0; k < 12; k++) box(-hw + 0.06, 2.2 + (k % 6) * 0.62, 1.9 - Math.floor(k / 6) * 0.62, 0.04, 0.5, 0.5, 'paint' + k);
    box(4.9, 1.2, 0.35, 0.7, 0.7, 0.7, 'counter');
    box(4.9, 1.2, 1.1, 0.5, 0.5, 0.9, 'plant');
    circle(4.9, 1.2, 0.5, 1.2);
  } else if (id === 'gear') {
    // A plain wall board behind the counter with the weapons as dark bars, crates and a locker.
    box(0, d - 0.06, 1.9, 5.6, 0.08, 1.7, 'board');
    const bars = [[-2.2, 2.3, 0.2, 0.42], [-1.4, 2.3, 0.34, 0.11], [-0.4, 2.3, 0.72, 0.09], [0.9, 2.3, 0.78, 0.14], [2.1, 2.3, 0.3, 0.2], [-2.0, 1.6, 0.9, 0.1], [-0.6, 1.6, 0.5, 0.16], [0.7, 1.6, 1.0, 0.12], [2.1, 1.6, 0.42, 0.14]];
    for (const b of bars) box(b[0], d - 0.14, b[1], b[2], 0.07, b[3], 'dark');
    for (const b of bars) box(b[0], d - 0.12, b[1] - b[3] / 2 - 0.04, 0.05, 0.1, 0.04, 'steel');
    box(-3.2, 2.2, 0.4, 0.9, 0.9, 0.8, 'crate');
    box(-3.2, 3.2, 0.3, 0.9, 0.9, 0.6, 'crate');
    box(-3.15, 2.25, 1.05, 0.7, 0.7, 0.5, 'crate');
    seg(-3.2, 2.2, -3.2, 3.2, 0.55, 1.2);
    box(3.5, 3.4, 1.0, 0.6, 2.4, 2.0, 'steel');
    box(3.18, 2.8, 1.0, 0.03, 0.05, 1.6, 'dark');
    box(3.18, 4.0, 1.0, 0.03, 0.05, 1.6, 'dark');
    seg(3.5, 2.5, 3.5, 4.3, 0.4, 2);
  } else {
    // Rails of folded and hung clothes, a mirror, three dressed figures on a low step.
    const cols = ['teal', 'coral', 'cream', 'dark', 'paint2', 'paint6', 'paint9', 'white'];
    box(-3.75, 3.6, 1.55, 0.06, 4.2, 0.06, 'steel');
    for (let k = 0; k < 9; k++) box(-3.72, 1.8 + k * 0.45, 1.15, 0.34, 0.07, 0.75, cols[k % cols.length]);
    box(-3.6, 3.6, 0.2, 0.7, 4.2, 0.4, 'counter');
    for (let k = 0; k < 6; k++) box(-3.6, 1.9 + k * 0.68, 0.46, 0.5, 0.42, 0.12, cols[(k + 3) % cols.length]);
    seg(-3.6, 1.6, -3.6, 5.6, 0.4, 1.9);
    box(3.92, 2.4, 1.3, 0.04, 1.2, 2.0, 'mirror');
    box(3.94, 2.4, 1.3, 0.03, 1.32, 2.12, 'counter');
    box(0, d - 0.9, 0.1, 5.2, 1.2, 0.2, 'stand');
    seg(-2.3, d - 0.9, 2.3, d - 0.9, 0.6, 1.9);
    out.figures = [{ u: -1.7, v: d - 0.9, y: 0.2, outfit: 'beach' }, { u: 0, v: d - 0.9, y: 0.2, outfit: 'night' }, { u: 1.7, v: d - 0.9, y: 0.2, outfit: 'linen' }];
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
