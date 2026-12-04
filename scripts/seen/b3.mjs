// B3 Ocean Drive street fronts (docs/DESIGN_SB.md B3): the proof in the running game.
// Run: npm run seen -- b3   (South Beach is the default map)
//   - pictures from the street at noon, sunset and night at three spots on
//     Ocean Drive (8th, 10th and 13th Street), plus one head-on view at
//     night for reading the signs;
//   - numbers: fronts and map names, draw calls and triangles with the
//     fronts and without them (Normal tier, and with them on Low), shader
//     programs, the plan and mesh build times.
// --quick: one spot, noon and night only.
import { join } from 'node:path';

export const item = 'b3';
const SAVE_KEY = 'rustwater.save.v1';
const pic = (name) => join(process.cwd(), `docs/preview/seen-b3-${name}.png`);

// Thresholds: the Normal tier table (docs/DESIGN_SB.md 2.2) and the 60 program budget (docs/PERF.md).
const MAX_CALLS = 230, MAX_TRIANGLES = 330000, MAX_PROGRAMS = 60, MIN_FRONTS = 40, MIN_REAL = 8, MAX_BUILD_MS = 60;
// Ocean Drive mid block north of 8th, 10th and 13th Street (near the road center, meters).
const SPOTS = [['8th', 4902, 160], ['10th', 4955, -110], ['13th', 5020, -500]];
const HOURS = [['noon', 12.5], ['sunset', 19.3], ['night', 22.5]];

