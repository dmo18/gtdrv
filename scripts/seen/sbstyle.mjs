// District styles (docs/DESIGN_SB.md "District styles"): the proof in the running game.
// Run: npm run seen -- sbstyle
//   - one picture per district of the South Beach map, from above the street;
//   - numbers from the city the game is running: buildings per district, and
//     how many carry a style, a wall color or a height outside their row of
//     the table (world/sbstyle.js); draw calls, triangles, shader programs.
// --quick: three districts.
import { join } from 'node:path';

export const item = 'sbstyle';
const pic = (name) => join(process.cwd(), `docs/preview/seen-sbstyle-${name}.png`);
const MAX_TRIANGLES = 330000, MAX_PROGRAMS = 60;
// name, street to stand on, z (or x for a cross street), look: [along m, across m, height m, target height m]
const VIEWS = [
  ['oceandrive', 'Ocean Drive', -60, [-170, -22, 11, 6], 18],
  ['lummus', 'Ocean Drive', -80, [-190, 150, 16, 0], 40],
  ['collins', 'Collins Avenue', -250, [-200, 0, 15, 6], 0],
  ['oceanfront', 'Collins Avenue', -1180, [-220, 70, 26, 14], 0],
  ['washington', 'Washington Avenue', -250, [-200, 0, 15, 5], 0],
  ['lincoln', 'Lincoln Road', 4720, [-200, 0, 13, 4], 0],
  ['espanola', 'Española Way', 4590, [-150, 0, 11, 4], 0],
  ['flamingo', 'Euclid Avenue', -250, [-200, 0, 15, 5], 0],
  ['fifth', '5th Street', 4760, [-220, 0, 17, 5], 0],
  ['citycenter', 'Washington Avenue', -1240, [-200, -70, 28, 6], 0],
];

export async function run(h) {
  const page = h.page;
  const numbers = {}, fails = [];
  const check = (ok, what) => { if (!ok) fails.push(what); };
  const { SB_DISTRICTS, SB_DISTRICT_IDS } = await import('../../src/world/sbstyle.js');
  await page.evaluate(() => window.__rw.daynight.setHour(13));

  // ---- the numbers, from the running city ----
  const table = Object.fromEntries(SB_DISTRICT_IDS.map((id) => [id, { styles: SB_DISTRICTS[id].styles, palette: SB_DISTRICTS[id].palette, maxH: SB_DISTRICTS[id].maxH, fronts: SB_DISTRICTS[id].fronts || null }]));
  const got = await page.evaluate((table) => {
    const g = window.__rw, out = { count: {}, wrongStyle: 0, wrongColor: 0, tooTall: 0, noDistrict: 0, frontsWrong: 0, fronts: 0 };
    for (const b of g.city.buildings) {
      const D = table[b.sb];
      if (!D) { out.noDistrict++; continue; }
      out.count[b.sb] = (out.count[b.sb] || 0) + 1;
      if (b.landmark) continue;
      if (!D.styles.includes(b.style)) out.wrongStyle++;
      if (!D.palette.includes(b.color)) out.wrongColor++;
      if (b.h > D.maxH) out.tooTall++;
    }
    for (const f of (g.fronts && g.fronts.list) || []) {
      out.fronts++;
      const b = [...f.boxes][0], D = b && table[b.sb];
      if (!D || !D.fronts || !D.fronts.includes(f.recipe.style) || !table.oceandrive.palette.includes(f.recipe.body)) out.frontsWrong++;
    }
    return out;
  }, table);
  for (const id of SB_DISTRICT_IDS) {
    numbers['buildings_' + id] = got.count[id] || 0;
    check((got.count[id] || 0) >= 5, `${id}: ${got.count[id] || 0} buildings`);
  }
  numbers.wrongStyle = got.wrongStyle;
  numbers.wrongColor = got.wrongColor;
  numbers.tooTall = got.tooTall;
  numbers.noDistrict = got.noDistrict;
  numbers.fronts = got.fronts;
  numbers.frontsWrong = got.frontsWrong;
  check(got.wrongStyle + got.wrongColor + got.tooTall + got.noDistrict + got.frontsWrong === 0, 'a building or a front outside its district row');

  // ---- one picture per district ----
  let maxTri = 0, maxCalls = 0;
  const views = h.quick ? [VIEWS[0], VIEWS[2], VIEWS[7]] : VIEWS;
  for (const [name, street, at, look, side] of views) {
    // The point on the street, and its direction pointing north (or west on a cross street).
    const p = await page.evaluate(([street, at]) => {
      const g = window.__rw, c = g.city;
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
    // (look: m along the street, m to the right of it, camera height, target height; side: camera offset to the right.)
    const rx = -p.uz, rz = p.ux;
    const cx = p.x + rx * side, cz = p.z + rz * side;
    await h.at(p.x, p.z, Math.atan2(p.uz, p.ux));
    await h.steps(40, 10);
    const cam = [cx, look[2], cz, p.x - p.ux * look[0] + rx * look[1], look[3], p.z - p.uz * look[0] + rz * look[1]];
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
  }
  numbers.maxTriangles = maxTri;
  numbers.maxCalls = maxCalls;
  check(maxTri <= MAX_TRIANGLES, `triangles ${maxTri} over ${MAX_TRIANGLES}`);
  check(numbers.programs <= MAX_PROGRAMS, `programs ${numbers.programs} over ${MAX_PROGRAMS}`);
  for (const f of fails) console.log('[sbstyle] FAIL', f);
  return { numbers, pass: fails.length === 0 };
}
