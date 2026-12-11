// The Ocean Drive lamp by 10th Street (QA report 0.48.2, PJ-REG-03): the
// convertible driven over the beach-side curb into the green lamp, slow
// (the lamp stands) and fast (it breaks), with chase-view frames after the
// hit. Prints how many frames the broken lamp stayed drawn.
// node scripts/qa-0482-lamp.mjs [--out dir] [--dist dir] [--no-build] [--tag name]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const shots = path.resolve(opt('--out', path.join(here, '..', 'dist', 'qa-0482')));
const dist = path.resolve(opt('--dist', path.join(here, '..', 'dist', 'qa-0482-build')));
const tag = opt('--tag', 'after');
fs.mkdirSync(shots, { recursive: true });
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!args.includes('--no-build')) await buildGame({ outDir: dist });
const srv = await serve(0, dist);
const base = `http://127.0.0.1:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  const ctx = await br.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
  await pg.goto(`${base}?autostart&map=south-beach`);
  await pg.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
  await pg.waitForFunction(() => !window.__rw.fleet || window.__rw.fleet.ready, null, { timeout: 240000 });
  for (const [name, mps, side] of [['slow', 5, 0], ['glance', 6, 1], ['fast', 13, 0]]) {
    const r = await pg.evaluate(([mps, side]) => {
      const g = window.__rw;
      g.loop.stop();
      if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
      // The beach-side lamp nearest Ocean Drive at 10th Street.
      let lamp = null, bd = 1e9;
      for (const p of g.city.props) { if (p.type !== 'lamp' || p.kit !== 'oceandrive') continue; const d = Math.hypot(p.x - 4943, p.z + 29); if (d < bd) { bd = d; lamp = p; } }
      if (!lamp) return { err: 'no lamp' };
      if (!g.player.vehicle) return { err: 'no car' };
      const v = g.player.vehicle;
      // On Ocean Drive south of 10th Street (the teleport's road spot), then left over the beach-side curb into the lamp.
      g.teleportPlayer(lamp.x - 6, lamp.z - 15);
      const src = g.__src || (g.__src = g.input.addSource({ steer: 0, throttle: 0, brake: 0 }));
      src.throttle = 0; src.brake = 0;
      for (let i = 0; i < 20; i++) { g.step(1 / 60); g.draw(1, 1 / 60); }
      const hd = Math.atan2(lamp.z - v.z, lamp.x - v.x) + (side ? 0.25 : 0);
      if (side) { v.x = v.px = lamp.x - Math.cos(hd) * 14 - Math.sin(hd) * 0.9; v.z = v.pz = lamp.z - Math.sin(hd) * 14 + Math.cos(hd) * 0.9; }
      v.heading = v.pheading = hd;
      v.vx = Math.cos(hd) * mps; v.vz = Math.sin(hd) * mps; v.speed = mps; v.yawRate = 0;
      const st = g.cityMesh && g.cityMesh.userData && g.cityMesh.userData.stream;
      const out = { lamp: [lamp.x, lamp.z], hitFrame: -1, broken: false, drawnFrames: -1, minGap: 99, speedAfter: 0 };

      const gap = () => {
        const c = Math.cos(v.heading), s = Math.sin(v.heading);
        const dx = lamp.x - v.x, dz = lamp.z - v.z;
        const lx = dx * c + dz * s, lz = -dx * s + dz * c;
        const hl = (v.spec && v.spec.length ? v.spec.length : 4.4) / 2, hw = (v.spec && v.spec.width ? v.spec.width : 1.9) / 2;
        const ox = Math.max(Math.abs(lx) - hl, 0), oz = Math.max(Math.abs(lz) - hw, 0);
        if (ox === 0 && oz === 0) return -Math.min(hl - Math.abs(lx), hw - Math.abs(lz));
        return Math.hypot(ox, oz);
      };
      const built0 = st ? st.stats.built : 0;
      let brokeAt = -1;
      for (let f = 0; f < 150; f++) {
        src.throttle = out.hitFrame < 0 ? (mps > 8 ? 1 : 0.5) : 0; src.brake = out.hitFrame >= 0 ? 1 : 0;
        g.step(1 / 60); g.draw(1, 1 / 60);
        const gp = gap();
        if (gp < out.minGap) out.minGap = +gp.toFixed(2);
        if (out.hitFrame < 0 && gp < 0.3) out.hitFrame = f;
        const br = !!(g.city.propBroken && g.city.propBroken(lamp.x, lamp.z));
        if (br && brokeAt < 0) brokeAt = f;
        if (brokeAt >= 0 && out.drawnFrames < 0 && st && st.stats.built > built0) out.drawnFrames = f - brokeAt;
        if (f === (out.hitFrame >= 0 ? out.hitFrame + 6 : 999)) { out.speedAt6 = +v.speed.toFixed(1); window.__shotNow = true; break; }
      }
      out.broken = brokeAt >= 0;
      out.brokeAt = brokeAt;
      return out;
    }, [mps, side]);
    console.log(tag, name, JSON.stringify(r));
    await pg.waitForTimeout(300);
    await pg.screenshot({ path: path.join(shots, `${tag}-lamp-${name}-1.png`), timeout: 120000 });
    const r2 = await pg.evaluate(() => {
      const g = window.__rw;
      for (let i = 0; i < 20; i++) { g.step(1 / 60); g.draw(1, 1 / 60); }
      const st = g.cityMesh && g.cityMesh.userData && g.cityMesh.userData.stream;
      return { built: st ? st.stats.built : -1 };
    });
    console.log(tag, name, 'later', JSON.stringify(r2));
    await pg.screenshot({ path: path.join(shots, `${tag}-lamp-${name}-2.png`), timeout: 120000 });
  }
} finally {
  await br.close();
  srv.close();
}
if (failed) process.exit(1);
