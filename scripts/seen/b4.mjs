// B4 Light and night (docs/DESIGN_SB.md B4): the proof in the running game.
// Run: npm run seen -- b4   (South Beach is the default map)
//   - pictures at dawn, noon, sunset and night at the three Ocean Drive
//     spots of scripts/seen/b3.mjs (8th, 10th and 13th Street), one night
//     view down the street for headlights and taillights, one on Low;
//   - numbers per picture: draw calls, triangles, shader programs, frame
//     time (40 draws finished on the GPU, the lower quartile: the machine is shared), and the picture's brightness
//     read back from the canvas (mean luma, share of blown and of crushed
//     pixels; the HUD is not in the canvas);
//   - the frame times while the lamps switch on, and Low against Normal.
// --quick: one spot, noon and night only.
import { join } from 'node:path';
import { NIGHT_FLOOR, NIGHT_CEIL, LAMP_ON_HOUR } from '../../src/core/nightlook.js';

export const item = 'b4';
const pic = (name) => join(process.cwd(), `docs/preview/seen-b4-${name}.png`);

// Thresholds: the Normal tier table (docs/DESIGN_SB.md 2.2) and the 60 program budget (docs/PERF.md).
const MAX_CALLS = 230, MAX_TRIANGLES = 330000, MAX_PROGRAMS = 60;
// A day picture may not wash out: at most this share of pixels at luma 0.97 or more.
const MAX_BLOWN = 0.12;
const SPOTS = [['8th', 4902, 160], ['10th', 4955, -110], ['13th', 5020, -500]];
const HOURS = [['dawn', 6.9], ['noon', 12.5], ['sunset', 18.8], ['night', 22.5]];

