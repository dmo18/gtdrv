// B1b Car classes (code-built bodies): the proof in the running game on
// South Beach. Run: npm run seen -- b1b [--tag=before|after] [--only=hatch,suv]
//   - each of the ten car classes placed on Ocean Drive by day, three
//     pictures (front three-quarter, side, rear three-quarter);
//   - three classes at night (taxi, police on the large sedan, supercar);
//   - two street views with mixed traffic and parked cars;
//   - draw calls, triangles and shader programs at the Ocean Drive start
//     (Normal and Low tier, full traffic);
//   - in node: triangles per class at the three levels, the drawn body
//     against the collision box, wheels against the physics wheel;
//   - a contact sheet of the ten side views (docs/preview/seen-b1b-sheet.png).
// --tag names the pictures (seen-b1b-<tag>-<class>-<view>.png); default after.
// --quick: side views only, no night pictures.
import { readFileSync, writeFileSync } from 'node:fs';
import { VEHICLE_SPECS } from '../../src/entities/vehicle.js';
import * as CB from '../../src/render/carbody.js';
import { vehicleStats } from '../../src/render/vehiclemesh.js';

export const item = 'b1b';

// The ten classes and the spec shown for each (CAR_CLASSES in carbody.js
// maps every spec id).
export const SHOW = [
  ['hatch', 'compact', 'Compact hatchback', 0x2b4a7a],
  ['midsize', 'midsize', 'Midsize sedan', 0xa9adb2],
  ['taxi', 'taxi', 'Taxi', 0xf2b80f],
  ['pickup', 'crewcab', 'Pickup truck', 0x7a1416],
  ['van', 'van', 'Van', 0xf0f0ee],
  ['large', 'sedan', 'Large sedan', 0x1c2a44],
  ['suv', 'suv', 'SUV', 0x6c7176],
  ['convertible', 'convertible', 'Convertible', 0xa31621],
  ['coupe', 'muscle', 'Coupe', 0xd86a14],
  ['supercar', 'sports', 'Supercar', 0xe8b60f],
];
const NIGHT = ['taxi', 'police', 'sports'];
// Caps per car (the brief): triangles near, mid, far; drawn body against the
// collision box (m), wheels against the physics wheel (m).
const TRI = [6000, 1500, 300], BOX_TOL = 0.15, WHEEL_R_TOL = 0.02;

// Node checks per spec: triangles at three levels, box and wheel fit.
function nodeChecks(id) {
  const spec = VEHICLE_SPECS[id];
  const st = vehicleStats(spec);
  const { wr } = CB.wheelLayout(spec);
  // The lofted shell (lower body and greenhouse rings; mirrors, aerial,
  // signs and light bars stand outside it like on a real car).
  const lr = CB.loftRings(spec, 0);
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const ring of [...lr.lower, ...lr.gh]) for (const p of ring) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[k]); b[k + 3] = Math.max(b[k + 3], p[k]); }
  const out = Math.max(
    b[3] - spec.length / 2, -spec.length / 2 - b[0],
    b[5] - spec.width / 2, -spec.width / 2 - b[2],
    b[4] - spec.height,
  );
  const short = Math.max(spec.length / 2 - b[3], b[0] + spec.length / 2, spec.width / 2 - b[5], b[2] + spec.width / 2, spec.height - b[4]);
  return {
    near: st.near, mid: st.midAll, far: st.far,
    boxOut: +out.toFixed(3), boxShort: +short.toFixed(3),
    wheelErr: +Math.abs(wr - spec.wheelRadius).toFixed(3),
  };
}

async function hideHud(page) {
  await page.evaluate(() => window.__rw.renderer.domElement.setAttribute('data-main', '1'));
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas[data-main] { visibility: visible !important; }' });
}

// Put one show car `ahead` m in front of the player's start, heading along
// the street; park the player's car behind and clear passing traffic.
async function stage(h, id, hour, color = null) {
  return h.page.evaluate(([id, hour, color]) => {
    const g = window.__rw;
    g.daynight.setHour(hour);
    for (const v of window.__show || []) g.removeVehicle(v);
    window.__show = [];
    const b = window.__base;
    const fx = Math.cos(b.h), fz = Math.sin(b.h);
    const pv = g.player.vehicle;
    if (pv) { pv.x = pv.px = b.x - fx * 70; pv.z = pv.pz = b.z - fz * 70; }
    for (const v of g.vehicles.slice()) {
      if (v === pv || v.kind !== 'car') continue;
      if (Math.hypot(v.x - b.x, v.z - b.z) < 60) g.removeVehicle(v);
    }
    // Static lot and curb cars out of the close-up frame (back for the street views).
    for (const o of g.scene.children) if (o.name === 'lotcars') o.visible = false;
    const v = g.debug.spawnCar(id, b.x + fx * b.ahead, b.z + fz * b.ahead, b.h);
    if (color != null) {
      // The show color (one of the spec's own): a new mesh in that paint.
      g.scene.remove(v.mesh);
      v.color = color;
      v.mesh = g.kinds.car.createMesh(v.spec, color);
      g.scene.add(v.mesh);
    }
    window.__show.push(v);
    return true;
  }, [id, hour, color]);
}

