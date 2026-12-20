// ImageMagick for visual regression (docs/VISUAL_REGRESSION.md): numbers,
// difference maps, changed regions and evidence sheets. Works with
// ImageMagick 7 (`magick`) and 6 (`convert`, `compare`, `identify`); CI pins
// the version in scripts/visual-regress/imagemagick.json.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let v7 = null;
function seven() {
  if (v7 === null) v7 = spawnSync('magick', ['-version'], { encoding: 'utf8' }).status === 0;
  return v7;
}
// [command, ...leading args] for an ImageMagick tool.
function tool(name) {
  if (seven()) return name === 'convert' ? ['magick'] : ['magick', name];
  return [name];
}
function run(name, args, { allow = [0] } = {}) {
  const [cmd, ...pre] = tool(name);
  const r = spawnSync(cmd, [...pre, ...args], { encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.error) throw new Error(`ImageMagick ${name} is not available: ${r.error.message}`);
  if (!allow.includes(r.status)) throw new Error(`${name} ${args.join(' ')} failed (${r.status}): ${(r.stderr || '').trim().slice(0, 300)}`);
  return { out: r.stdout || '', err: r.stderr || '', status: r.status };
}

// Labels need a real font file: a bare runner has no default font for
// -annotate (ImageMagick 6 fails with "unable to read font (null)").
const FONTS = ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu/DejaVuSans.ttf', '/usr/share/fonts/TTF/DejaVuSans.ttf'];
const FONT = FONTS.find((f) => existsSync(f)) || null;
const labelArgs = (t) => (FONT ? ['-font', FONT, '-gravity', 'NorthWest', '-fill', 'white', '-undercolor', '#000000a0', '-pointsize', '15', '-annotate', '+6+4', t] : []);

/** "6.9.12-98" or "7.1.1-43", or null when ImageMagick is missing. */
export function magickVersion() {
  try {
    const r = seven() ? execFileSync('magick', ['-version']) : execFileSync('convert', ['-version']);
    const m = /ImageMagick (\d+\.\d+\.\d+-\d+)/.exec(r.toString());
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** The pinned version (imagemagick.json) and whether the installed one matches. */
export function checkPinnedVersion() {
  const pin = JSON.parse(readFileSync(join(here, 'imagemagick.json'), 'utf8'));
  const have = magickVersion();
  return { want: pin.version, have, ok: have === pin.version, pin };
}

export function size(file) {
  const [w, h] = run('identify', ['-format', '%w %h', file]).out.trim().split(/\s+/).map(Number);
  return { w, h };
}

// First number in a compare metric line: "1234", "1234 (0.01)", "12.5 (0.0002)".
export function parseMetric(s) {
  const m = /(-?[\d.]+(?:e[-+]?\d+)?)(?:\s*\((-?[\d.]+(?:e[-+]?\d+)?)\))?/i.exec(String(s).trim());
  if (!m) return null;
  return { abs: Number(m[1]), norm: m[2] !== undefined ? Number(m[2]) : null };
}

// Connected components of a black/white mask (verbose output) to boxes of
// the white (changed) regions: [{ x, y, w, h, area }], largest first.
export function parseComponents(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = /^\s*\d+:\s+(\d+)x(\d+)\+(\d+)\+(\d+)\s+[\d.]+,[\d.]+\s+(\d+)\s+(\S+)/.exec(line);
    if (!m) continue;
    const col = m[6];
    const white = /^(white|gray\(255\)|grey\(255\)|srgb\(255,255,255\)|gray\(100%\)|#FFFFFF)/i.test(col) || /\(255,255,255\)/.test(col) || /^gray\(255/.test(col);
    if (!white) continue;
    out.push({ x: +m[3], y: +m[4], w: +m[1], h: +m[2], area: +m[5] });
  }
  return out.sort((a, b) => b.area - a.area);
}

/**
 * Compare two pictures. fuzz: percent color distance under which a pixel is
 * unchanged. Writes `mask` (changed pixels white) when given. Returns
 * { w, h, changed, share, rmse, regions } (regions: connected changed areas
 * after a 2 px closing, at least `minArea` pixels, largest first).
 */
export function compareImages(base, cur, { fuzz = 4, mask = null, minArea = 12 } = {}) {
  const a = size(base), b = size(cur);
  if (a.w !== b.w || a.h !== b.h) return { sizeMismatch: true, base: a, current: b, w: b.w, h: b.h, changed: b.w * b.h, share: 1, rmse: 1, regions: [] };
  const m = mask || 'null:';
  const ae = run('compare', ['-metric', 'AE', '-fuzz', `${fuzz}%`, '-highlight-color', 'white', '-lowlight-color', 'black', '-compose', 'src', base, cur, m], { allow: [0, 1] });
  const changed = parseMetric(ae.err).abs;
  const rm = run('compare', ['-metric', 'RMSE', base, cur, 'null:'], { allow: [0, 1] });
  const rmse = parseMetric(rm.err);
  let regions = [];
  if (mask && changed > 0) {
    const cc = run('convert', [mask, '-colorspace', 'gray', '-threshold', '50%', '-morphology', 'Close', 'Square:2',
      '-define', 'connected-components:verbose=true', '-define', `connected-components:area-threshold=${minArea}`,
      '-connected-components', '8', 'null:']);
    regions = parseComponents(cc.out);
  }
  return { w: a.w, h: a.h, changed, share: changed / (a.w * a.h), rmse: rmse ? (rmse.norm ?? rmse.abs) : null, regions };
}

/** Mean color (0..255 RGB) of a box of a picture. */
export function meanColor(file, box) {
  const crop = box ? ['-crop', `${box.w}x${box.h}+${box.x}+${box.y}`, '+repage'] : [];
  const s = run('convert', [file, ...crop, '-format', '%[fx:mean.r*255] %[fx:mean.g*255] %[fx:mean.b*255]', 'info:']).out.trim();
  const [r, g, b] = s.split(/\s+/).map(Number);
  return { r, g, b };
}

/** Changed share inside a box (both pictures cropped the same). */
export function boxShare(base, cur, box, fuzz) {
  const crop = ['-crop', `${box.w}x${box.h}+${box.x}+${box.y}`, '+repage'];
  const r = run('convert', ['(', base, ...crop, ')', '(', cur, ...crop, ')', '-compose', 'difference', '-composite', '-colorspace', 'gray',
    '-threshold', `${fuzz}%`, '-format', '%[fx:mean]', 'info:']).out.trim();
  return Number(r);
}

/**
 * Evidence sheet: baseline | current | difference map (changed pixels in
 * magenta over a faded baseline, regions boxed in yellow), labeled, JPEG.
 */
export function evidenceSheet(base, cur, mask, regions, out, { title = '', quality = 82 } = {}) {
  const draw = [];
  for (const r of regions.slice(0, 24)) draw.push('-draw', `rectangle ${r.x - 2},${r.y - 2} ${r.x + r.w + 1},${r.y + r.h + 1}`);
  const label = labelArgs;
  run('convert', [
    '(', base, ...label('baseline'), ')',
    '(', cur, ...label('current'), ')',
    '(', base, '-fill', 'white', '-colorize', '65%', '(', mask, '-fill', '#ff00ff', '-opaque', 'white', '-transparent', 'black', ')', '-composite',
    '-stroke', '#ffd400', '-strokewidth', '2', '-fill', 'none', ...draw, '-stroke', 'none', ...label('difference ' + title), ')',
    '+append', '-quality', String(quality), out,
  ]);
  return out;
}

/** Side-by-side of pictures with labels (level groups, contact sheets). */
export function strip(files, labels, out, { quality = 82 } = {}) {
  const parts = [];
  files.forEach((f, i) => parts.push('(', f, ...labelArgs(labels[i] || ''), ')'));
  run('convert', [...parts, '+append', '-quality', String(quality), out]);
  return out;
}

/** sha256 of a picture's pixels (not its file bytes: metadata-proof). */
export function pixelHash(file) {
  return run('identify', ['-format', '%#', file]).out.trim();
}
