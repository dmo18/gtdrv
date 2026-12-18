// People Lab: renders pedestrian and player looks in a studio (line-up near
// and far, face close-ups, social clips) and prints triangles per body.
//   node scripts/people-lab/run.mjs [--v2] [--out=DIR] [--size=WxH] [--query=k=v&..] [shot ...]
// Pictures go to dist/people-lab/<shot>.png (and DIR when given).
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const opt = (k) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : undefined; };
const [CW, CH] = (opt('size') || '1600x900').split('x').map(Number);
const copyTo = opt('out');
const extra = opt('query') || '';
const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const out = join(root, 'dist', 'people-lab');
await mkdir(out, { recursive: true });
await build({
  entryPoints: [join(root, 'scripts', 'people-lab', 'entry.js')],
  bundle: true, format: 'esm', target: 'es2020', outfile: join(out, 'harness.js'), logLevel: 'warning',
});
await writeFile(join(out, 'index.html'), '<!doctype html><html><body style="margin:0;background:#000"><canvas id="c"></canvas><script type="module" src="harness.js"></script></body></html>');
const server = createServer(async (req, res) => {
  const name = new URL(req.url, 'http://x').pathname.endsWith('/harness.js') ? 'harness.js' : 'index.html';
  res.writeHead(200, { 'content-type': name.endsWith('.js') ? 'text/javascript' : 'text/html' });
  res.end(await readFile(join(out, name)));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: CW, height: CH }, deviceScaleFactor: 1 });
  // --v2: the People v2 lab style (src/render/personbody.js PEOPLE_STYLE).
  if (process.argv.includes('--v2')) await page.addInitScript(() => { globalThis.__pjPeopleV2 = true; });
  page.on('pageerror', (e) => { failed = true; console.error('page error:', e.message); });
  await page.goto(`http://127.0.0.1:${server.address().port}/?w=${CW}&h=${CH}&${extra}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  console.log('triangles [near, far]:', JSON.stringify(await page.evaluate(() => window.stats())));
  const want = names.length ? names : await page.evaluate(() => window.shotNames);
  for (const name of want) {
    await page.evaluate((n) => window.shot(n), name);
    const file = join(out, name + '.png');
    await page.locator('#c').screenshot({ path: file });
    if (copyTo) { await mkdir(copyTo, { recursive: true }); await copyFile(file, join(copyTo, name + '.png')); }
    console.log('wrote', file);
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
