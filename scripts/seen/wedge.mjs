// Seen probe for the owner's 0.18.0 wedge report: South Beach, Ocean Drive
// near 7th Street (map x 4857, z 390), the flight recorder showed about 40
// 'collision' events in 3.5 s and then a stopped car. Drives the player's
// car at the spot from several headings and speeds (along Ocean Drive, into
// the curb lane, across the curb at the palms) holding the gas after the
// hit, and counts, per run, the steps with a collision event, the collision
// events the flight recorder reports, what the car touched, and the longest
// it sat under 0.3 m/s touching something (stuck). The cars near the spot
// are put back before each run.
export const item = 'wedge';

const X = 4857, Z = 390;
// Thresholds (after the fix).
const MAX_EVENTS_PER_RUN = 6; // flight recorder 'collision' events in a run (one per contact episode)
const MAX_STUCK_S = 1; // s a car with the gas held sits under 0.3 m/s touching the same thing, at most

function probe([runs, holdS, X, Z]) {
  const g = window.__rw, v0 = g.player.vehicle;
  const res = [];
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  let stepEvents = 0;
  const onImp = (v) => { if (v === g.player.vehicle) stepEvents++; };
  let crashT = null;
  const onCrash = (a, b) => { if (a === g.player.vehicle || b === g.player.vehicle) { stepEvents++; if (crashT) { const o = a === g.player.vehicle ? b : a; const n = 'car:' + (o.spec.id || o.kind); crashT[n] = (crashT[n] || 0) + 1; } } };
  const off1 = g.events.on('vehicleImpact', onImp), off2 = g.events.on('vehicleCrash', onCrash);
  // The cars near the spot, put back before every run.
  const keep = [];
  for (const o of g.vehicles) if (o !== v0 && Math.hypot(o.x - X, o.z - Z) < 40) keep.push([o, o.x, o.z, o.heading]);
  const pen = (s, x, z, r) => {
    if (s.kind === 0) { const px = Math.max(s.x0, Math.min(s.x1, x)), pz = Math.max(s.z0, Math.min(s.z1, z)); return r - Math.hypot(x - px, z - pz); }
    if (s.kind === 2) { const sx = s.x1 - s.x0, sz = s.z1 - s.z0, L2 = sx * sx + sz * sz; let t = L2 ? ((x - s.x0) * sx + (z - s.z0) * sz) / L2 : 0; t = Math.max(0, Math.min(1, t)); return r + s.r - Math.hypot(x - s.x0 - sx * t, z - s.z0 - sz * t); }
    return r + s.r - Math.hypot(x - s.x, z - s.z);
  };
  // Anything within 3 cm of the body's three circles (props, curb cars,
  // the lots' shapes, other cars): the car touches something.
  const touchingAny = (v) => {
    const t = {};
    touching(v, t);
    for (const o of g.vehicles) {
      if (o === v || o.kind !== 'car') continue;
      if (Math.hypot(o.x - v.x, o.z - v.z) < v.radius + o.radius && overlapCars(v, o) > -0.03) return true;
    }
    return Object.keys(t).length > 0;
  };
  const overlapCars = (a, b) => {
    let best = -9;
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) {
      const ra = a.spec.width / 2, rb = b.spec.width / 2, ha = Math.max(0, a.spec.length / 2 - ra) * i, hb = Math.max(0, b.spec.length / 2 - rb) * k;
      const d = ra + rb - Math.hypot(a.x + Math.cos(a.heading) * ha - b.x - Math.cos(b.heading) * hb, a.z + Math.sin(a.heading) * ha - b.z - Math.sin(b.heading) * hb);
      if (d > best) best = d;
    }
    return best;
  };
  const touching = (v, tally) => {
    const sp = v.spec, r = sp.width / 2, half = Math.max(0, sp.length / 2 - r), ch = Math.cos(v.heading), sh = Math.sin(v.heading);
    for (const name of ['props', 'curbcars', 'edges', 'landmarks']) {
      const L = g.collision.layerNamed(name); if (!L) continue;
      for (let cx = Math.floor((v.x - 4) / 32); cx <= Math.floor((v.x + 4) / 32); cx++) for (let cz = Math.floor((v.z - 4) / 32); cz <= Math.floor((v.z + 4) / 32); cz++) for (const s of L.cell(cx, cz)) {
        if (s.off) continue;
        for (let k = -1; k <= 1; k++) if (pen(s, v.x + ch * half * k, v.z + sh * half * k, r) > -0.03) { const n = name + ':' + (s.ptype || s.tag); tally[n] = (tally[n] || 0) + 1; break; }
      }
    }
    const lot = g.collision.lotLayer;
    if (lot) for (let cx = Math.floor((v.x - 4) / 32); cx <= Math.floor((v.x + 4) / 32); cx++) for (let cz = Math.floor((v.z - 4) / 32); cz <= Math.floor((v.z + 4) / 32); cz++) for (const s of lot.cell(cx, cz)) {
      if (s.off) continue;
      for (let k = -1; k <= 1; k++) if (pen(s, v.x + ch * half * k, v.z + sh * half * k, r) > -0.03) { const n = 'lot:' + (s.ptype || s.tag); tally[n] = (tally[n] || 0) + 1; break; }
    }
  };
  for (const r of runs) {
    for (const [o, x, z, hd] of keep) { o.x = o.px = x; o.z = o.pz = z; o.heading = o.pheading = hd; o.vx = o.vz = o.speed = o.yawRate = 0; }
    const tally = {};
    crashT = tally;
    const v = g.player.vehicle || v0;
    // Start r.back m before the spot, along the run's heading, then aim.
    const sx = X + r.ox - Math.cos(r.hd) * r.back, sz = Z + r.oz - Math.sin(r.hd) * r.back;
    v.x = v.px = sx; v.z = v.pz = sz; v.heading = v.pheading = r.hd; v.yawRate = 0;
    v.vx = Math.cos(r.hd) * r.mph * 0.44704; v.vz = Math.sin(r.hd) * r.mph * 0.44704; v.speed = r.mph * 0.44704;
    v.health = v.spec.health || 1000; v.wrecked = false;
    g.player.x = v.x; g.player.z = v.z;
    g.snapCam();
    g.flight.rec.reset();
    stepEvents = 0;
    let stepsWithEvent = 0, stopT = 0, run = 0, stuckMax = 0;
    const un0 = v.unsticks || 0;
    const N = Math.round(holdS * 60);
    for (let i = 0; i < N; i++) {
      src.throttle = 1;
      src.steer = r.steer || 0;
      const before = stepEvents;
      g.__tick(1, 0);
      g.flight.frame(1 / 60);
      if (stepEvents > before) { stepsWithEvent++; touching(v, tally); }
      const sp = Math.hypot(v.vx, v.vz);
      if (i > 60 && sp < 0.3) stopT++;
      // Stuck: under 0.3 m/s and touching something, step after step.
      if (sp < 0.3 && touchingAny(v)) { run++; if (run > stuckMax) stuckMax = run; } else run = 0;
    }
    src.throttle = 0; src.steer = 0;
    const s = g.flight.summary(holdS + 1);
    const col = s.events.filter((e) => e.tags & 1).length;
    const sp = Math.hypot(v.vx, v.vz);
    res.push({ name: r.name, stepsWithEvent, recorderEvents: col, stoppedS: +(stopT / 60).toFixed(2), endMph: +(sp * 2.23694).toFixed(1), stuckS: +(stuckMax / 60).toFixed(2), unsticks: (v.unsticks || 0) - un0, x: +v.x.toFixed(1), z: +v.z.toFixed(1), heading: +v.heading.toFixed(2), health: Math.round(v.health), touched: tally });
  }
  off1 && off1(); off2 && off2();
  src.throttle = src.steer = 0;
  return res;
}