export async function run(h) {
  const page = h.page;
  const numbers = {}, fails = [];
  const check = (ok, what) => { if (!ok) fails.push(what); };
  const T0 = Date.now();
  const log = (m) => console.log(`[b3 ${((Date.now() - T0) / 1000).toFixed(0)}s] ${m}`);

  const info = await page.evaluate(() => {
    const g = window.__rw, f = g.fronts;
    return { fronts: f.list.length, real: f.list.filter((q) => q.real).length, tables: f.list.reduce((a, q) => a + q.tables.length, 0), stats: { ...f.stats }, planMs: g.city.frontsPlanMs || 0, cityBuildMs: g.city.buildMs || 0 };
  });
  numbers.fronts = info.fronts;
  numbers.mapNames = info.real;
  numbers.cafeTables = info.tables;
  numbers.planMs = +info.planMs.toFixed(1);
  numbers.meshBuildMs = +info.stats.buildMs.toFixed(1);
  numbers.meshTrianglesAll = info.stats.triangles;
  numbers.neonSignsNormal = info.stats.neonSigns;
  numbers.cityBuildMs = Math.round(info.cityBuildMs);
  check(info.fronts >= MIN_FRONTS, `fronts ${info.fronts} under ${MIN_FRONTS}`);
  check(info.real >= MIN_REAL, `map names ${info.real} under ${MIN_REAL}`);
  check(info.planMs + info.stats.buildMs <= MAX_BUILD_MS, `plan and mesh build ${(info.planMs + info.stats.buildMs).toFixed(0)} ms over ${MAX_BUILD_MS}`);

  // Look from (cx, cy, cz) at (tx, ty, tz) and save the picture.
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
    const path = pic(name);
    await page.screenshot({ path });
    h.pics.push(path);
  };
  const edgeDir = (x, z) => page.evaluate(([x, z]) => {
    const g = window.__rw, at = g.city.streetAt(x, z), e = g.city.edges[at && at.edge >= 0 ? at.edge : 0];
    // North along the street, and west across it (the hotel side).
    const s = e.uz < 0 ? 1 : -1;
    const a = g.city.nodes[e.a], t = (x - a.x) * e.ux + (z - a.z) * e.uz;
    return { ux: e.ux * s, uz: e.uz * s, x: a.x + e.ux * t, z: a.z + e.uz * t };
  }, [x, z]);

  const spots = h.quick ? SPOTS.slice(0, 1) : SPOTS;
  const hours = h.quick ? [HOURS[0], HOURS[2]] : HOURS;
  for (const [sname, x0, z0] of spots) {
    const d = await edgeDir(x0, z0);
    const x = d.x, z = d.z;
    const wx = d.uz, wz = -d.ux; // left of north: west
    const west = wx < 0 ? 1 : -1;
    const nx = wx * west, nz = wz * west;
    await h.at(x - d.ux * 14, z - d.uz * 14, Math.atan2(d.uz, d.ux)); // the car waits behind the camera
    for (const [hname, hour] of hours) {
      await page.evaluate((hr) => window.__rw.daynight.setHour(hr), hour);
      await h.steps(40, 10);
      // From the park side sidewalk, looking up the street at the fronts.
      await view(`${sname}-${hname}`, [x - nx * 6, 1.7, z - nz * 6, x + nx * 10 + d.ux * 14, 4.5, z + nz * 10 + d.uz * 14]);
      log(`${sname} ${hname}`);
      if (hname === 'noon') {
        const b = await h.budget();
        const off = await page.evaluate(() => {
          const g = window.__rw, gr = g.graphics || {}, info = g.renderer.info;
          g.fronts.group.visible = false;
          g.draw(1, 1 / 60);
          const r = { calls: gr.calls || info.render.calls, triangles: gr.triangles || info.render.triangles };
          g.fronts.group.visible = true;
          g.draw(1, 1 / 60);
          return r;
        });
        numbers[`calls_${sname}`] = b.calls;
        numbers[`triangles_${sname}`] = b.triangles;
        numbers[`callsAdded_${sname}`] = b.calls - off.calls;
        numbers[`trianglesAdded_${sname}`] = b.triangles - off.triangles;
        numbers[`programs_${sname}`] = b.programs;
        check(b.calls <= MAX_CALLS, `${sname}: calls ${b.calls} over ${MAX_CALLS}`);
        check(b.triangles <= MAX_TRIANGLES, `${sname}: triangles ${b.triangles} over ${MAX_TRIANGLES}`);
        check(b.programs <= MAX_PROGRAMS, `${sname}: programs ${b.programs} over ${MAX_PROGRAMS}`);
      }
      if (hname === 'night') {
        const b = await h.budget();
        numbers[`programsNight_${sname}`] = b.programs;
        check(b.programs <= MAX_PROGRAMS, `${sname} night: programs ${b.programs} over ${MAX_PROGRAMS}`);
        // Head on, from the park side, for reading the signs.
        await view(`${sname}-night-signs`, [x - nx * 15, 2.6, z - nz * 15, x + nx * 10, 5, z + nz * 10]);
      }
    }
  }
  // The Low tier, in a fresh page that starts on Low (as a Low phone does). Switching Normal to
  // Low inside one page turns the shadow map off, so every lit material compiles a second
  // program while the Normal ones stay in the renderer's list: that count (kept below as
  // programsAfterSwitchToLow, not checked) is not what any phone holds.
  await page.evaluate(() => { window.__rw.daynight.setHour(12.5); window.__rw.quality = 0.75; });
  await h.steps(40, 10);
  numbers.programsAfterSwitchToLow = (await h.budget()).programs;
  await page.evaluate(() => { window.__rw.quality = 1; });
  const [lsx, lsz] = [spots[spots.length - 1][1], spots[spots.length - 1][2]];
  const ctx = await page.context().browser().newContext({ viewport: { width: h.size[0], height: h.size[1] }, deviceScaleFactor: 1 });
  await ctx.addInitScript(([key, q]) => {
    localStorage.setItem(key, JSON.stringify({ version: 4, settings: { quality: q, qualityChosen: true } }));
  }, [SAVE_KEY, 0.75]);
  const lp = await ctx.newPage();
  lp.setDefaultTimeout(300000);
  lp.on('pageerror', (e) => h.errors.push(String(e)));
  await lp.goto(page.url());
  await lp.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 200000 });
  const low = await lp.evaluate(([x, z]) => {
    const g = window.__rw, info = g.renderer.info, gr = g.graphics || {};
    g.loop.stop();
    g.daynight.setHour(12.5);
    const run = (n) => { for (let i = 0; i < n; i++) { g.step(1 / 60); if (i % 10 === 0) g.draw(1, 1 / 60); } g.draw(1, 1 / 60); };
    run(60);
    const programsStart = info.programs ? info.programs.length : 0;
    const v = g.player.vehicle;
    v.x = v.px = x; v.z = v.pz = z; v.vx = v.vz = 0; v.speed = 0;
    g.player.x = x; g.player.z = z;
    g.snapCam();
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st) st.flush(g.camera);
    run(60);
    const withFronts = { calls: gr.calls || info.render.calls, triangles: gr.triangles || info.render.triangles };
    g.fronts.group.visible = false;
    g.draw(1, 1 / 60);
    const without = { calls: gr.calls || info.render.calls, triangles: gr.triangles || info.render.triangles };
    g.fronts.group.visible = true;
    return { quality: g.quality, programsStart, programs: info.programs ? info.programs.length : 0, ...withFronts, callsAdded: withFronts.calls - without.calls, trianglesAdded: withFronts.triangles - without.triangles, stats: { ...g.fronts.stats } };
  }, [lsx, lsz]);
  await ctx.close();
  const lowInfo = low.stats;
  numbers.callsLow = low.calls;
  numbers.trianglesLow = low.triangles;
  numbers.callsAddedLow = low.callsAdded;
  numbers.trianglesAddedLow = low.trianglesAdded;
  numbers.programsLowStart = low.programsStart;
  numbers.programsLow = low.programs;
  numbers.neonSignsLow = lowInfo.neonSigns;
  numbers.meshTrianglesAllLow = lowInfo.triangles;
  numbers.meshBuildMsLow = +lowInfo.buildMs.toFixed(1);
  check(low.quality < 1 && lowInfo.tier === 'Low', `the fresh page is not on Low (quality ${low.quality}, fronts built for ${lowInfo.tier})`);
  check(lowInfo.triangles < info.stats.triangles, 'Low is not cheaper than Normal');
  check(low.programs <= MAX_PROGRAMS, `Low: programs ${low.programs} over ${MAX_PROGRAMS}`);

  for (const f of fails) console.log('fail:', f);
  numbers.failed = fails.length;
  return { numbers, pass: fails.length === 0 };
}
