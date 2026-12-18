// One constructor for every collision shape, so the shapes share one object
// layout (V8 keeps property reads fast and stops boxing numbers).
export function mkShape(kind, x0, z0, x1, z1, x, z, r, h, tag) {
  return { kind, x0, z0, x1, z1, x, z, r, h, tag, stamp: 0, off: false, brk: null, ptype: '' };
}
// A breakable prop's group (every shape of the prop: they break together),
// kept beside the shapes, not in them: shapes are compared and printed as
// JSON, and a hidden property on every shape cost 40 of its about 310 bytes
// (0.58 memory soak: tens of thousands of shapes are held).
const GROUPS = new WeakMap();
export const shapeGroup = (s) => GROUPS.get(s) || null;
export function setShapeGroup(s, grp) {
  if (grp) GROUPS.set(s, grp);
  else GROUPS.delete(s);
}

// A shape's middle (box center, circle center, capsule midpoint).
export function shapeX(s) {
  return s.kind === 1 ? s.x : (s.x0 + s.x1) / 2;
}
export function shapeZ(s) {
  return s.kind === 1 ? s.z : (s.z0 + s.z1) / 2;
}
