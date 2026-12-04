// Beach strip (docs/DESIGN_SB.md "Beach strip"): the proof in the running game.
// Run: npm run seen -- beach            (South Beach is the default map)
//      npm run seen -- beach --before   (the same views and runs named "before": the baseline)
//   - pictures: Ocean Drive at 7th Street over the park, the lawn and palm
//     rows at 10th Street, the promenade, the sand with a lifeguard tower,
//     and one from the air;
//   - numbers: blocking props in the strip (solid or breakable shapes, from
//     the same world code the game runs), trees among them, and a scripted
//     walk (two crossings from the sidewalk to the water) and drive (across
//     the lawn and 700 m up the sand) with the stops counted by what stood
//     in the way.
// --quick: two pictures, one walk, the short drive.
import { join } from 'node:path';

export const item = 'beach';
const pic = (name) => join(process.cwd(), `docs/preview/seen-beach-${name}.png`);
// The east edge of Ocean Drive's sidewalk between 5th and 14th Street (m, world).
const refX = (z) => 4882 + (300 - z) * 0.1967;
const SOFT = ['shrub', 'bed', 'hedge', 'fence', 'gate', 'umbrella', 'lounger', 'towel', 'bench', 'bin', 'planter'];
const MAX_BLOCKING = 900, MAX_TREES = 700;

