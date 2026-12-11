// HUD size pass (0.49.0): the A1 parking stage on Ocean Drive with the More
// fan closed and open, at phone sizes, plus the share of the screen under
// painted HUD and a list of the visible texts (to catch a hint shown twice).
// node scripts/hud-size-shots.mjs [--out dir] [--no-build] [--sizes 568x320,844x390] [--tag after] [--size normal]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const shots = path.resolve(opt('--out', path.join(here, '..', 'dist', 'hud-size')));
const dist = path.resolve(opt('--dist', path.join(here, '..', 'dist', 'hud-size-build')));
const tag = opt('--tag', 'after');
const hudSize = opt('--size', '');
const sizes = (opt('--sizes', '568x320,844x390')).split(',').map((s) => s.split('x').map(Number));
fs.mkdirSync(shots, { recursive: true });
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!args.includes('--no-build')) await buildGame({ outDir: dist });
const srv = await serve(0, dist);
const base = `http://127.0.0.1:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
const name = (n, w, h) => path.join(shots, `${tag}${hudSize ? '-' + hudSize : ''}-${n}-${w}x${h}.png`);
// Painted HUD share and visible texts (same painted rule as scripts/hud-cover.mjs).
const measure = () => {
  const root = document.getElementById('ui') || document.body;
  const grid = new Uint8Array(innerWidth * innerHeight);
  const a = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return 0; const p = m[1].split(',').map(Number); return p.length > 3 ? p[3] : 1; };
  const texts = [];
  for (const e of root.querySelectorAll('*')) {
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) continue;
    let hidden = false;
    for (let p = e; p && p !== root; p = p.parentElement) { const s = getComputedStyle(p); if (Number(s.opacity) < 0.05 || s.visibility === 'hidden') { hidden = true; break; } }
    if (hidden) continue;
    let painted = e.tagName === 'CANVAS' || e.tagName === 'svg' || e.tagName === 'IMG';
    if (!painted && (a(cs.backgroundColor) > 0.04 || (cs.backgroundImage && cs.backgroundImage !== 'none'))) painted = true;
    if (!painted && parseFloat(cs.borderTopWidth) > 0 && a(cs.borderTopColor) > 0.04 && cs.borderTopStyle !== 'none') painted = true;
    let own = '';
    for (const n of e.childNodes) if (n.nodeType === 3 && n.nodeValue.trim()) own += n.nodeValue.trim();
    if (own) { painted = true; texts.push(own); }
    if (!painted) continue;
    const x0 = Math.max(0, Math.floor(r.left)), x1 = Math.min(innerWidth, Math.ceil(r.right));
    const y0 = Math.max(0, Math.floor(r.top)), y1 = Math.min(innerHeight, Math.ceil(r.bottom));
    for (let y = y0; y < y1; y++) grid.fill(1, y * innerWidth + x0, y * innerWidth + x1);
  }
  let n = 0;
  for (let i = 0; i < grid.length; i++) n += grid[i];
  // The middle band the driver looks through: 30 to 70 percent wide, 25 to 75 percent high.
  let c = 0, ct = 0;
  for (let y = Math.floor(innerHeight * 0.25); y < innerHeight * 0.75; y++) for (let x = Math.floor(innerWidth * 0.3); x < innerWidth * 0.7; x++) { ct++; c += grid[y * innerWidth + x]; }
  return { cover: Math.round(n / grid.length * 1000) / 10, center: Math.round(c / ct * 1000) / 10, texts };
};
// Sizes on screen (0.49.2): each visible control's drawn face and hit box (CSS px, about dp on a phone)
// and each visible text's drawn font size (its computed size times the zoom it is drawn at).
const audit = () => {
  const root = document.getElementById('ui') || document.body;
  const vis = (e) => { for (let p = e; p && p !== root; p = p.parentElement) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false; } return true; };
  const btns = [];
  for (const b of root.querySelectorAll('.rw-touch .rw-btn')) {
    const r = b.getBoundingClientRect();
    if (r.width < 2 || !vis(b) || getComputedStyle(b).pointerEvents === 'none') continue;
    const z = b.currentCSSZoom || 1;
    const bs = getComputedStyle(b, '::before');
    let hw = r.width, hh = r.height;
    if (bs.content && bs.content !== 'none' && bs.position === 'absolute') {
      hw = r.width - (parseFloat(bs.left) + parseFloat(bs.right)) * z;
      hh = r.height - (parseFloat(bs.top) + parseFloat(bs.bottom)) * z;
    }
    const name = (b.dataset.action || b.className.split(' ').find((c) => /^rw-(a-|slot-)?[a-z]+$/.test(c) && c !== 'rw-btn') || '?');
    btns.push([name, Math.round(Math.min(r.width, r.height)), Math.round(Math.min(hw, hh))]);
  }
  const texts = [];
  for (const e of root.querySelectorAll('*')) {
    let own = '';
    for (const n of e.childNodes) if (n.nodeType === 3 && n.nodeValue.trim()) own += n.nodeValue.trim();
    if (!own) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || !vis(e)) continue;
    const px = parseFloat(getComputedStyle(e).fontSize) * (e.currentCSSZoom || 1);
    texts.push([own.slice(0, 24), Math.round(px * 10) / 10]);
  }
  btns.sort((a, b) => a[2] - b[2]);
  texts.sort((a, b) => a[1] - b[1]);
  return { btns, texts };
};
try {
  for (const [w, h] of sizes) {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
    const cdp = await ctx.newCDPSession(pg);
    const tapAt = async (x, y) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const tap = async (sel) => {
      const r = await pg.evaluate((q) => { const e = [...document.querySelectorAll(q)].find((n) => n.getBoundingClientRect().width > 0); if (!e) return null; const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, sel);
      if (r) await tapAt(r[0], r[1]);
      return !!r;
    };
    await pg.goto(`${base}?map=south-beach`);
    await pg.waitForFunction(() => window.__rw && document.getElementById('play') && !document.getElementById('play').disabled, null, { timeout: 150000 });
    await pg.waitForTimeout(800);
    await tap('#play');
    await pg.waitForFunction(() => window.__rw.loop.running && window.__rw.introReel && (window.__rw.introReel.active || window.__rw.story.active), null, { timeout: 150000 });
    await pg.evaluate((sz) => {
      const g = window.__rw;
      g.loop.stop();
      if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
      if (sz) { g.progress.settings.hudSize = sz; g.economy.applySettings(); }
      g.__gas = g.input.addSource({ steer: 0, throttle: 0, brake: 0 });
      g.__tick = (n) => { for (let i = 0; i < n; i++) { if (g.touch && g.touch.update) g.touch.update(1 / 60); g.step(1 / 60); if (g.hud.tick) g.hud.tick(1 / 60); } g.draw(1, 1 / 60); };
      g.__tick(60 * 3);
      g.__gas.throttle = 0.6; g.__tick(150); g.__gas.throttle = 0.3;
      for (let k = 0; k < 8 && g.story.active && !/park/i.test((g.story.stage && g.story.stage.text) || ''); k++) { g.story.skip(); g.__tick(2); }
      g.__tick(40);
    }, hudSize);
    await pg.waitForTimeout(200);
    const m1 = await pg.evaluate(measure);
    console.log(tag, `${w}x${h}`, 'drive', JSON.stringify(m1));
    await pg.screenshot({ path: name('drive', w, h) });
    if (args.includes('--audit')) console.log(tag, `${w}x${h}`, 'audit', JSON.stringify(await pg.evaluate(audit)));
    await tap('.rw-more');
    await pg.evaluate(() => window.__rw.__tick(12));
    await pg.waitForTimeout(400);
    const m2 = await pg.evaluate(measure);
    console.log(tag, `${w}x${h}`, 'fan', JSON.stringify({ cover: m2.cover, center: m2.center }));
    await pg.screenshot({ path: name('fan', w, h) });
    if (args.includes('--audit')) console.log(tag, `${w}x${h}`, 'fan audit', JSON.stringify((await pg.evaluate(audit)).btns));
    await ctx.close();
  }
} finally {
  await br.close();
  srv.close();
}
if (failed) process.exit(1);
