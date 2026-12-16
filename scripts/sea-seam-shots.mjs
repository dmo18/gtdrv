// Repro for the straight sea seam (v0.58 horizon review): a speedboat held at
// (5450, -124) off South Beach at 13:00, the chase camera at four headings.
// At heading 0.55 a hard seam runs from the boat to the horizon (one side
// draws like the far plane alone, the other like the near patch alone); at
// 1.3 and -0.4 there is none. Not the near/far depth offset and not the near
// patch's rim tone (both tried, no change). Next suspect: the shore distance
// window (water.js createShoreMap) and its refill after a jump.
//   node scripts/sea-seam-shots.mjs /tmp/seam   -> /tmp/seam-h0.png ... h3
import { buildGame, serve } from './build.mjs';
import { chromium } from 'playwright';
const out = process.argv[2];
await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=south-beach`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 180000 });
await page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });
for (const [name, hour, , hd] of [['h0', 13, '', 0.55], ['h1', 13, '', 1.3], ['h2', 13, '', -0.4], ['h3', 13, '', 2.2]]) {
  await page.evaluate(([hour, hd]) => {
    const g = window.__rw; g.loop.stop();
    if (g.daynight && g.daynight.setHour) g.daynight.setHour(hour);
    let v = g.player.vehicle;
    if (!v || v.kind !== 'boat') {
      if (v) { v.driver = null; g.player.vehicle = null; g.setPlayerMode('foot'); }
      v = g.debug.spawnBoat('speedboat', 5450, -124, 0.55);
      g.enterVehicle(v);
    }
    for (let k = 0; k < 120; k++) { g.step(1 / 60); v.x = v.px = 5450; v.z = v.pz = -124; v.heading = v.pheading = hd; v.vx = v.vz = 0; if (k % 10 === 0) g.draw(1, 1 / 6); }
    g.draw(1, 1 / 60);
  }, [hour, hd]);
  await page.screenshot({ path: `${out}-${name}.png` });
}
await browser.close(); process.exit(0);
