// Make the controlled previous-version save for the Play Lab's upgrade check.
// Run against a build of the v0.57.0 tag (the live release), never edited:
//   git worktree add /tmp/v057 v0.57.0 && (cd /tmp/v057 && npm ci && node scripts/build.mjs)
//   node scripts/play-lab/v057-fixture.mjs /tmp/v057/dist
// It plays a short deterministic session through the game's own systems
// (drive, earn, buy one car where the build sells it), lets the game save
// itself, and writes every saved key to fixtures/save-v0.57.0.json.
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { serve } from '../build.mjs';

const dist = process.argv[2];
if (!dist) throw new Error('usage: v057-fixture.mjs <v0.57.0 dist dir>');
const server = await serve(0, dist);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.player.vehicle, null, { timeout: 180000 });
  const played = await page.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    g.input.press('ArrowUp');
    for (let i = 0; i < 900; i++) g.step(1 / 60);
    g.input.release('ArrowUp');
    for (let i = 0; i < 240; i++) g.step(1 / 60);
    if (g.score && g.score.add) g.score.add(40000, 'Lab fixture', g.player.x, g.player.z, true);
    for (let i = 0; i < 120; i++) g.step(1 / 60);
    // v0.57 sells by key: one weapon, one car and one outfit.
    const bought = [];
    for (const key of ['weapon-pistol', 'car-compact', 'outfit-beach']) {
      if (g.wallet && g.wallet.buy && g.wallet.buy(key) === 'ok') bought.push(key);
    }
    if (g.economy && g.economy.save) g.economy.save();
    document.dispatchEvent(new Event('visibilitychange'));
    dispatchEvent(new Event('pagehide'));
    const keys = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith('rustwater')) keys[k] = localStorage.getItem(k);
    }
    const save = JSON.parse(keys['rustwater.save.v1'] || '{}');
    return { keys, bought, x: g.player.x, z: g.player.z, summary: {
      version: save.version, scoreTotal: save.score && save.score.total, wallet: save.wallet } };
  });
  const commit = execFileSync('git', ['-C', dist + '/..', 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  await writeFile(new URL('./fixtures/save-v0.57.0.json', import.meta.url), JSON.stringify({
    source: { tag: 'v0.57.0', commit, script: 'scripts/play-lab/v057-fixture.mjs' },
    player: { x: played.x, z: played.z }, bought: played.bought, summary: played.summary, storage: played.keys,
  }, null, 2) + '\n');
  console.log(JSON.stringify({ bought: played.bought, summary: played.summary, keys: Object.keys(played.keys) }));
} finally {
  await browser.close();
  server.close();
}
