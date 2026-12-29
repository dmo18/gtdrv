// Bundles the game into dist/ (index.html + game.js). With --serve it
// also starts a small local web server for testing.
import { build } from 'esbuild';
import { cp, mkdir, rm, readdir, readFile as read, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
// CI builds show the commit beside the version (menu, boot screen, phone check).
const sha = (process.env.GITHUB_SHA || '').slice(0, 7);
const pkgVersion = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version + (sha ? '+' + sha : '');
const defaultDist = join(root, 'dist');

// Every file under dir, as paths relative to dir with forward slashes.
async function walk(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p, base)));
    else out.push(p.slice(base.length + 1).split('\\').join('/'));
  }
  return out.sort();
}

// The cache version: a hash of the template (so editing only sw.js changes
// the cache name) and of every listed file's name and bytes.
export function swVersion(template, entries) {
  const hash = createHash('sha256').update('sw-template').update(template);
  for (const [f, data] of entries) hash.update(f).update(data);
  return hash.digest('hex').slice(0, 12);
}

// Writes dist/sw.js: the template in public/ with the list of files to
// keep offline and a version that changes whenever any of them changes.
async function writeServiceWorker(dist) {
  const files = (await walk(join(root, 'public'))).filter((f) => f !== 'sw.js');
  // Lazily loaded chunks (the Miami map) are kept offline too.
  const chunks = (await readdir(dist)).filter((f) => /^chunk-[\w-]+\.js$/.test(f)).sort();
  // The baked car levels (lod/) are kept offline too.
  const lods = (await readdir(join(dist, 'lod')).catch(() => [])).filter((f) => f.endsWith('.js')).sort().map((f) => 'lod/' + f);
  const all = ['index.html', 'game.js', 'texworker.js', 'fleetworker.js', 'carworker.js', 'tileworker.js', ...chunks, ...lods, ...files];
  const entries = [];
  for (const f of all) entries.push([f, await read(join(dist, f))]);
  const list = ['./', ...all];
  const template = await read(join(root, 'public/sw.js'), 'utf8');
  const out = template.replace('__VERSION__', swVersion(template, entries)).replace('const FILES = __FILES__;', `const FILES = ${JSON.stringify(list)};`);
  await writeFile(join(dist, 'sw.js'), out);
}

const jsonParsePlugin = {
  name: 'json-parse',
  setup(b) {
    b.onLoad({ filter: /[\\/]src[\\/]world[\\/]data[\\/][^\\/]+\.json$/ }, async (args) => {
      const text = await read(args.path, 'utf8');
      JSON.parse(text); // a broken file fails the build here
      return { contents: `export default JSON.parse(${JSON.stringify(text)});`, loader: 'js' };
    });
  },
};

// outDir lets the Android wrapper build into a clean folder (build/web)
// instead of dist/, which test scripts also write screenshots into.
// entry: another page module in place of src/main.js (the vehicle gameplay lab).
// preview: the web preview build (generated-vehicle picker); version: shown in place of package.json's.
// store: the Google Play bundle (PALMJACKED_STORE=1, android-release.yml): no developer code,
// developer tools or testing profile (src/core/storebuild.js, finish list C7).
export async function buildGame({ minify = true, prod = minify, outDir = defaultDist, entry = join(root, 'src/main.js'), preview = false, version = pkgVersion, store = process.env.PALMJACKED_STORE === '1' } = {}) {
  const dist = outDir;
  await mkdir(dist, { recursive: true });
  // Old lazy chunks would otherwise pile up (and be listed for offline use).
  for (const f of await readdir(dist)) if (/^chunk-[\w-]+\.js$/.test(f)) await rm(join(dist, f));
  await build({
    entryPoints: { game: entry },
    bundle: true,
    format: 'esm',
    target: 'es2020',
    minify,
    sourcemap: false,
    // Code splitting: the Miami map and its data load only for ?map=miami.
    splitting: true,
    outdir: dist,
    chunkNames: 'chunk-[hash]',
    define: { __STORE__: String(store), __PROD__: String(prod), __VERSION__: JSON.stringify(version), __PREVIEW__: String(!!preview) },
    // The map data files ship as JSON.parse of one string, not as a JS
    // object literal: V8 parses JSON about twice as fast (a region's 0.85 MB
    // file: 13 ms against 24 ms in node; a slow phone saves several times
    // that on every launch). The same object either way.
    plugins: [jsonParsePlugin],
    logLevel: 'warning',
  });
  // The texture worker (render/texworker.js, started by render/texload.js
  // as ./texworker.js next to game.js): its own bundle, so game.js loads
  // as before and the worker loads beside it.
  await build({
    entryPoints: {
      texworker: join(root, 'src/render/texworker.js'),
      fleetworker: join(root, 'src/render/fleetworker.js'),
      carworker: join(root, 'src/render/carworker.js'),
    },
    bundle: true,
    format: 'esm',
    target: 'es2020',
    minify,
    sourcemap: false,
    outdir: dist,
    define: { __STORE__: String(store), __PROD__: String(prod), __VERSION__: JSON.stringify(version), __PREVIEW__: 'false' },
    logLevel: 'warning',
  });
  // The street tiles' worker (render/tileworker.js): the map code without
  // the map data, which the page hands it (render/tilefetch.js), so the
  // data files and the street net stay out of this bundle.
  await build({
    entryPoints: { tileworker: join(root, 'src/render/tileworker.js') },
    bundle: true,
    format: 'esm',
    target: 'es2020',
    minify,
    sourcemap: false,
    outdir: dist,
    external: ['*.json', './net/*', './homes-main.gen.js', './lidarshapes-main.gen.js'],
    define: { __STORE__: String(store), __PROD__: String(prod), __VERSION__: JSON.stringify(version), __PREVIEW__: 'false' },
    logLevel: 'warning',
  });
  // The splash screen shows the version from package.json.
  const html = (await read(join(root, 'src/index.html'), 'utf8')).replaceAll('{{VERSION}}', version);
  await writeFile(join(dist, 'index.html'), html);
  await cp(join(root, 'public'), dist, { recursive: true });
  // The traffic cars' distance levels, made here and not on the phone
  // (scripts/bakelods.mjs, render/lodpack.js). Its own process: it stands in
  // for the model worker with a global.
  await rm(join(dist, 'lod'), { recursive: true, force: true });
  await run(process.execPath, [join(root, 'scripts/bakelods.mjs'), dist], { cwd: root });
  await writeServiceWorker(dist);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.css': 'text/css' };

export function serve(port = 8080, dir = defaultDist) {
  const server = createServer(async (req, res) => {
    try {
      let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (p.endsWith('/') || p === '\\') p = join(p, 'index.html');
      const file = join(dir, p);
      if (!file.startsWith(dir)) throw new Error('outside');
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const o = process.argv.indexOf('--out');
  const outDir = o > 0 ? resolve(process.argv[o + 1]) : defaultDist;
  if (process.argv.includes('--clean')) await rm(outDir, { recursive: true, force: true });
  await buildGame({ minify: !process.argv.includes('--serve'), outDir });
  if (process.argv.includes('--serve')) {
    await serve(8080);
    console.log('Palmjacked running at http://localhost:8080');
  } else {
    console.log(`Built ${outDir}`);
  }
}