export async function run(h) {
  const page = h.page;
  const numbers = {}, fails = [];
  const check = (ok, what) => { if (!ok) fails.push(what); };
  const T0 = Date.now();
  const log = (m) => console.log(`[b4 ${((Date.now() - T0) / 1000).toFixed(0)}s] ${m}`);

  // Look from (c0..2) at (c3..5), draw, and read the canvas back.
  const look = (c) => page.evaluate(([c]) => {
    const g = window.__rw;
    const frame = () => {
      g.draw(1, 1 / 60);
      g.camera.position.set(c[0], c[1], c[2]);
      g.camera.lookAt(c[3], c[4], c[5]);
      g.camera.updateMatrixWorld(true);
      if (g.renderFrame) g.renderFrame(1 / 60);
      else g.renderer.render(g.scene, g.camera);
    };
    frame();
    // Brightness of what was drawn (same task as the draw: the buffer is still there).
    const W = 195, H = 90, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(g.renderer.domElement, 0, 0, W, H);
    const d = cx.getImageData(0, 0, W, H).data;
    let sum = 0, low = 0, blown = 0, crushed = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      sum += l;
      if (y >= H / 2) low += l;
      if (l >= 0.97) blown++;
      if (l <= 0.03) crushed++;
    }
    const n = W * H;
    // Frame time: 20 draws of this view, each finished on the GPU.
    const gl = g.renderer.getContext(), ts = [];
    for (let k = 0; k < 40; k++) {
      const t = performance.now();
      frame();
      gl.finish();
      ts.push(performance.now() - t);
    }
    ts.sort((a, b) => a - b);
    const gr = g.graphics || {}, info = g.renderer.info;
    return {
      luma: +(sum / n).toFixed(3), lumaStreet: +(low / (n / 2)).toFixed(3), blown: +(blown / n).toFixed(3), crushed: +(crushed / n).toFixed(3),
      frameMs: +ts[10].toFixed(1), frameBestMs: +ts[2].toFixed(1), calls: gr.calls || info.render.calls, triangles: gr.triangles || info.render.triangles,
      programs: info.programs ? info.programs.length : 0,
    };
  }, [c]);
  const view = async (name, c) => {
    const r = await look(c);
    const path = pic(name);
    await page.screenshot({ path });
    h.pics.push(path);
    return r;
  };
  const edgeDir = (x, z) => page.evaluate(([x, z]) => {
    const g = window.__rw, at = g.city.streetAt(x, z), e = g.city.edges[at && at.edge >= 0 ? at.edge : 0];
    const s = e.uz < 0 ? 1 : -1;
    const a = g.city.nodes[e.a], t = (x - a.x) * e.ux + (z - a.z) * e.uz;
    return { ux: e.ux * s, uz: e.uz * s, x: a.x + e.ux * t, z: a.z + e.uz * t };
  }, [x, z]);
  const note = (key, r) => {
    for (const k of ['calls', 'triangles', 'programs', 'frameMs', 'luma', 'lumaStreet', 'blown', 'crushed']) numbers[`${k}_${key}`] = r[k];
    check(r.calls <= MAX_CALLS, `${key}: calls ${r.calls} over ${MAX_CALLS}`);
    check(r.triangles <= MAX_TRIANGLES, `${key}: triangles ${r.triangles} over ${MAX_TRIANGLES}`);
    // Low reached by switching inside one page keeps the Normal programs listed beside the
    // no-shadow ones, so that count is recorded, not checked (b3 checks Low in a fresh page).
    if (!key.startsWith('low_')) check(r.programs <= MAX_PROGRAMS, `${key}: programs ${r.programs} over ${MAX_PROGRAMS}`);
  };

  await page.evaluate(() => { window.__rw.daynight.setWeather('clear', true); window.__rw.timeLocked = true; });
  numbers.nightFloor = NIGHT_FLOOR;
  numbers.nightCeil = NIGHT_CEIL;
  numbers.lampOnHour = LAMP_ON_HOUR;

  const spots = h.quick ? SPOTS.slice(0, 1) : SPOTS;
  const hours = h.quick ? [HOURS[1], HOURS[3]] : HOURS;
  let last = null;
  for (const [sname, x0, z0] of spots) {
    const d = await edgeDir(x0, z0);
    const x = d.x, z = d.z;
    const wx = d.uz, wz = -d.ux;
    const west = wx < 0 ? 1 : -1;
    const nx = wx * west, nz = wz * west;
    await h.at(x - d.ux * 14, z - d.uz * 14, Math.atan2(d.uz, d.ux)); // the car waits behind the camera
    const cam = [x - nx * 6, 1.7, z - nz * 6, x + nx * 10 + d.ux * 14, 4.5, z + nz * 10 + d.uz * 14];
    last = { cam, x, z, d, nx, nz };
    for (const [hname, hour] of hours) {
      await page.evaluate((hr) => window.__rw.daynight.setHour(hr), hour);
      await h.steps(40, 10);
      const r = await view(`${sname}-${hname}`, cam);
      note(`${sname}_${hname}`, r);
      log(`${sname} ${hname}: luma ${r.luma} street ${r.lumaStreet} blown ${r.blown} frame ${r.frameMs} ms, ${r.calls} calls, ${r.programs} programs`);
      if (hname === 'night') {
        check(r.luma >= NIGHT_FLOOR, `${sname} night: mean luma ${r.luma} under the floor ${NIGHT_FLOOR}`);
        check(r.luma <= NIGHT_CEIL, `${sname} night: mean luma ${r.luma} over ${NIGHT_CEIL} (not a night)`);
        check(r.lumaStreet >= NIGHT_FLOOR * 0.8, `${sname} night: street half luma ${r.lumaStreet} too dark to play`);
      } else check(r.blown <= MAX_BLOWN, `${sname} ${hname}: ${Math.round(r.blown * 100)} percent of the picture blown out`);
      if (hname === 'night' && sname === spots[spots.length - 1][0]) {
        // The glow cloud's cost (lamp heads, car bulbs and neon halos, one draw).
        const off = await page.evaluate(() => {
          const g = window.__rw, o = g.scene.getObjectByName('lamp-glow');
          o.visible = false;
          return g.daynight.halos || 0;
        });
        const r0 = await look(cam);
        await page.evaluate(() => { window.__rw.scene.getObjectByName('lamp-glow').visible = true; });
        numbers.neonHalosNormal = off;
        numbers.glowCloudMs = +(r.frameMs - r0.frameMs).toFixed(1);
        numbers.glowCloudCalls = r.calls - r0.calls;
        check(off > 0, 'no neon halos on Normal');
        // Down the street from the driver's height: headlights and taillights of the traffic.
        const s = await view(`${sname}-night-cars`, [x + d.ux * 2, 1.4, z + d.uz * 2, x + d.ux * 60, 1.2, z + d.uz * 60]);
        note(`${sname}_nightCars`, s);
        // The player's car: taillights from the game's own chase camera, headlights from the front.
        await page.evaluate(() => window.__rw.snapCam());
        await h.steps(20, 5);
        await h.shot('night-tail');
        const car = await page.evaluate(() => { const v = window.__rw.player.vehicle; return v ? [v.x, v.z, Math.cos(v.heading), Math.sin(v.heading)] : null; });
        if (car) await view('night-head', [car[0] + car[2] * 11 - car[3] * 2.5, 1.5, car[1] + car[3] * 11 + car[2] * 2.5, car[0], 0.7, car[1]]);
      }
    }
  }

  // The lamps switch on: every frame from just before the switch, against
  // the same count of frames in the afternoon. With the clock running the
  // sky's reflection map is redrawn as the sun moves (slow in headless
  // software drawing), so the afternoon run is the yardstick, not 33 ms.
  if (!h.quick) {
    const runFrames = async (hour) => {
      await page.evaluate((hr) => { window.__rw.timeLocked = false; window.__rw.daynight.setHour(hr); }, hour);
      await h.steps(30, 10);
      return page.evaluate(() => {
        const g = window.__rw, gl = g.renderer.getContext(), ts = [];
        const o = g.scene.getObjectByName('lamp-glow'), was = o.visible;
        let at = -1;
        for (let k = 0; k < 150; k++) {
          const t = performance.now();
          g.__tick(1, 1, false);
          gl.finish();
          ts.push(performance.now() - t);
          if (at < 0 && o.visible && !was) at = k;
        }
        const worst = Math.max(...ts);
        ts.sort((a, b) => a - b);
        return { median: +ts[ts.length >> 1].toFixed(1), worst: +worst.toFixed(1), at, lit: +g.daynight.sky.lit.toFixed(3) };
      });
    };
    const ctl = await runFrames(16.5);
    const sw = await runFrames(LAMP_ON_HOUR - 0.008);
    numbers.afternoonMedianMs = ctl.median;
    numbers.afternoonWorstMs = ctl.worst;
    numbers.lampSwitchMedianMs = sw.median;
    numbers.lampSwitchWorstMs = sw.worst;
    numbers.lampSwitchAtFrame = sw.at;
    log(`afternoon: median ${ctl.median} ms, worst ${ctl.worst} ms; lamp switch: median ${sw.median} ms, worst ${sw.worst} ms, glow on at frame ${sw.at}, lit ${sw.lit}`);
    check(sw.at >= 0, 'the lamps did not switch on in the watched frames');
    check(sw.worst <= ctl.worst * 1.5 + 8, `lamp switch: worst frame ${sw.worst} ms against ${ctl.worst} ms in the afternoon`);
    await page.evaluate(() => { window.__rw.timeLocked = true; });
  }

  // The Low tier at the last spot, sunset and night: no shadow map, no halos, cheaper frames.
  let lowNight = null;
  await page.evaluate(() => { window.__rw.quality = 0.75; });
  for (const [hname, hour] of h.quick ? [HOURS[3]] : [HOURS[2], HOURS[3]]) {
    await page.evaluate((hr) => window.__rw.daynight.setHour(hr), hour);
    await h.steps(40, 10);
    const r = await view(`low-${hname}`, last.cam);
    note(`low_${hname}`, r);
    log(`low ${hname}: luma ${r.luma} frame ${r.frameMs} ms, ${r.calls} calls`);
    if (hname === 'night') {
      check(r.luma >= NIGHT_FLOOR, `Low night: mean luma ${r.luma} under the floor ${NIGHT_FLOOR}`);
      lowNight = r;
    }
  }
  const lowInfo = await page.evaluate(() => {
    const g = window.__rw;
    return { halos: g.daynight.halos || 0, shadowOn: g.renderer.shadowMap.autoUpdate, shadowK: g.lights.sun.shadow.intensity };
  });
  numbers.neonHalosLow = lowInfo.halos;
  numbers.shadowMapDrawnLow = lowInfo.shadowOn ? 1 : 0;
  check(lowInfo.halos === 0, `Low: ${lowInfo.halos} neon halos`);
  check(!lowInfo.shadowOn && lowInfo.shadowK === 0, 'Low still draws a shadow map');
  // Normal again, right after Low at the same view and hour (frame times drift on a shared machine).
  await page.evaluate(() => { window.__rw.quality = 1; });
  await h.steps(40, 10);
  const again = await look(last.cam);
  const normalNight = again.frameBestMs;
  numbers.frameBestMs_low_night = lowNight.frameBestMs;
  numbers.frameBestMs_normal_night = again.frameBestMs;
  numbers.callsSaved_low_night = again.calls - lowNight.calls;
  numbers.trianglesSaved_low_night = again.triangles - lowNight.triangles;
  log(`night at the same view: Low best ${lowNight.frameBestMs} ms, ${lowNight.calls} calls; Normal best ${again.frameBestMs} ms, ${again.calls} calls`);
  check(lowNight.calls < again.calls && lowNight.triangles < again.triangles, 'Low night draws no less than Normal');
  check(lowNight.frameBestMs <= normalNight * 1.1 + 0.5, `Low night frame ${lowNight.frameBestMs} ms is not cheaper than Normal ${normalNight} ms`);
  await page.evaluate(() => { window.__rw.timeLocked = false; });

  for (const f of fails) console.log('fail:', f);
  numbers.failed = fails.length;
  return { numbers, pass: fails.length === 0 };
}
