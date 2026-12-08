// Seen probe for the owner's 0.19.0 flight recorder report: camera jumps of
// 1.9 to 2.5 ft while the car moved at 2 to 3 mph at map x 4857, z 339, the
// hotel plaza west of Ocean Drive, 2.6 m from a 22 m building wall. The
// chase camera set its distance to the free length of its view line at
// once, so a wall corner, a palm or a lamp post that came into the line
// moved it by meters in a frame. Before the fix this script measured steps
// of up to 1.01 m (3.3 ft) at 2.5 mph here (--quick: the first 3 runs).
// The player's car is driven slowly around the plaza (along the wall both
// ways and past the corner north of it, weaving; in circles south of it; a faster weave),
// every step drawn, and each frame is checked for:
//   the step of the camera's distance to the car (the flight recorder's
//   'camera' jump), the step of the camera's place against the car
//   (distance, side and height together), the camera inside a solid, and
//   the car's middle hidden from the camera by a solid.
// It also prints what is drawn at the spot (calls, triangles, programs)
// looking four ways, against the same on Ocean Drive, for the 42 ms frames
// of the same report.
export const item = 'camera';

const X = 4857, Z = 339;
// Thresholds.
const MAX_CAM_M = 0.3; // m (1 ft) the camera's distance to the car may change between two frames at 60 a second
const MAX_VEC_M = 0.3; // m the camera's place against the car may change between two frames under 12 mph
const MAX_INSIDE = 0; // frames with the camera inside a solid
const MAX_HIDDEN_S = 0.5; // s in a row a solid stands between the camera and the car's middle

function probe([runs, X, Z]) {
  const g = window.__rw, col = g.collision;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const realRender = g.renderer.render;
  g.renderer.render = () => {}; // everything of a frame but the GPU work
  const res = [];
  const cam = g.camera.position;
  for (const r of runs) {
    const v = g.player.vehicle;
    if (g.traffic && g.traffic.clearNear) g.traffic.clearNear(X, Z, 120);
    v.x = v.px = X + r.dx; v.z = v.pz = Z + r.dz;
    v.heading = v.pheading = r.hd; v.yawRate = 0; v.vx = v.vz = 0; v.speed = 0;
    v.health = v.spec.health; v.wrecked = false;
    g.player.x = v.x; g.player.z = v.z;
    g.snapCam();
    g.__tick(20, 1);
    g.flight.rec.reset();
    const want = r.mph * 0.44704;
    let gap0 = -1, ox0 = 0, oy0 = 0, oz0 = 0, camM = 0, vecM = 0, inside = 0, hid = 0, hidMax = 0, near = 9, pulled = 0, hits = 0, quiet = 0, metres = 0;
    const offHit = g.events.on('vehicleImpact', (o) => { if (o === g.player.vehicle) { hits++; quiet = 20; } });
    const N = Math.round(r.s * 60);
    for (let i = 0; i < N; i++) {
      const t = i / 60;
      src.steer = r.kind === 'weave' ? Math.sin(t * r.w) * r.amp : r.amp;
      const sp = Math.hypot(v.vx, v.vz);
      src.throttle = sp < want ? 0.45 : 0;
      src.brake = sp > want * 1.4 ? 0.3 : 0;
      const bx = v.x, bz = v.z;
      g.__tick(1, 1);
      g.flight.frame(1 / 60);
      metres += Math.hypot(v.x - bx, v.z - bz);
      const m = v.mesh ? v.mesh.position : v;
      const ox = cam.x - m.x, oy = cam.y - (m.y || 0), oz = cam.z - m.z;
      const gap = Math.hypot(ox, oz);
      if (quiet > 0) quiet--;
      else if (gap0 >= 0 && i > 2) {
        if (Math.abs(gap - gap0) > camM) camM = Math.abs(gap - gap0);
        const d = Math.hypot(ox - ox0, oy - oy0, oz - oz0);
        if (d > vecM) vecM = d;
      }
      gap0 = gap; ox0 = ox; oy0 = oy; oz0 = oz;
      if (gap < near) near = gap;
      if (gap < 5.5) pulled++;
      if (col.heightAt(cam.x, cam.z, 0.45) > cam.y) inside++;
      // The car's middle (1 m up) from the camera: any solid over the line.
      let blocked = false;
      for (let k = 1; k < 12 && !blocked; k++) {
        const f = k / 12;
        if (col.heightAt(m.x + ox * f, m.z + oz * f, 0.45) > (m.y || 0) + 1 + (cam.y - (m.y || 0) - 1) * f) blocked = true;
      }
      if (blocked) { hid++; if (hid > hidMax) hidMax = hid; } else hid = 0;
    }
    if (offHit) offHit();
    src.steer = src.throttle = src.brake = 0;
    const sum = g.flight.summary(r.s + 1);
    res.push({
      name: r.name, camM: +camM.toFixed(2), vecM: +vecM.toFixed(2), inside, hiddenS: +(hidMax / 60).toFixed(2), nearM: +near.toFixed(2), pulledS: +(pulled / 60).toFixed(1), hits, metres: Math.round(metres),
      recJumps: sum.jumps.filter((j) => j.kind === 'camera').length, endX: Math.round(v.x), endZ: Math.round(v.z),
    });
  }
  g.renderer.render = realRender;
  return res;
}

