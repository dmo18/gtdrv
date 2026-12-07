// South Beach street kit (docs/DESIGN_SB.md section 8, world/sbkit.js): the proof in the running game.
// Run: npm run seen -- sbkit
//   - pictures at street level, by day and at night, one street per kit
//     family: Ocean Drive (Art Deco posts, palms, benches, hotel neon),
//     Lincoln Road (mall posts, planters, shop neon), Washington Avenue
//     (cobra heads, palms, bins and bike racks), Collins Avenue in
//     Mid-Beach (cobra heads, standard signs), and a street name sign
//     corner on Ocean Drive;
//   - numbers from the city the game runs: kit lamps by style, lamps whose
//     style is not their kit's, signs whose style is not their kit's, the
//     Lincoln Road shop fronts lit, draw calls, triangles, shader programs.
// --quick: Ocean Drive and Lincoln Road, day and night.
import { join } from 'node:path';

export const item = 'sbkit';
const pic = (name) => join(process.cwd(), `docs/preview/seen-sbkit-${name}.png`);
const MAX_TRIANGLES = 330000, MAX_PROGRAMS = 60;
// name, street, z (or x on a cross street), camera: [m to the right of the middle line, height, m ahead to look, target height]
const VIEWS = [
  ['oceandrive', 'Ocean Drive', 60, [-6.5, 2.2, 60, 2.2]],
  ['lincoln', 'Lincoln Road', 4650, [-1.5, 2, 70, 2.6]],
  ['washington', 'Washington Avenue', -300, [-4, 2.4, 70, 2.6]],
  ['midbeach', 'Collins Avenue', -3000, [-7, 2.6, 70, 3]],
];

export async function run(h) {
  const page = h.page;
  const numbers = {}, fails = [];
  const check = (ok, what) => { if (!ok) fails.push(what); };
  const { SB_KIT } = await import('../../src/world/sbkit.js');
  const kit = Object.fromEntries(Object.entries(SB_KIT).map(([id, K]) => [id, { lamp: K.lamp, sign: K.sign }]));

  // ---- numbers, from the running city ----
  const got = await page.evaluate((kit) => {
    const g = window.__rw, c = g.city, out = { byStyle: {}, wrongLamp: 0, wrongSign: 0, signs: 0, furniture: 0 };
    for (const p of c.props) {
      if (p.type !== 'lamp' || !p.kit) continue;
      out.byStyle[p.style] = (out.byStyle[p.style] || 0) + 1;
      if (!kit[p.kit] || kit[p.kit].lamp !== p.style) out.wrongLamp++;
    }
    for (const f of c.furniture) {
      if (!f.kit) continue;
      if (f.type === 'streetsign') { out.signs++; if (kit[f.kit].sign !== f.style) out.wrongSign++; } else out.furniture++;
    }
    out.shopNeon = (g.fronts && g.fronts.stats && g.fronts.stats.shopNeon) || 0;
    return out;
  }, kit);
  for (const st of ['deco', 'mall', 'acorn', 'cobra']) {
    numbers['lamps_' + st] = got.byStyle[st] || 0;
    check((got.byStyle[st] || 0) >= 40, `${st} lamps: ${got.byStyle[st] || 0}`);
  }
  numbers.wrongLamp = got.wrongLamp;
  numbers.wrongSign = got.wrongSign;
  numbers.signs = got.signs;
  numbers.furniture = got.furniture;
  numbers.shopNeon = got.shopNeon;
  check(got.wrongLamp + got.wrongSign === 0, 'a lamp or a sign outside its kit');
  check(got.shopNeon >= 20, `${got.shopNeon} Lincoln Road shop fronts with neon`);
  check(got.furniture >= 300, `${got.furniture} kit furniture`);

  // ---- pictures ----
  let maxTri = 0, maxCalls = 0;
  const shoot = async (name, cam) => {
    await page.evaluate(([c]) => {
      const g = window.__rw;
      g.draw(1, 1 / 60);
      g.camera.position.set(c[0], c[1], c[2]);
      g.camera.lookAt(c[3], c[4], c[5]);
      g.camera.updateMatrixWorld(true);
      if (g.renderFrame) g.renderFrame(1 / 60);
      else g.renderer.render(g.scene, g.camera);
    }, [cam]);
    const path = pic(name);
    await page.screenshot({ path });
    h.pics.push(path);
    const b = await h.budget();
    maxTri = Math.max(maxTri, b.triangles); maxCalls = Math.max(maxCalls, b.calls);
    numbers.programs = Math.max(numbers.programs || 0, b.programs);
  };
  const views = h.quick ? VIEWS.slice(0, 2) : VIEWS;
  for (const hour of [13, 22]) {
    await page.evaluate((hr) => window.__rw.daynight.setHour(hr), hour);
    for (const [name, street, at, look] of views) {
      // The point on the street and its direction north (west on a cross street).
      const p = await page.evaluate(([street, at]) => {
        const c = window.__rw.city;
        let best = null, bd = Infinity;
        for (const e of c.edges) {
          if (e.name !== street) continue;
          const a = c.nodes[e.a], b = c.nodes[e.b];
          const cross = Math.abs(e.ux) > Math.abs(e.uz);
          for (const t of [0.25, 0.5, 0.75]) {
            const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
            const d = Math.abs((cross ? x : z) - at);
            if (d < bd) { bd = d; const s = cross ? (e.ux < 0 ? 1 : -1) : (e.uz < 0 ? 1 : -1); best = { x, z, ux: e.ux * s, uz: e.uz * s }; }
          }
        }
        return best;
      }, [street, at]);
      if (!p) { fails.push(`no street ${street}`); continue; }
      const rx = -p.uz, rz = p.ux;
      await h.at(p.x - p.ux * 30, p.z - p.uz * 30, Math.atan2(p.uz, p.ux));
      await h.steps(40, 10);
      const cx = p.x + rx * look[0], cz = p.z + rz * look[0];
      await shoot(`${name}-${hour < 18 ? 'day' : 'night'}`, [cx, look[1], cz, cx + p.ux * look[2], look[3], cz + p.uz * look[2]]);
    }
  }
  // A corner sign on Ocean Drive, close up, by day.
  if (!h.quick) {
    await page.evaluate(() => window.__rw.daynight.setHour(13));
    const s = await page.evaluate(() => {
      const c = window.__rw.city;
      const f = c.furniture.find((q) => q.type === 'streetsign' && q.style === 'deco' && q.z > -400 && q.z < 300 && q.x > 4800);
      return f ? { x: f.x, z: f.z } : null;
    });
    if (s) {
      await h.at(s.x - 12, s.z, 0);
      await h.steps(20, 10);
      await shoot('sign-deco', [s.x - 4.5, 2.6, s.z + 3.2, s.x, 3.0, s.z]);
    } else fails.push('no deco sign near Ocean Drive');
  }
  numbers.maxTriangles = maxTri;
  numbers.maxCalls = maxCalls;
  check(maxTri <= MAX_TRIANGLES, `triangles ${maxTri} over ${MAX_TRIANGLES}`);
  check(numbers.programs <= MAX_PROGRAMS, `programs ${numbers.programs} over ${MAX_PROGRAMS}`);
  for (const f of fails) console.log('[sbkit] FAIL', f);
  return { numbers, pass: fails.length === 0 };
}
