// Coral Motors coverage in the built game at phone sizes: the grid of cars,
// then every car up close in a paint of its own, then the car delivered at
// the door. Checks per car: the tile picture and the big picture are drawn
// (not blank), the big picture is of the car just picked (no stale preview
// from the car before), and the car delivered is the same spec in the same
// paint. Writes build/showroom/<w>x<h>-*.jpg and build/showroom/report.json;
// scripts/showroom-sheet.py makes the contact sheet. Exits non-zero on a
// failed check. v0.58 adds: the four phone sizes by default, a wallet with
// some cars owned, some short and the earned ones locked (each tile's badge
// must match its status), a finish per car (delivered car = paint + finish),
// clipped text on tiles and the detail line, repeated browsing with resource
// counts (geometries and textures back to where they were), and the fuel
// gauge at four levels on the street (a stand-in game.fuel with the economy's
// view() shape). Usage: node scripts/showroom-shots.mjs [--sizes 915x412,640x360] [--quick] [--only id,id]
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
const sizes = (ai > 0 ? process.argv[ai + 1] : '568x320,640x360,844x390,915x412').split(',').map((s) => s.split('x').map(Number));
const out = 'build/showroom';
const oi = process.argv.indexOf('--only'); // only these cars up close (lab candidates), e.g. --only suv,sedan
const only = oi > 0 ? process.argv[oi + 1].split(',') : null;
const quick = process.argv.includes('--quick'); // every fourth car up close (the checks per car are the same)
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
    page.setDefaultTimeout(120000); // screenshots wait for a drawn frame: seconds apart on a CI runner's software GL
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
    // A player part way in: the cheap cars owned, 9,000 points to spend (so some cars are short), the earned ones locked.
    await page.evaluate(() => {
      const g = window.__rw, wl = g.progress.wallet;
      wl.grant = 9000; wl.spent = 0; wl.owned = wl.owned.filter((k) => !k.startsWith('car-')).concat(['car-compact', 'car-midsize']);
      if (g.progress.score) g.progress.score.total = 0;
      // One of three Pastel Trail marks found (the Sunchaser's goal), so its progress shows.
      const ex = g.explore && g.explore.state;
      if (ex && ex.adventures) { if (!ex.adventures.seen.includes('a-sb-sunchaser')) ex.adventures.seen.push('a-sb-sunchaser'); ex.adventures.step['a-sb-sunchaser'] = 1; }
      g.interiors.closePanel(); g.interiors.openPanel();
    });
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
    // Each tile's badge says its status, and no tile text is cut off.
    const tiles = await page.evaluate(() => [...document.querySelectorAll('.rw-store-item[data-item]')].map((b) => ({
      id: b.dataset.item, st: (b.className.match(/rw-st-(\w+)/) || [])[1] || '', tag: b.querySelector('.rw-store-tag')?.textContent || '',
      cut: [...b.querySelectorAll('span, small')].some((e) => e.scrollWidth > e.clientWidth + 1),
    })));
    const want = (t) => (['compact', 'midsize'].includes(t.id) ? 'owned' : ['sunchaser', 'tidewinder', 'nightheron'].includes(t.id) ? 'locked' : null);
    const badBadge = tiles.filter((t) => (want(t) && t.st !== want(t)) || !t.st || (t.st === 'owned' && t.tag !== 'Owned') || (t.st === 'locked' && !/^Locked( \d+\/\d+)?$/.test(t.tag)) || (/afford|short/.test(t.st) && !/pts$/.test(t.tag)));
    check(!badBadge.length, `${w}x${h}: every tile shows its status (${badBadge.map((t) => t.id + ':' + t.st + ':' + t.tag).join(', ')})`);
    check(tiles.some((t) => t.st === 'afford') && tiles.some((t) => t.st === 'short'), `${w}x${h}: owned, can buy, short and locked all on show`);
    const cutTiles = tiles.filter((t) => t.cut).map((t) => t.id);
    check(!cutTiles.length, `${w}x${h}: no tile text cut off (${cutTiles.join(', ')})`);
    report.sizes[report.sizes.length - 1].status = Object.fromEntries(tiles.map((t) => [t.id, t.st]));
    await page.evaluate(() => { const g = document.querySelector('.rw-store-grid'); g.scrollTop = 0; });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/${w}x${h}-grid.jpg`, type: 'jpeg', quality: 82 });
    // Enough points for everything from here on: every car (but the earned ones) is bought and delivered.
    await page.evaluate(() => { window.__rw.progress.wallet.grant = 100000000; });
    const mem0 = await page.evaluate(() => { const m = window.__rw.renderer.info.memory; return [m.geometries, m.textures]; });
    const blankTiles = await page.evaluate((f) => {
      const fill = new Function('return ' + f)();
      return [...document.querySelectorAll('canvas[data-pic]')].filter((c) => fill(`canvas[data-pic="${c.dataset.pic}"]`) < 0.05).map((c) => c.dataset.pic);
    }, filled.toString());
    check(!blankTiles.length, `${w}x${h}: every tile has a picture (${blankTiles.join(', ')})`);
    let prevSum = -1;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i], paint = i % 12, finish = i % 4;
      if (only && !only.includes(id)) continue;
      if (quick && i % 4 && !['sunchaser', 'tidewinder', 'nightheron', 'keyrunner', 'ember-428'].includes(id)) continue;
      await page.evaluate(([car, p, f]) => { const it = window.__rw.interiors; it.back(); it.pick(car); it.pickPaint(p); it.pickFinish(f); }, [id, paint, finish]);
      await page.waitForTimeout(900);
      const r = await page.evaluate(([car, f]) => {
        const it = window.__rw.interiors, fill = new Function('return ' + f)();
        const big = document.querySelector('canvas.rw-store-big');
        let sum = 0;
        if (big) { const d = big.getContext('2d').getImageData(0, 0, big.width, big.height).data; for (let k = 0; k < d.length; k += 16) sum = (sum * 31 + d[k]) >>> 0; }
        const clipped = [...document.querySelectorAll('.rw-store-stats small, .rw-store-stats span, .rw-store-dname b, .rw-store-finish, .rw-store-dsub span, .rw-store-dsub b, .rw-store-vid, .rw-store-earn b, .rw-store-earn small')].filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent);
        // BUY and BACK fully on screen, and the status line shown.
        const off = ['.rw-store-buy', '.rw-store-close', '.rw-store-dsub'].filter((q) => { const e = document.querySelector(q); const b = e && e.getBoundingClientRect(); return !b || b.height < 1 || b.bottom > innerHeight || b.top < 0; });
        // The paints never run into the right pane, and the foot stays inside the panel.
        const pr = document.querySelector('.rw-store-paints').getBoundingClientRect(), dr = document.querySelector('.rw-store-dr').getBoundingClientRect();
        const fb = document.querySelector('.rw-store-dfoot').getBoundingClientRect();
        if (pr.width && pr.right > dr.left + 1) off.push('paints over the right pane');
        // An earned car: locked preview (no paints), the lock tag, and its goal with progress.
        const vis = (q) => { const e = document.querySelector(q); return !!e && e.getBoundingClientRect().height > 0; };
        if (['sunchaser', 'tidewinder', 'nightheron'].includes(car)) {
          if (!vis('.rw-store-earn')) off.push('goal and progress');
          if (car === 'sunchaser' && !/1 of 3/.test(document.querySelector('.rw-store-earn small').textContent)) off.push('Sunchaser progress 1 of 3');
          if (!vis('.rw-store-locktag')) off.push('lock tag');
          if (vis('.rw-store-paints') || vis('.rw-store-vid')) off.push('paints or video on an earned car');
          if (!document.querySelector('.rw-store-buy').disabled) off.push('BUY enabled on an earned car');
        }
        if (fb.bottom > dr.bottom + 1) off.push('foot below the panel');
        return { off, clipped, card: document.querySelector('.rw-store-item.rw-pick')?.dataset.item, bigFill: fill('canvas.rw-store-big'), bigSum: sum, picsDrawn: it.picsDrawn, car };
      }, [id, filled.toString()]);
      await page.screenshot({ path: `${out}/${w}x${h}-car-${String(i + 1).padStart(2, '0')}-${id}.jpg`, type: 'jpeg', quality: 82 });
      const buy = await page.evaluate(([car, p, f]) => {
        const g = window.__rw, rr = g.interiors.buyCar(car, p, f);
        const v = rr && rr.vehicle;
        const rec = v && g.garage ? g.garage.find((e) => e.vehicle === v) : null;
        return { result: rr && rr.result, color: rr && rr.color, spec: v ? v.spec.id : '', vcolor: v ? v.color : null, gcolor: rec ? rec.color : null };
      }, [id, paint, finish]);
      await page.evaluate(() => { const it = window.__rw.interiors; if (it.panel && it.panel.hideHowTo) it.panel.hideHowTo(); });
      const row = { size: `${w}x${h}`, id, paint, ...r, ...buy };
      report.cars.push(row);
      check(r.off.length === 0, `${w}x${h} ${id}: BUY, BACK and the status line on screen (${r.off.join(', ')})`);
      check(r.clipped.length === 0, `${w}x${h} ${id}: stats fit ${r.clipped.join(", ")}`);
      check(r.card === id && r.bigSum !== prevSum, `${w}x${h} ${id}: big picture is this car, not the one before (${r.card})`);
      check(r.bigFill < 0 || r.bigFill > 0.05, `${w}x${h} ${id}: big picture drawn (${r.bigFill.toFixed(3)})`);
      check(!buy.spec || (buy.spec === id && (buy.vcolor == null || buy.vcolor === buy.color)), `${w}x${h} ${id}: delivered car matches (${buy.spec} ${buy.vcolor} vs ${buy.color})`);
      check(!buy.spec || buy.gcolor == null || buy.gcolor === buy.color, `${w}x${h} ${id}: garage keeps the paint and finish (${buy.gcolor} vs ${buy.color})`);
      const earned = ['sunchaser', 'tidewinder', 'nightheron'].includes(id);
      check(earned ? !buy.spec : !!buy.spec, `${w}x${h} ${id}: ${earned ? 'earned car is not sold' : 'bought car is delivered'} (${buy.result})`);
      prevSum = r.bigSum;
    }
    // Repeated browsing: close, open and page through the cars three times; geometries and textures come back down.
    const mem = await page.evaluate(async (cars) => {
      const g = window.__rw, it = g.interiors, m = g.renderer.info.memory, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const at = [];
      for (let k = 0; k < 4; k++) {
        it.closePanel(); await wait(100);
        at.push([m.geometries, m.textures]);
        // Warm-up: every car's own model in before the count starts. On a slow runner a model can arrive
        // after the first pass (a stand-in drawn meanwhile), and its one-time load looked like a leak.
        if (k === 1) for (let i = 0; i < 300 && g.debug.modelsPending() > 0; i++) await wait(100);
        it.openPanel();
        for (const c of cars) { it.back(); it.pick(c); await wait(60); }
        it.back();
      }
      it.closePanel(); await wait(200);
      at.push([m.geometries, m.textures]);
      return at;
    }, ids.slice(0, 8));
    report.sizes[report.sizes.length - 1].memory = { before: mem0, closed: mem };
    // The first two passes load each car's model once (the shared model cache, kept for the street; the
    // second draws any model that came in late); from then on a pass must leave nothing behind.
    const [g1, t1] = mem[2], [gN, tN] = mem[mem.length - 1];
    check(gN <= g1 && tN <= t1, `${w}x${h}: repeated browsing frees its pictures (after warm-up: geometries ${g1} -> ${gN}, textures ${t1} -> ${tN})`);
    // The fuel gauge on the street (a stand-in reserve with the economy's view() shape), at four levels.
    await page.evaluate(() => { const g = window.__rw; g.interiors.closePanel(); g.interiors.leave(); });
    await page.waitForTimeout(600);
    const inCar = await page.evaluate(() => {
      const g = window.__rw, v = g.interiors.lastCar;
      if (v && !g.player.vehicle && g.enterVehicle) g.enterVehicle(v);
      return !!g.player.vehicle;
    });
    for (const pct of [82, 22, 7, 0]) {
      await page.evaluate((p) => {
        const g = window.__rw;
        const V = { percent: p, low: p <= 25, critical: p <= 10, empty: p <= 0, price: 0, affordable: true, video: { offered: false, left: 0, waitS: 0 }, can: { ready: p <= 0, waitS: 0, fill: 25 } };
        g.fuel = Object.assign(g.fuel || {}, { view: () => V });
      }, pct);
      // The gauge reads the view each drawn frame: wait for frames, not a fixed time (a CI runner on software GL draws one every few seconds).
      await page.waitForFunction((t) => { const e = document.querySelector('[data-role="fuel-gauge"] span'); return !!e && e.textContent === t; }, pct ? pct + '%' : 'EMPTY', { timeout: 20000 }).catch(() => {});
      const fg = await page.evaluate(() => { const e = document.querySelector('[data-role="fuel-gauge"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { shown: getComputedStyle(e).display !== 'none' && r.width > 0, text: e.querySelector('span').textContent, cls: e.className, r: [r.x, r.y, r.width, r.height].map(Math.round), cut: e.scrollWidth > e.clientWidth + 1 }; });
      if (inCar) check(!!fg && fg.shown && !fg.cut && fg.text === (pct ? pct + '%' : 'EMPTY'), `${w}x${h}: fuel gauge ${pct}% (${JSON.stringify(fg)})`);
      await page.screenshot({ path: `${out}/${w}x${h}-fuel-${pct}.jpg`, type: 'jpeg', quality: 82 });
    }
    check(inCar, `${w}x${h}: in a car for the fuel gauge`);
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
