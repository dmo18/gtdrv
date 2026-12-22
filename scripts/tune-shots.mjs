// Pictures and fit checks of the Tuning screen (systems/tuning.js, ui/tuning.js)
// in the built game at phone sizes: every pane fits without scrolling, every
// button is at least 48 px, every text 16 px, nothing spills off the screen.
// Writes shots/tune-*.png. Usage: node scripts/tune-shots.mjs [--sizes 640x360,915x412] [--no-build] (exits non-zero on a failed check).
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const si = process.argv.indexOf('--sizes');
const sizes = (si > 0 ? process.argv[si + 1] : '640x360,740x360,915x412,568x320,690x280').split(',').map((s) => s.split('x').map(Number));
if (!process.argv.includes('--no-build')) await buildGame();
const server = await serve(0);
const port = server.address().port;
await mkdir('shots', { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failed = true; };
try {
  for (const [w, h] of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${port}/?autostart`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
    await page.waitForTimeout(1200);
    const inCar = await page.evaluate(() => {
      const g = window.__rw;
      if (!g.player.vehicle) {
        const v = g.vehicles.find((c) => c.kind === 'car' && !c.driver && !c.spec.service && Math.hypot(c.x - g.player.x, c.z - g.player.z) < 80);
        if (v) g.enterVehicle(v);
      }
      return !!g.player.vehicle;
    });
    check(inCar, `${w}x${h}: in a car`);
    for (const [part, draft] of [['engine', 3], ['spoiler', 3], ['paint', null], ['bumper', 2], ['susp', 5], ['wheels', null], ['code', null]]) {
      const r = await page.evaluate(([part, draft]) => {
        const g = window.__rw;
        if (!g.tuning.isOpen) g.tuning.open('garage');
        g.tuning.pick(part);
        if (draft != null) g.tuning.setDraft(draft);
        const el = document.querySelector('.rw-tune');
        const out = { open: !!el && getComputedStyle(el).display !== 'none', panes: [], small: [], off: [] };
        for (const p of el.querySelectorAll('.rw-tune-pane')) out.panes.push({ sh: p.scrollHeight, ch: p.clientHeight });
        for (const b of el.querySelectorAll('button, input')) {
          // A list that a finger can scroll: its buttons count where they stop when scrolled to.
          const list = b.closest('.rw-tune-grid, .rw-tune-opts, .rw-tune-sw');
          if (list && getComputedStyle(list).overflowY === 'auto') b.scrollIntoView({ block: 'nearest' });
          const q = b.getBoundingClientRect();
          if (q.width === 0) continue;
          if (q.height < 47.5 || q.width < 47.5) out.small.push(b.textContent + ' ' + Math.round(q.width) + 'x' + Math.round(q.height));
          if (q.bottom > innerHeight + 0.5 || q.right > innerWidth + 0.5 || q.top < -0.5) out.off.push(b.textContent);
        }
        for (const l of el.querySelectorAll('.rw-tune-grid, .rw-tune-opts, .rw-tune-sw')) l.scrollTop = 0;
        const texty = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        out.fonts = [...el.querySelectorAll('*')].filter((e) => texty(e) && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.tagName + ':' + e.textContent);
        out.clipped = [...el.querySelectorAll('.rw-tune-part b, .rw-tune-figs span')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
        return out;
      }, [part, draft]);
      check(r.open, `${w}x${h} ${part}: open`);
      for (const p of r.panes) check(p.sh <= p.ch + 1, `${w}x${h} ${part}: pane fits (${p.sh} of ${p.ch})`);
      check(!r.small.length, `${w}x${h} ${part}: buttons 48 px (${r.small.join(', ')})`);
      check(!r.off.length, `${w}x${h} ${part}: on screen (${r.off.join(', ')})`);
      check(!r.fonts.length, `${w}x${h} ${part}: text 16 px (${r.fonts.join(', ')})`);
      check(!r.clipped.length, `${w}x${h} ${part}: names not cut (${r.clipped.join(', ')})`);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `shots/tune-${w}x${h}-${part}.png` });
    }
    // Look codes with real taps and keys: type a code made on another car (a wing not bought, chrome not earned), load the rest.
    const made = await page.evaluate(async () => {
      const g = window.__rw, id = g.tuning.view().specId;
      g.progress.loop.looks[id] = { paint: 9, finish: 5, wheels: 3, tint: 2, decal: 1 };
      g.progress.loop.tunes[id] = { lv: {}, top: {}, spoiler: 2, bumper: 0, kitOwn: 4 };
      g.tuning.pick('code');
      const code = g.tuning.view().detail.code;
      delete g.progress.loop.looks[id];
      delete g.progress.loop.tunes[id];
      g.tuning.pick('engine');
      g.tuning.pick('code');
      return code;
    });
    await page.tap('[data-role="tune-code-in"]');
    await page.keyboard.type(made.toLowerCase());
    await page.waitForTimeout(400);
    const typed = await page.evaluate(() => {
      const g = window.__rw, d = g.tuning.view().detail, m = document.querySelector('.rw-tune-code .rw-tune-msg');
      return { open: g.tuning.isOpen, on: d.action.enabled, msg: m.textContent, focus: document.activeElement.dataset.role, saved: g.custom.lookFor(g.tuning.view().specId).paint, seen: m.clientHeight, of: m.scrollHeight };
    });
    check(typed.open && typed.on && typed.focus === 'tune-code-in' && typed.saved === -1 && /Chrome/.test(typed.msg) && /Wing/.test(typed.msg) && typed.seen >= 20, `${w}x${h} code: typed, previewed, not saved (${JSON.stringify(typed)})`);
    await page.screenshot({ path: `shots/tune-${w}x${h}-code-typed.png` });
    // The phone's keyboard may take most of the height: the box being typed in stays on what is left.
    await page.setViewportSize({ width: w, height: 150 });
    const kb = await page.evaluate(() => { const q = document.querySelector('[data-role="tune-code-in"]').getBoundingClientRect(); return { top: Math.round(q.top), bottom: Math.round(q.bottom), focus: document.activeElement.dataset.role }; });
    check(kb.top >= 0 && kb.bottom <= 150 && kb.focus === 'tune-code-in', `${w}x${h} code: the box stays above the keyboard (${JSON.stringify(kb)})`);
    await page.setViewportSize({ width: w, height: h });
    await page.tap('[data-role="tune-action"]');
    const loaded = await page.evaluate(() => { const g = window.__rw, id = g.tuning.view().specId; return { look: g.custom.lookFor(id), wing: g.tuning.tuneFor(id).spoiler, msg: document.querySelector('.rw-tune-code .rw-tune-msg').textContent }; });
    check(loaded.look.paint === 9 && loaded.look.wheels === 3 && loaded.look.finish === 0 && loaded.wing === 0, `${w}x${h} code: loads what is open, not the chrome or the wing (${JSON.stringify(loaded)})`);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `shots/tune-${w}x${h}-code-loaded.png` });
    await page.evaluate(() => window.__rw.tuning.close());
    if (w === 915) {
      // The showroom counter: on foot inside Coral Motors, the store panel's Tune button opens the screen for the car driven here.
      const s = await page.evaluate(() => {
        const g = window.__rw, it = g.interiors;
        const v = g.player.vehicle;
        if (v) { v.speed = v.vx = v.vz = 0; g.exitVehicle(); }
        if (!it || !it.enter('showroom')) return { entered: false };
        it.openPanel();
        const b = document.querySelector('[data-role="store-tune"]');
        const shown = !!b && getComputedStyle(b).display !== 'none';
        if (b) b.click();
        return { entered: true, shown, open: g.tuning.isOpen, car: g.tuning.view && g.tuning.isOpen ? g.tuning.view().car : '' };
      });
      check(s.entered && s.shown && s.open, `showroom: Tune opens the screen (${JSON.stringify(s)})`);
      await page.evaluate(() => { const g = window.__rw; g.tuning.pick('spoiler'); g.tuning.setDraft(2); });
      await page.waitForTimeout(400);
      await page.screenshot({ path: 'shots/tune-showroom.png' });
      await page.evaluate(() => window.__rw.tuning.close());
    }
    check(!errors.length, `${w}x${h}: no errors (${errors.join('; ')})`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