// What is drawn standing at x, z looking along hd.
async function drawn(h, x, z, hd) {
  await h.at(x, z, hd);
  await h.steps(40, 4);
  return h.budget();
}

export async function run(h) {
  const S = Math.PI / 2; // south (+z)
  const all = [
    // North past the south corner of the building north of the plaza (its east face at x 4860.5, its south end at z 327).
    { name: 'north past the corner, weaving', dx: 5.5, dz: -1, hd: -S, mph: 2.5, kind: 'weave', w: 0.9, amp: 0.6, s: 22 },
    // Along the hotel wall's east face (x 4854.5), 2.6 m off it, past both its ends.
    { name: 'south along the wall, weaving', dx: 0.5, dz: -10, hd: S, mph: 2.5, kind: 'weave', w: 0.8, amp: 0.5, s: 28 },
    { name: 'north along the wall, weaving', dx: 0.5, dz: 17, hd: -S, mph: 2.5, kind: 'weave', w: 0.8, amp: 0.5, s: 28 },
    // In a circle south of the hotel, past its south east corner (x 4854.5, z 350).
    { name: 'circle left south of the wall', dx: 1.5, dz: 14, hd: S, mph: 3, kind: 'lock', amp: -1, s: 40 },
    { name: 'circle right south of the wall', dx: 3, dz: 24, hd: -S, mph: 3, kind: 'lock', amp: 1, s: 40 },
    { name: 'faster weave north', dx: 4.5, dz: 22, hd: -S, mph: 11, kind: 'weave', w: 1.6, amp: 0.5, s: 9 },
  ];
  const runs = h.quick ? all.slice(0, 3) : all;
  await h.at(X + 3, Z, S);
  await h.steps(240, 20); // the lot and the curb cars fill in
  await h.shot('plaza');
  const res = await h.page.evaluate(probe, [runs, X, Z]);
  const notes = [];
  const need = (ok, text) => { if (!ok) notes.push(text); };
  let camM = 0, vecM = 0, inside = 0, hidden = 0, rec = 0, pulled = 0;
  for (const r of res) {
    console.log(`  ${r.name}: camera step ${r.camM} m, place ${r.vecM} m, inside ${r.inside}, hidden ${r.hiddenS} s, nearest ${r.nearM} m, pulled in ${r.pulledS} s, ${r.hits} hits, ${r.metres} m driven, recorder ${r.recJumps}, ends ${r.endX} ${r.endZ}`);
    camM = Math.max(camM, r.camM); vecM = Math.max(vecM, r.vecM); inside += r.inside; hidden = Math.max(hidden, r.hiddenS); rec += r.recJumps; pulled += r.pulledS;
    need(r.camM <= MAX_CAM_M, `${r.name}: camera step ${r.camM} m`);
    need(r.vecM <= MAX_VEC_M, `${r.name}: camera place step ${r.vecM} m`);
    need(r.inside <= MAX_INSIDE, `${r.name}: camera inside a solid for ${r.inside} frames`);
    need(r.hiddenS <= MAX_HIDDEN_S, `${r.name}: car hidden for ${r.hiddenS} s`);
    need(r.recJumps === 0, `${r.name}: ${r.recJumps} camera jumps in the flight recorder`);
  }
  // The pull-in still works: the camera came in somewhere (else nothing was tested).
  need(pulled > 1, `the camera was pulled in for only ${pulled.toFixed(1)} s over all runs`);
  const numbers = { runs: res.length, maxCamM: camM, maxPlaceM: vecM, insideFrames: inside, maxHiddenS: hidden, recorderJumps: rec, pulledS: +pulled.toFixed(1) };
  // Draw cost at the spot against the street (the report's 42 ms frames).
  if (!h.quick) {
    let calls = 0, tris = 0, programs = 0;
    for (let k = 0; k < 4; k++) {
      const b = await drawn(h, X, Z, k * S);
      console.log(`  drawn at the plaza looking ${['east', 'south', 'west', 'north'][k]}: ${b.calls} calls, ${b.triangles} triangles, ${b.programs} programs`);
      calls = Math.max(calls, b.calls); tris = Math.max(tris, b.triangles); programs = Math.max(programs, b.programs);
    }
    const st = await drawn(h, 4856.7, 420, -S);
    console.log(`  drawn on Ocean Drive looking north: ${st.calls} calls, ${st.triangles} triangles`);
    Object.assign(numbers, { plazaCalls: calls, plazaTriangles: tris, programs, streetCalls: st.calls, streetTriangles: st.triangles });
    need(programs <= 60, `${programs} shader programs`);
  }
  for (const n of notes) console.log('  FAIL ' + n);
  return { numbers, pass: notes.length === 0 && h.errors.length === 0 };
}