// Frame the show car from `view` and draw with the game's own renderer.
async function frame(h, view, level = 0) {
  return h.page.evaluate(([view, level]) => {
    const g = window.__rw, cam = g.camera;
    g.draw(1, 1 / 60);
    const v = window.__show[0];
    if (g.player.vehicle && g.player.vehicle.mesh) g.player.vehicle.mesh.visible = false;
    const ud = v.mesh.userData;
    v.lodFar = level === 2;
    ud.lodDist = false;
    ud.head.visible = true;
    if (ud.fleet) { ud.nearLevel = level === 1 ? 1 : 0; ud.head.visible = false; ud.head.visible = level !== 2; }
    g.kinds.car.updateMesh(v.mesh, v, 1, g.time);
    const L = v.spec.length;
    const az = view === 'side' ? Math.PI / 2 : view === 'rear' ? Math.PI - 0.7 : 0.66;
    const a = v.heading + az;
    const d = L * 0.95 + 2.2;
    cam.fov = 36;
    cam.position.set(v.x + Math.cos(a) * d, v.spec.height * 0.55 + 0.35, v.z + Math.sin(a) * d);
    cam.lookAt(v.x, v.spec.height * 0.4, v.z);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    g.renderer.info.reset();
    if (g.renderFrame) g.renderFrame(1 / 60); else g.renderer.render(g.scene, cam);
    return true;
  }, [view, level]);
}

async function pic(h, name) {
  const p = `docs/preview/seen-${h.item}-${name}.png`;
  await h.page.screenshot({ path: p });
  h.pics.push(process.cwd() + '/' + p);
  return p;
}

// The game's own chase view behind the player's car on Ocean Drive, mixed
// cars of the ten classes ahead in both lanes, the parked cars and the
// traffic as the game has them (each car at the level the game picks).
async function streetView(h, k) {
  await h.page.evaluate((k) => {
    const g = window.__rw, b = window.__base;
    for (const v of window.__show || []) g.removeVehicle(v);
    window.__show = [];
    for (const o of g.scene.children) if (o.name === 'lotcars') o.visible = true;
    g.daynight.setHour(k ? 17 : 11);
    const fx = Math.cos(b.h), fz = Math.sin(b.h), rx = -Math.sin(b.h), rz = Math.cos(b.h);
    const d0 = k ? 60 : 0;
    const pv = g.player.vehicle;
    pv.x = pv.px = b.x + fx * d0; pv.z = pv.pz = b.z + fz * d0; pv.heading = pv.pheading = b.h;
    pv.vx = pv.vz = pv.speed = 0;
    if (pv.mesh) pv.mesh.visible = true;
    for (const v of g.vehicles.slice()) {
      if (v === pv || v.kind !== 'car' || v.parked) continue;
      const dx = v.x - pv.x, dz = v.z - pv.z;
      if (Math.hypot(dx, dz) < 70 && Math.abs(dx * rx + dz * rz) < 6) g.removeVehicle(v);
    }
    const ids = k ? ['suv', 'taxi', 'sports', 'minivan', 'crewcab', 'midsize', 'convertible', 'police', 'compact', 'muscle']
      : ['compact', 'convertible', 'sedan', 'muscle', 'taxi', 'suv', 'van', 'sports', 'midsize', 'crewcab'];
    ids.forEach((id, i) => {
      const side = i % 2 ? -b.lane : 0;
      const d = d0 + 11 + i * 6.5;
      const v = g.debug.spawnCar(id, b.x + fx * d + rx * side, b.z + fz * d + rz * side, i % 2 ? b.h + Math.PI : b.h);
      window.__show.push(v);
    });
    g.player.x = pv.x; g.player.z = pv.z;
    g.snapCam();
  }, k);
  await h.steps(30, 2);
  await h.page.evaluate(() => window.__rw.draw(1, 1 / 60));
}

