// Quick studio picture of a panel-kit design (no game, about 15 s):
//   node scripts/panel-kit/studio.mjs fieldhand [--views f3q,r3q,side,front,rear,top,closef,closer] [--paint d9803a] [--out file.png]
// For shaping only. The evidence for D is the matched game pictures.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const id = process.argv[2];
const D = await import(pathToFileURL(resolve('scripts/panel-kit/designs', id + '.mjs')).href);
const model = D.build(), L = D.SIZE;
const VIEWS = {
  f3q: { p: [5.4, 1.9, 4.3], t: [0.1, 0.8, 0], fov: 34 }, r3q: { p: [-5.4, 2.2, 4.3], t: [-0.1, 0.8, 0], fov: 34 },
  side: { p: [0, 1.4, 10], t: [0, 0.9, 0], fov: 27 }, front: { p: [9, 1.5, 0], t: [0, 0.9, 0], fov: 20 }, rear: { p: [-9, 1.7, 0], t: [0, 0.9, 0], fov: 20 },
  top: { p: [-3, 7, 3.5], t: [0, 0.8, 0], fov: 36 }, chase: { p: [-7.4, 2.9, 0], t: [2, 0.9, 0], fov: 40 },
  closef: { p: [4.4, 1.35, 1.9], t: [2.1, 0.8, 0.35], fov: 34 }, closer: { p: [-4.6, 1.6, 1.9], t: [-2.2, 0.9, 0.35], fov: 34 },
  closes: { p: [1.2, 1.5, 3.6], t: [0.9, 0.95, 0.9], fov: 40 }, low: { p: [4.5, 0.6, 3], t: [0.6, 0.7, 0], fov: 38 },
};
const names = arg('views', 'f3q,r3q,side,closef,front,rear').split(',');
const js = (await build({ entryPoints: [resolve('scripts/panel-kit/studio-entry.js')], bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('page error', e.message));
await page.addScriptTag({ content: js });
const url = await page.evaluate(([m, l, v, w, h, c, p]) => { window.__studio(m, l, v, w, h, c, p); return document.querySelector('canvas').toDataURL('image/jpeg', 0.92); },
  [model, L, names.map((n) => VIEWS[n]), Number(arg('w', 860)), Number(arg('h', 480)), Number(arg('cols', 2)), '#' + arg('paint', 'd9803a')]);
await browser.close();
const out = arg('out', `build/panel-kit/${id}-studio.jpg`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
const n = Object.fromEntries(Object.entries(model).map(([k, v]) => [k, v.cls.length / 3]));
console.log(out, JSON.stringify(n), 'total', n.body + n.glass + n.lamps + 4 * n.wheel);
