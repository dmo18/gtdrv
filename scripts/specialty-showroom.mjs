// Build a self-contained review page outside the game and its offline cache.
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
const result = await build({
  // Only the prototype needs an authored asset in this isolated viewer.
  plugins: [{
    name: 'vesper-only',
    setup(b) {
      b.onResolve({ filter: /models\/.*gen\.js$/ }, (a) =>
        a.path.endsWith('/vesper.gen.js') ? null : { path: a.path, external: true });
    },
  }],
  entryPoints: ['scripts/specialty-view.js'], bundle: true, write: false, minify: true,
});
await mkdir('build', { recursive: true });
await writeFile('build/specialty.html', `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Palmjacked | Miami Collection</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#201632;color:white;font:15px system-ui}
canvas{display:block;touch-action:none;cursor:grab}header,footer{position:fixed;left:4%;right:4%;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
header{top:5%;pointer-events:none}footer{bottom:5%}b{letter-spacing:.2em;font-size:11px;color:#68f4dc}
h1{font:italic 900 clamp(23px,5vh,54px) system-ui;margin:0;letter-spacing:-.04em}
button{background:#221c37;color:white;border:1px solid #746884;border-radius:24px;padding:10px 15px;cursor:pointer;font:600 14px system-ui}
button[aria-pressed=true]{background:#8ef5e7;color:#151332;border-color:transparent}
nav{display:flex;gap:5px}small{color:#ebdeff}
@media(max-width:700px),(max-height:480px){button{font-size:12px;padding:7px 10px}small{display:none}footer{bottom:3%}}
</style>
<canvas aria-label="Drag to rotate the car"></canvas>
<header><div><b>PALMJACKED / MIAMI COLLECTION</b><h1></h1></div><small>Drag to orbit · Scroll to zoom</small></header>
<footer><nav></nav><nav><button id="view">Rear view</button><button id="light" aria-pressed="false">Night</button></nav></footer>
<script>${result.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script></html>`);
console.log('Open build/specialty.html in a WebGL 2 browser.');