export async function run(h) {
  const tag = h.flags.tag || 'after';
  const only = h.flags.only ? String(h.flags.only).split(',') : null;
  const numbers = {};
  let pass = true;

  // Budgets at the Ocean Drive start with full traffic (Normal, then Low).
  await h.steps(240, 10);
  const bN = await h.budget();
  await h.page.evaluate(() => { window.__rw.quality = 0.75; });
  await h.steps(120, 10);
  const bL = await h.budget();
  await h.page.evaluate(() => { window.__rw.quality = 1; });
  await h.steps(30, 10);
  // The cars' own share: the same view with every car mesh and the lot and
  // curb cars hidden.
  const hideCars = (on) => h.page.evaluate((on) => {
    const g = window.__rw;
    for (const v of g.vehicles) if (v.kind === 'car' && v.mesh) v.mesh.visible = on;
    for (const o of g.scene.children) if (o.name === 'lotcars') o.visible = on;
  }, on);
  await hideCars(false);
  const b0 = await h.budget();
  await hideCars(true);
  Object.assign(numbers, {
    callsNormal: bN.calls, trianglesNormal: bN.triangles, programsNormal: bN.programs,
    callsLow: bL.calls, trianglesLow: bL.triangles, programsLow: bL.programs,
    carCallsNormal: bN.calls - b0.calls, carTrianglesNormal: bN.triangles - b0.triangles,
  });
  // Normal must fit its table; the Low tier's triangle and program caps are
  // not yet applied by the game (A2), so Low is recorded and only its calls gate.
  if (bN.calls > 230 || bN.triangles > 330000 || bN.programs > 64 || bL.calls > 130) pass = false;

  // Node checks for every car spec the ten classes cover.
  {
    const ids = CB.CAR_CLASSES ? Object.keys(CB.CAR_CLASSES) : [...new Set([...SHOW.map((s) => s[1]), 'police'])];
    for (const id of ids) {
      const c = nodeChecks(id);
      numbers[`${id}_near`] = c.near; numbers[`${id}_mid`] = c.mid; numbers[`${id}_far`] = c.far;
      numbers[`${id}_boxOut`] = c.boxOut; numbers[`${id}_boxShort`] = c.boxShort;
      // The four reward cars keep their older bodies (outside these caps, as before).
      if (!VEHICLE_SPECS[id].reward && id !== 'ghostwake' && (c.near > TRI[0] || c.mid > TRI[1] || c.far > TRI[2] || c.boxOut > BOX_TOL || c.boxShort > BOX_TOL || c.wheelErr > WHEEL_R_TOL)) {
        pass = false;
        console.log('node check failed', id, c);
      }
    }
  }

  await hideHud(h.page);
  await h.page.evaluate(() => {
    const g = window.__rw, p = g.player.vehicle;
    window.__base = { x: p.x, z: p.z, h: p.heading, ahead: 16, lane: 3.4 };
  });
  const views = h.flags.views ? String(h.flags.views).split(',') : h.quick ? ['side'] : ['front', 'side', 'rear'];
  const sides = [];
  for (const [cls, id, label, color] of SHOW) {
    if (only && !only.includes(cls)) continue;
    await stage(h, id, 11, color);
    await h.steps(20, 0);
    for (const view of views) {
      await frame(h, view, +(h.flags.level || 0));
      const p = await pic(h, `${tag}-${cls}-${view}`);
      if (view === 'side') sides.push([label, p]);
    }
  }
  if (!h.quick && !only) {
    for (const id of NIGHT) {
      await stage(h, id, 22);
      await h.page.evaluate(() => { const v = window.__show[0]; v.driver = { dead: false, debug: true }; if (v.spec.police) v.sirenOn = true; });
      await h.steps(40, 4);
      await frame(h, 'front');
      await pic(h, `${tag}-night-${id}`);
    }
    for (const k of [0, 1]) {
      await streetView(h, k);
      await pic(h, `${tag}-street-${k + 1}`);
    }
  }
  // The contact sheet: the ten side views labeled by class.
  if (sides.length === SHOW.length) {
    const page = await h.page.context().browser().newPage();
    h.pics.push(process.cwd() + '/' + await sheet(page, tag));
    await page.close();
  }
  writeFileSync(`docs/seen/b1b-${tag}-numbers.json`, JSON.stringify(numbers, null, 1) + '\n');
  return { numbers, pass };
}

// The ten side views of a tag on one labeled sheet; returns its path.
export async function sheet(page, tag) {
  const imgs = SHOW.map(([cls, , label]) => [label, 'data:image/png;base64,' + readFileSync(`docs/preview/seen-${item}-${tag}-${cls}-side.png`).toString('base64')]);
  const html = `<html><body style="margin:0;background:#20242a;font:600 15px sans-serif;color:#fff">
<div style="display:grid;grid-template-columns:repeat(2,390px);gap:4px;padding:4px">
${imgs.map(([l, s]) => `<div style="position:relative"><img src="${s}" style="width:390px;height:180px;object-fit:cover;display:block"><div style="position:absolute;left:6px;top:4px;background:#000a;padding:2px 6px;border-radius:3px">${l}</div></div>`).join('\n')}
</div></body></html>`;
  await page.setViewportSize({ width: 792, height: 5 * 184 + 8 });
  await page.setContent(html);
  await page.waitForTimeout(300);
  const out = `docs/preview/seen-${item}-${tag === 'after' ? 'sheet' : tag + '-sheet'}.png`;
  await page.screenshot({ path: out, fullPage: true });
  return out;
}

// node scripts/seen/b1b.mjs sheet <tag>: the sheet alone, from saved pictures.
if (process.argv[2] === 'sheet') {
  const { createRequire } = await import('node:module');
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
  const browser = await chromium.launch();
  console.log(await sheet(await browser.newPage(), process.argv[3] || 'after'));
  await browser.close();
}