export async function run(h) {
  const hd = 1.76; // Ocean Drive's southbound heading here (+z, a little west)
  const runs = [];
  // Along Ocean Drive in the lane, into the curb lane, across the curb (east, palms), across the west curb.
  for (const mph of [10, 25, 45]) {
    runs.push({ name: `lane-${mph}`, ox: 0, oz: 0, hd, mph, back: 30 });
    runs.push({ name: `intoCurbLane-${mph}`, ox: -1.5, oz: 0, hd: hd + 0.35, mph, back: 12 });
    runs.push({ name: `eastCurb-${mph}`, ox: 3.5, oz: 0, hd: hd - 0.6, mph, back: 10 });
    runs.push({ name: `westCurb-${mph}`, ox: -3.5, oz: 0, hd: hd + 0.8, mph, back: 10 });
    runs.push({ name: `turnEast-${mph}`, ox: 2.5, oz: -2, hd: hd - 1.4, mph, back: 8, steer: -0.6 });
    runs.push({ name: `turnWest-${mph}`, ox: -2.5, oz: -2, hd: hd + 1.4, mph, back: 8, steer: 0.6 });
  }
  if (h.quick) runs.length = 6;
  await h.at(X, Z - 40, hd);
  await h.steps(240, 20); // let the curb cars fill in
  const near = await h.page.evaluate(([X, Z]) => {
    const g = window.__rw, out = [];
    for (const v of g.vehicles) { const d = Math.hypot(v.x - X, v.z - Z); if (d < 15 && v !== g.player.vehicle) out.push({ kind: v.kind, spec: v.spec.id || v.specId, x: +v.x.toFixed(1), z: +v.z.toFixed(1), hd: +v.heading.toFixed(2), d: +d.toFixed(1), parked: !v.traffic && !v.ai }); }
    const cc = g.collision.layerNamed('curbcars');
    const circ = [];
    if (cc) for (let i = 0; i < cc.count; i++) { const s = cc.shapes[i]; if (!s.off && Math.hypot(s.x - X, s.z - Z) < 15) circ.push([+s.x.toFixed(1), +s.z.toFixed(1)]); }
    return { vehicles: out, curbCircles: circ };
  }, [X, Z]);
  console.log('near the spot:', JSON.stringify(near));
  const res = await h.page.evaluate(probe, [runs, h.quick ? 4 : 6, X, Z]);
  for (const r of res) console.log(JSON.stringify(r));
  const maxEv = Math.max(...res.map((r) => r.recorderEvents));
  const stuckS = Math.max(...res.map((r) => r.stuckS));
  const maxSteps = Math.max(...res.map((r) => r.stepsWithEvent));
  await h.at(X, Z - 15, hd);
  await h.shot('spot');
  const numbers = { runs: res.length, maxRecorderEvents: maxEv, maxStuckS: stuckS, unsticks: res.reduce((a, r) => a + r.unsticks, 0), maxStepsWithEvent: maxSteps, parkedNear: near.vehicles.length, curbCirclesNear: near.curbCircles.length };
  return { numbers, pass: maxEv <= MAX_EVENTS_PER_RUN && stuckS <= MAX_STUCK_S };
}
