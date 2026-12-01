// Example seen script: drives 300 m of the start street (Ocean Drive on the
// Beach map), prints draw calls, triangles and step time, saves one picture.
// `--fail` (npm run seen -- _example --fail) sets an impossible threshold to
// show that a failing threshold exits 1. `--quick` drives 100 m.
export const item = '_example';

// Thresholds (Normal tier, docs/DESIGN_SB.md 2.2; step time is generous for swiftshader).
const MAX_CALLS = 230, MAX_TRIANGLES = 330000, MAX_STEP_MS = 40;

export async function run(h) {
  const meters = h.quick ? 100 : 300;
  const route = await h.routeAhead(meters);
  await h.steps(60, 10);
  await h.stepStats();
  const d = await h.drive(route, 25);
  const b = await h.budget();
  const s = await h.stepStats();
  await h.shot('street');
  const maxCalls = h.flags.fail ? 1 : MAX_CALLS;
  const numbers = { metersDriven: d.meters, calls: b.calls, triangles: b.triangles, programs: b.programs, stepMedianMs: s.median, stepWorstMs: s.worst };
  const pass = d.meters >= meters * 0.8 && b.calls <= maxCalls && b.triangles <= MAX_TRIANGLES && s.median <= MAX_STEP_MS;
  return { numbers, pass };
}
