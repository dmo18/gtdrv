// The matched Ocean Drive fronts beside a photo of the real building
// (docs/REAL_BUILDINGS.md "Hand-matched fronts"): one sheet a front, the
// photo on the left and the game's picture on the right, for D to judge
// the likeness and for whoever writes a row of world/sbmatch.js.
//
// The photos are openly licensed files of Wikimedia Commons, listed in
// photos.json with their license and author; they are fetched into
// build/ (never committed, never shipped) and credited on every sheet.
// The game pictures are shots.mjs --fronts matched.
// usage: node scripts/real-buildings/compare.mjs [--shots dir] [--out dir]
// needs ImageMagick (convert, montage).
import { readFile, mkdir, access, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const SHOTS = opt('--shots', 'shots/real-buildings');
const OUT = opt('--out', 'shots/real-buildings/compare');
const PHOTOS = 'build/real-buildings/photos';
const rows = JSON.parse(await readFile(new URL('./photos.json', import.meta.url), 'utf8'));
const exists = (p) => access(p).then(() => true, () => false);
await mkdir(OUT, { recursive: true });
await mkdir(PHOTOS, { recursive: true });
const made = [];
for (const r of rows) {
  const photo = `${PHOTOS}/${r.fp}.jpg`;
  if (!(await exists(photo))) {
    // Commons serves a file by its title, scaled to a width.
    const res = await fetch(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(r.file)}?width=960`, { headers: { 'user-agent': 'real-buildings-compare/1.0' } });
    if (!res.ok) { console.log(`${r.at}: photo not fetched (${res.status})`); continue; }
    await writeFile(photo, Buffer.from(await res.arrayBuffer()));
    await new Promise((s) => setTimeout(s, 1500));
  }
  const shot = `${SHOTS}/front-${r.fp}.png`;
  if (!(await exists(shot))) { console.log(`${r.at}: no game picture (${shot})`); continue; }
  const out = `${OUT}/${String(r.at).padStart(4, '0')}-ocean-drive.jpg`;
  const label = (text) => ['-background', 'white', '-fill', 'black', '-pointsize', '15', '-gravity', 'center', '-size', '760x40', `caption:${text}`];
  execFileSync('convert', [
    '(', photo, '-resize', '760x560', '-background', 'white', '-gravity', 'center', '-extent', '760x560', ...label(`REAL: ${r.at} Ocean Drive. Photo: ${r.author}, ${r.license}, Wikimedia Commons`), '-append', ')',
    '(', shot, '-resize', '760x560', '-background', 'white', '-gravity', 'center', '-extent', '760x560', ...label(`GAME: the same lot (invented name on the sign)`), '-append', ')',
    '+append', '-bordercolor', 'white', '-border', '6', '-quality', '86', out]);
  // The street level (shots.mjs street-<fp>.png) goes under the pair.
  const street = `${SHOTS}/street-${r.fp}.png`;
  if (await exists(street)) {
    execFileSync('convert', [out,
      '(', street, '-resize', '1100x', '-background', 'white', '-gravity', 'center', '-extent', '1532x', ...label('GAME: its street level, from the far sidewalk').map((v) => (v === '760x40' ? '1532x40' : v)), '-append', ')',
      '-append', '-quality', '86', out]);
  }
  made.push(out);
}
// Index sheets, four fronts a page.
for (let k = 0; k * 4 < made.length; k++) {
  execFileSync('convert', [...made.slice(k * 4, k * 4 + 4), '-append', '-quality', '84', `${OUT}/sheet-${k + 1}.jpg`]);
}
console.log(`${made.length} of ${rows.length} fronts compared in ${OUT}`);
