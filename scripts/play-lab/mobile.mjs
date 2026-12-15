import { chromium, devices } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { buildGame, serve } from '../build.mjs';
import { graphicsRun } from './graphics.mjs';

const duration = Number(process.env.PLAY_LAB_SECONDS || 300);
if (!Number.isInteger(duration) || duration < 15 || duration > 300) {
  throw new Error('PLAY_LAB_SECONDS must be between 15 and 300');
}
const dir = 'play-lab-results';
await mkdir(dir, { recursive: true });
const report = { commit: process.env.GITHUB_SHA, duration, checks: {}, failures: [], samples: [] };
const check = (ok, label) => {
  report.checks[label] = Boolean(ok);
  if (!ok && !report.failures.includes(label)) report.failures.push(label);
};

let browser, server;
try {
  await buildGame();
  server = await serve(0);
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ ...devices['Pixel 7 landscape'], viewport: { width: 920, height: 366 }, deviceScaleFactor: 2.44 });
  page.on('pageerror', error => check(false, error.message));
  const url = 'http://127.0.0.1:' + server.address().port;
  await page.goto(url, { waitUntil: 'commit' });
  await page.waitForFunction(() => {
    const play = document.querySelector('#play');
    return window.__rw && play && !play.disabled;
  }, null, { timeout: 120000 });
  const snapshot = () => page.evaluate(() => {
    const g = window.__rw, s = g.cityMesh.userData.stream.stats;
    const car = g.player.vehicle;
    return { atMs: performance.now(), titleMs: window.__rwStartMs, playTapMs: g.playTapMs,
      shaderMs: g.graphics.warmAt, drawn: g.drawn, x: car?.x, z: car?.z,
      built: s.built, dropped: s.dropped, busy: !!s.busy,
      pending: s.roadPending, behind: s.behind, tier: g.graphics.tierNow(),
      performance: g.flight.summary(20) };
  });
  report.title = await snapshot();
  await page.locator('#play').tap({ timeout: 30000 });
  await page.waitForFunction(() => {
    const g = window.__rw;
    return g.player.vehicle && !g.titleCam.active && g.loop.running;
  }, null, { timeout: 60000 });
  report.play = await snapshot();
  check(report.play.dropped - report.title.dropped < 30, 'startup avoids repeated tile eviction');
  // Exercise live controls in a fresh session before the isolated streaming probe.
  await page.keyboard.down('ArrowUp');
  const start = Date.now();
  while (Date.now() - start < duration * 1000) {
    const remaining = duration * 1000 - (Date.now() - start);
    await new Promise(resolve => setTimeout(resolve, Math.min(20000, remaining)));
    report.samples.push(await snapshot());
  }
  await page.keyboard.up('ArrowUp');
  const end = report.samples.at(-1);
  check(end.drawn > report.play.drawn, 'live simulation continued drawing');
  check(report.samples.some(s => Math.hypot(s.x - report.play.x, s.z - report.play.z) > 8), 'accelerator moved the car');
  report.session = await page.evaluate(() => window.__rw.flight.report());
  // The benchmark uses the production streamer with a repeatable route.
  await graphicsRun(page, check);
  if (report.failures.length) await page.screenshot({ path: dir + '/failure.png', timeout: 15000 }).catch(() => {});
} catch (error) {
  check(false, error.message);
} finally {
  await browser?.close();
  server?.close();
  await writeFile(dir + '/report.json', JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify({ checks: report.checks, samples: report.samples.length, failures: report.failures }));
if (report.failures.length) process.exitCode = 1;