export async function run(h) {
  const page = h.page;
  const before = !!h.flags.before;
  const tag = before ? 'before-' : '';
  const numbers = {}, fails = [];
  const check = (ok, what) => { if (!ok && !before) fails.push(what); };

  const view = async (name, c) => {
    await page.evaluate(([c]) => {
      const g = window.__rw;
      g.draw(1, 1 / 60);
      g.camera.position.set(c[0], c[1], c[2]);
      g.camera.lookAt(c[3], c[4], c[5]);
      g.camera.updateMatrixWorld(true);
      if (g.renderFrame) g.renderFrame(1 / 60);
      else g.renderer.render(g.scene, g.camera);
    }, [c]);
    const path = pic(tag + name);
    await page.screenshot({ path });
    h.pics.push(path);
  };
  await page.evaluate(() => window.__rw.daynight.setHour(13));

  // ---- pictures ----
  const shots = [
    // name, car spot (x, z), camera and target
    ['ocean-7th', [4850, 345], [4856, 13, 352, 5000, 0, 300]],
    ['lawn-10th', [refX(-20) - 10, -20], [refX(-40) + 22, 1.7, -40, refX(-200) + 24, 2.2, -200]],
    ['promenade', [refX(140) - 10, 140], [refX(140) + 56, 1.7, 140, refX(0) + 56, 2, 0]],
    ['sand-tower', [refX(-150) - 10, -150], [refX(-150) + 150, 2.2, -150, refX(-200) + 200, 2, -205]],
    ['air', [refX(120) - 10, 120], [refX(120) + 40, 150, 330, refX(120) + 110, 0, 60]],
  ];
  for (const [name, car, cam] of h.quick ? [shots[0], shots[3]] : shots) {
    await h.at(car[0], car[1], Math.PI / 2);
    await h.steps(40, 10);
    await view(name, cam);
  }

  // ---- numbers from the world code ----
  const { regionCity } = await import('../../test/regionfixture.js');
  const { dressLot } = await import('../../src/world/lots.js');
  const { eachStreetProp, PROP_SOLIDS } = await import('../../src/world/propsolid.js');
  const { makeBeachStrip, stripCensus } = await import('../../src/world/sbbeach.js');
  const city = regionCity('south-beach');
  const census = stripCensus(city, city.beachStrip || makeBeachStrip(city), dressLot, eachStreetProp, PROP_SOLIDS);
  numbers.blockingProps = census.blocking;
  numbers.blockingTrees = census.trees;
  numbers.softProps = census.soft;
  for (const k of ['shrub', 'bed', 'hedge', 'fence', 'umbrella']) numbers['blocking_' + k] = census.byKind[k] || 0;
  check(census.blocking <= MAX_BLOCKING, `blocking props ${census.blocking} over ${MAX_BLOCKING}`);
  check(census.trees <= MAX_TREES, `trees ${census.trees} over ${MAX_TREES}`);
  // (One piece of chain link of a mapped building site stands 0.6 m inside the strip's edge.)
  for (const k of ['shrub', 'bed', 'hedge', 'fence', 'umbrella']) check((census.byKind[k] || 0) <= (k === 'fence' ? 1 : 0), `${k} still blocks (${census.byKind[k]})`);

  // ---- the walk and the drive ----
  // Moves the walker or the car along the points; a stop is half a second
  // without 0.25 m of progress while pushing on. What stood there is read
  // from the lot features and street props within 2.5 m; the mover is then
  // set 3 m further on and goes on, so every obstacle on the line counts.
  const go = (pts, foot, mph) => page.evaluate(([pts, foot, mph]) => {
    const g = window.__rw, c = g.city;
    if (foot && g.player.mode !== 'foot') { g.input.press('enter'); g.__tick(60, 8); g.input.release('enter'); }
    const m = foot ? g.player.walker : g.player.vehicle;
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, moveX: 0, moveY: 0, handbrake: false });
    const place = (x, z, hd) => { m.x = m.px = x; m.z = m.pz = z; m.heading = m.pheading = hd; if (!foot) { m.vx = m.vz = 0; m.speed = 0; } };
    place(pts[0].x, pts[0].z, Math.atan2(pts[1].z - pts[0].z, pts[1].x - pts[0].x));
    g.snapCam();
    const feats = [], stops = {};
    let nStops = 0, meters = 0, steps = 0, lx = m.x, lz = m.z, sx = m.x, sz = m.z, since = 0;
    const target = mph * 0.44704;
    for (let i = 1; i < pts.length && steps < 60 * 240;) {
      const p = pts[i];
      if (Math.hypot(p.x - m.x, p.z - m.z) < (foot ? 1.5 : 6)) { i++; continue; }
      const want = Math.atan2(p.z - m.z, p.x - m.x);
      if (foot) { m.heading = m.pheading = want; src.moveY = 1; src.throttle = 1; } else {
        let d = want - m.heading;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        src.steer = Math.max(-1, Math.min(1, d * 2));
        const sp = Math.hypot(m.vx || 0, m.vz || 0);
        src.throttle = sp < target ? 1 : 0;
        src.brake = sp > target * 1.3 ? 1 : 0;
      }
      g.__tick(1, steps % 10 === 0 ? 1 : 0, false);
      meters += Math.hypot(m.x - lx, m.z - lz); lx = m.x; lz = m.z;
      steps++;
      if (++since >= 30) {
        if (Math.hypot(m.x - sx, m.z - sz) < 0.25 && steps > 90) {
          let kind = 'unknown', bd = 2.5 + (foot ? 0 : 2.5);
          const lot = c.lotAt ? c.lotAt(m.x, m.z) : null;
          if (lot && c.dressLot) {
            c.dressLot(lot, feats);
            for (const f of feats) {
              if (f.kind === 'path' || f.kind === 'drive' || f.kind === 'bay') continue;
              const d = Math.hypot(f.x - m.x, f.z - m.z) - Math.max(f.r || 0, (f.l || 0) / 2);
              if (d < bd) { bd = d; kind = f.kind; }
            }
          }
          for (const q of c.props || []) { const d = Math.hypot(q.x - m.x, q.z - m.z); if (d < bd) { bd = d; kind = q.type; } }
          for (const q of c.furniture || []) { const d = Math.hypot(q.x - m.x, q.z - m.z); if (d < bd) { bd = d; kind = q.type; } }
          if (kind === 'unknown' && c.inBuilding && c.inBuilding(m.x, m.z, 4)) kind = 'building';
          stops[kind] = (stops[kind] || 0) + 1;
          nStops++;
          const k = 3 / Math.max(0.01, Math.hypot(p.x - m.x, p.z - m.z));
          place(m.x + (p.x - m.x) * k, m.z + (p.z - m.z) * k, want);
        }
        sx = m.x; sz = m.z; since = 0;
      }
    }
    src.steer = src.throttle = src.brake = src.moveY = 0;
    const e = pts[pts.length - 1];
    return { stops, nStops, meters: Math.round(meters), reached: Math.hypot(e.x - m.x, e.z - m.z) < 8 };
  }, [pts, foot, mph]);
  const sum = { soft: 0, trunk: 0, other: 0 };
  const tally = (r) => {
    for (const [k, n] of Object.entries(r.stops)) {
      if (SOFT.includes(k)) sum.soft += n;
      else if (k === 'tree' || k === 'palm') sum.trunk += n;
      else sum.other += n;
    }
  };
  // The drive first (the player starts in the car): across the lawn at 8th
  // Street (z 255), then north up the sand 75 m from the water.
  const drivePts = [{ x: refX(255) + 3, z: 255 }, { x: refX(255) + 190, z: 255 }];
  if (!h.quick) drivePts.push({ x: 5124, z: 0 }, { x: 5153, z: -300 }, { x: 5176, z: -455 });
  await h.at(drivePts[0].x, drivePts[0].z, 0);
  const dr = await go(drivePts, false, 25);
  tally(dr);
  numbers.driveMeters = dr.meters;
  numbers.driveStops = dr.nStops;
  check(dr.reached, 'the drive did not reach its end');
  console.log('[beach] drive', JSON.stringify(dr));
  // The walks: from the Ocean Drive sidewalk to the wet sand, at 7th and 10th Street.
  const walks = [[335, 258], [-55, 250]];
  let wi = 0;
  for (const [z, len] of h.quick ? walks.slice(0, 1) : walks) {
    await h.at(refX(z) - 12, z + 8, 0);
    const w = await go([{ x: refX(z) + 1, z }, { x: refX(z) + len, z }], true, 0);
    tally(w);
    numbers['walk' + (++wi) + 'Meters'] = w.meters;
    numbers['walk' + wi + 'Stops'] = w.nStops;
    check(w.reached, `walk ${wi} did not reach the water`);
    console.log('[beach] walk', z, JSON.stringify(w));
  }
  numbers.stopsSoft = sum.soft;
  numbers.stopsTrunk = sum.trunk;
  numbers.stopsOther = sum.other;
  check(sum.soft === 0, `${sum.soft} stops from soft props`);
  check(sum.trunk + sum.other === 0, `${sum.trunk + sum.other} stops from trunks or other solids on the open lines`);
  const b = await h.budget();
  numbers.calls = b.calls; numbers.triangles = b.triangles; numbers.programs = b.programs;
  check(b.programs <= 60, `programs ${b.programs} over 60`);
  for (const f of fails) console.log('[beach] FAIL', f);
  return { numbers, pass: fails.length === 0 };
}
