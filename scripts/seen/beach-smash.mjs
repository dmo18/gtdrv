// Seen: a car on the South Beach sand hits a row of umbrellas and lounge
// chairs (0.38.2, 0.38.3): they break, fly off whole (the umbrella's canopy
// spinning) out of a puff of sand, and lie on the sand. Pictures in flight
// and after; numbers: breaks by type, the car's speed kept. Game time only.
export const item = 'beach-smash';

export async function run(h) {
  const page = h.page;
  await h.steps(30, 10);
  const r = await page.evaluate(() => {
    const g = window.__rw, col = g.collision, v = g.player.vehicle;
    // An umbrella on the sand: scan east along streets of z for a breakable umbrella shape.
    let um = null;
    for (let z = 100; z < 1400 && !um; z += 7) {
      for (let x = 4950; x < 5400 && !um; x += 0.5) {
        const hit = col.resolveCircle(x, z, 0.2);
        if (hit.hit && hit.brk && hit.brk.ptype === 'umbrella' && !col.resolveCircle(x - 20, z, 1.2).hit) um = { x, z };
      }
    }
    if (!um) return { found: false };
    v.x = v.px = um.x - 22; v.z = v.pz = um.z; v.heading = v.pheading = 0;
    v.vx = 15; v.vz = 0; v.speed = 15;
    g.snapCam();
    g.__breaks = [];
    g.events.on('propBreak', (b) => g.__breaks.push(b.type));
    return { found: true, um };
  });
  if (!r.found) return { numbers: { found: 0 }, pass: false };
  const src = await page.evaluate(() => { window.__src = window.__rw.input.addSource({ steer: 0, throttle: 0.4, brake: 0 }); return 1; });
  let shots = 0;
  for (let k = 0; k < 150; k++) {
    await page.evaluate(() => window.__rw.__tick(1, 1, false));
    const n = await page.evaluate(() => window.__rw.__breaks.length);
    if (n > 0 && shots === 0 && k > 0) { await page.evaluate(() => window.__rw.__tick(14, 1, false)); await h.shot('flight'); shots++; }
  }
  await page.evaluate(() => { window.__src.throttle = 0; window.__src.brake = 1; window.__rw.__tick(150, 10, false); });
  await h.shot('after');
  const out = await page.evaluate(() => ({ breaks: window.__rw.__breaks, speed: Math.hypot(window.__rw.player.vehicle.vx, window.__rw.player.vehicle.vz) }));
  const by = {};
  for (const t of out.breaks) by[t] = (by[t] || 0) + 1;
  const numbers = { umbrellas: by.umbrella || 0, loungers: by.lounger || 0, coolers: by.cooler || 0, src };
  return { numbers, pass: (by.umbrella || 0) >= 1 };
}
