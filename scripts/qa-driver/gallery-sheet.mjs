// The approval sheet of the graphics acceptance gate (campaign 3 section 14):
// two builds' galleries (run.mjs --probes=gallery) side by side, one row per
// view, with the cost table on top. One JPEG for the owner's review and a
// Markdown table for the handoff.
//   node scripts/qa-driver/gallery-sheet.mjs <dirA> <dirB> <out.jpg> [labelA] [labelB]
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const [dirA, dirB, outJpg, labelA = 'Production', labelB = 'Proposed'] = process.argv.slice(2);
if (!dirA || !dirB || !outJpg) { console.error('usage: gallery-sheet.mjs <dirA> <dirB> <out.jpg> [labelA] [labelB]'); process.exit(2); }
const { chromium } = createRequire(import.meta.url)('playwright');
const load = async (d) => JSON.parse(await readFile(join(d, 'gallery.json'), 'utf8'));
const A = await load(dirA), B = await load(dirB);
const ORDER = ['drive', 'firstperson', 'front3q', 'rear3q', 'side', 'front', 'rear', 'medium', 'sunset-front3q', 'top'];
const TITLE = { drive: 'Third-person driving', firstperson: 'First person (Cockpit)', front3q: 'Front three-quarter', rear3q: 'Rear three-quarter', side: 'Side', front: 'Front', rear: 'Rear', medium: 'Medium distance (30 m)', 'sunset-front3q': 'Sunset, front three-quarter', top: 'Top down' };
const img = async (g, name) => { const s = g.shots.find((x) => x.name === name); return s ? 'data:image/jpeg;base64,' + (await readFile(s.file)).toString('base64') : null; };

const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : n ?? '-');
const rows = [
  ['Model', A.spec, B.spec],
  ['Authored model drawn', A.cost?.authored, B.cost?.authored],
  ['Car triangles (as drawn)', fmt(A.cost?.triangles), fmt(B.cost?.triangles)],
  ['Car meshes (draw calls)', A.cost?.meshes, B.cost?.meshes],
  ['Car materials', A.cost?.materials, B.cost?.materials],
  ['Spec size L x W x H m', A.cost && `${A.cost.length} x ${A.cost.width} x ${A.cost.height}`, B.cost && `${B.cost.length} x ${B.cost.width} x ${B.cost.height}`],
  ['Frame on Low: calls / triangles', A.frame?.low && `${A.frame.low.calls} / ${fmt(A.frame.low.triangles)}`, B.frame?.low && `${B.frame.low.calls} / ${fmt(B.frame.low.triangles)}`],
  ['Frame on Normal: calls / triangles', A.frame?.normal && `${A.frame.normal.calls} / ${fmt(A.frame.normal.triangles)}`, B.frame?.normal && `${B.frame.normal.calls} / ${fmt(B.frame.normal.triangles)}`],
  ['Audit issues (parts out of the car box, see-through, roof glass, wheels)', (A.audit?.issues || []).map((x) => x.detail).join('; ') || 'none', (B.audit?.issues || []).map((x) => x.detail).join('; ') || 'none'],
];
const md = [`| | ${labelA} | ${labelB} |`, '|---|---|---|', ...rows.map((r) => `| ${r[0]} | ${r[1] ?? '-'} | ${r[2] ?? '-'} |`)].join('\n');
await writeFile(outJpg.replace(/\.jpg$/, '.md'), md + '\n\nRenderer: SwiftShader (software, headless Chromium), 844x390. Not an Android device.\n');

const cells = [];
for (const name of ORDER) {
  const a = await img(A, name), b = await img(B, name);
  if (!a && !b) continue;
  cells.push(`<h2>${TITLE[name] || name}</h2><div class=row><figure>${a ? `<img src="${a}">` : '<p>missing</p>'}<figcaption>${labelA}</figcaption></figure><figure>${b ? `<img src="${b}">` : '<p>missing</p>'}<figcaption>${labelB}</figcaption></figure></div>`);
}
const esc = (x) => String(x ?? '-').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const table = `<table><tr><th></th><th>${esc(labelA)}</th><th>${esc(labelB)}</th></tr>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</table>`;
const html = `<style>body{margin:12px;background:#1d1230;color:#fff;font:15px sans-serif}h1{color:#ffd166;margin:4px 0}h2{color:#3dd6c6;margin:14px 0 4px;font-size:17px}.row{display:grid;grid-template-columns:1fr 1fr;gap:8px}figure{margin:0}img{width:100%;display:block;border:1px solid #555}figcaption{color:#ff8c69}table{border-collapse:collapse;margin:8px 0}td,th{border:1px solid #555;padding:3px 8px;text-align:left;vertical-align:top}</style><h1>${esc(A.spec)}: ${esc(labelA)} vs ${esc(labelB)}</h1>${table}${cells.join('')}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.setContent(html);
await page.screenshot({ path: outJpg, type: 'jpeg', quality: 80, fullPage: true });
await browser.close();
console.log(md);
