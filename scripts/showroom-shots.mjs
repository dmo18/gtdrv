// Coral Motors coverage in the built game at phone sizes: the grid of cars,
// then every car up close in a paint of its own, then the car delivered at
// the door. Checks per car: the tile picture and the big picture are drawn
// (not blank), the big picture is of the car just picked (no stale preview
// from the car before), and the car delivered is the same spec in the same
// paint. Writes build/showroom/<w>x<h>-*.jpg and build/showroom/report.json;
// scripts/showroom-sheet.py makes the contact sheet. Exits non-zero on a
// failed check. Usage: node scripts/showroom-shots.mjs [--sizes 915x412,640x360]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const ai = process.argv.indexOf('--sizes');
const sizes = (ai > 0 ? process.argv[ai + 1] : '915x412,640x360').split(',').map((s) => s.split('x').map(Number));
const out = 'build/showroom';
mkdirSync(out, { recursive: true });
await buildGame();
const server = await serve(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = { sizes: [], cars: [], fails: [] };
const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) report.fails.push(label); };
// Share of pixels that differ from the corner pixel: 0 for a blank canvas.
const filled = (sel) => {
  const c = document.querySelector(sel);
  if (!c) return -1;
  const x = c.getContext('2d');
  if (!x) return -1;
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 24) n++;
  return n / (d.length / 4);
};
try {
  for (const [w, h] of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${port}/?autostart`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
    await page.waitForTimeout(1200);
    const entered = await page.evaluate(() => {
      const g = window.__rw, v = g.player.vehicle;
      if (v) { v.speed = v.vx = v.vz = 0; g.exitVehicle(); }
      if (!g.interiors || !g.interiors.enter('showroom')) return false;
      g.interiors.openPanel();
      return true;
    });
    check(entered, `${w}x${h}: Coral Motors opens`);
    if (!entered) { await page.close(); continue; }
    await page.waitForTimeout(2500); // the tile pictures draw a few per frame
    const ids = await page.evaluate(() => [...document.querySelectorAll('.rw-store-item[data-item]')].map((b) => b.dataset.item));
    report.sizes.push({ w, h, cars: ids.length });
    await page.screenshot({ path: `${out}/${w}x${h}-grid.jpg`, type: 'jpeg', quality: 82 });
    // The rest of the grid when it scrolls.
    const pages = await page.evaluate(() => { const g = document.querySelector('.rw-store-grid'); return g ? Math.ceil(g.scrollHeight / g.clientHeight) : 1; });
    for (let p = 1; p < pages; p++) {
      await page.evaluate((k) => { const g = document.querySelector('.rw-store-grid'); g.scrollTop = k * g.clientHeight; }, p);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${out}/${w}x${h}-grid-${p + 1}.jpg`, type: 'jpeg', quality: 82 });
    }
    const blankTiles = await page.evaluate((f) => {
      const fill = new Function('return ' + f)();
      return [...document.querySelectorAll('canvas[data-pic]')].filter((c) => fill(`canvas[data-pic="${c.dataset.pic}"]`) < 0.05).map((c) => c.dataset.pic);
    }, filled.toString());
    check(!blankTiles.length, `${w}x${h}: every tile has a picture (${blankTiles.join(', ')})`);
    let prevSum = -1;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i], paint = i % 12;
      await page.evaluate(([car, p]) => { const it = window.__rw.interiors; it.back(); it.pick(car); it.pickPaint(p); }, [id, paint]);
      await page.waitForTimeout(900);
      const r = await page.evaluate(([car, f]) => {
        const it = window.__rw.interiors, fill = new Function('return ' + f)();
        const big = document.querySelector('canvas.rw-store-big');
        let sum = 0;
        if (big) { const d = big.getContext('2d').getImageData(0, 0, big.width, big.height).data; for (let k = 0; k < d.length; k += 16) sum = (sum * 31 + d[k]) >>> 0; }
        const clipped = [...document.querySelectorAll('.rw-store-stats small')].filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent);
        return { clipped, card: document.querySelector('.rw-store-item.rw-pick')?.dataset.item, bigFill: fill('canvas.rw-store-big'), bigSum: sum, picsDrawn: it.picsDrawn, car };
      }, [id, filled.toString()]);
      await page.screenshot({ path: `${out}/${w}x${h}-car-${String(i + 1).padStart(2, '0')}-${id}.jpg`, type: 'jpeg', quality: 82 });
      const buy = await page.evaluate(([car, p]) => {
        const g = window.__rw, rr = g.interiors.buyCar(car, p);
        const v = rr && rr.vehicle;
        return { result: rr && rr.result, color: rr && rr.color, spec: v ? v.spec.id : '', vcolor: v ? v.color : null };
      }, [id, paint]);
      await page.evaluate(() => { const it = window.__rw.interiors; if (it.panel && it.panel.hideHowTo) it.panel.hideHowTo(); });
      const row = { size: `${w}x${h}`, id, paint, ...r, ...buy };
      report.cars.push(row);
      check(r.clipped.length === 0, `${w}x${h} ${id}: stats fit ${r.clipped.join(", ")}`);
      check(r.card === id && r.bigSum !== prevSum, `${w}x${h} ${id}: big picture is this car, not the one before (${r.card})`);
      check(r.bigFill < 0 || r.bigFill > 0.05, `${w}x${h} ${id}: big picture drawn (${r.bigFill.toFixed(3)})`);
      check(!buy.spec || (buy.spec === id && (buy.vcolor == null || buy.vcolor === buy.color)), `${w}x${h} ${id}: delivered car matches (${buy.spec} ${buy.vcolor} vs ${buy.color})`);
      prevSum = r.bigSum;
    }
    check(!errors.length, `${w}x${h}: no page errors (${errors.slice(0, 3).join('; ')})`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
console.log(`showroom: ${report.cars.length} car views, ${report.fails.length} failed checks -> ${out}`);
process.exit(report.fails.length ? 1 : 0);
