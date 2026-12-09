// The app icon and feature graphic, built from the Palmjacked brand kit
// SVGs in scripts/brand/ (icon C "Palm Key", the Palm Key symbol, the
// feature graphic). Used by scripts/make-icons.mjs. No external assets.
import { readFileSync } from 'node:fs';

const BRAND = new URL('./brand/', import.meta.url);
const TURQUOISE = '#19C3C0';

// The inside of a brand SVG (everything between its outer <svg> tags) and its viewBox.
function brand(name) {
  const src = readFileSync(new URL(name + '.svg', BRAND), 'utf8');
  const open = src.match(/<svg[^>]*>/)[0];
  const viewBox = open.match(/viewBox="([^"]+)"/)[1];
  // The brand files carry a provenance <metadata> block: not drawn, so left out.
  const body = src.slice(src.indexOf(open) + open.length, src.lastIndexOf('</svg>')).replace(/<metadata>[\s\S]*?<\/metadata>/g, '');
  return { body, viewBox };
}

// Icon C, full bleed in a 512 x 512 box (turquoise ground, striped sun, Palm Key).
const ICON = brand('icon-c-palm-key');
// The one color Palm Key (deep purple with sand details) as a white silhouette.
const MONO = brand('symbol-palm-key-mono');
const monoBody = MONO.body.replace(/#2B1550/gi, '#FFFFFF').replace(/fill="#FFF6E8"/gi, 'fill="none"');
const [mx, my, mw, mh] = MONO.viewBox.split(/\s+/).map(Number);

// The mono symbol centered in the 512 box at `scale` of its height.
const monoAt = (scale) => {
  const k = (512 * scale) / mh;
  return `<g transform="translate(${256 - (mw * k) / 2} ${256 - (mh * k) / 2}) scale(${k}) translate(${-mx} ${-my})">${monoBody}</g>`;
};

// Square icon. kind: 'any' (rounded, transparent corners), 'maskable'
// (full bleed, art kept inside the central safe zone), 'store' (full bleed
// square), 'round', 'mono' (white shape on transparent), and the Android
// adaptive layers 'adaptive' (foreground over a turquoise background
// color) and 'adaptive-mono'.
export function iconSvg(kind = 'any', size = 512) {
  const head = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">`;
  const art = (s) => (s === 1 ? ICON.body : `<g transform="translate(256 256) scale(${s}) translate(-256 -256)">${ICON.body}</g>`);
  // Android adaptive icon layers: the system masks the central 72 of 108 dp.
  if (kind === 'adaptive') return `${head}${art(0.66)}</svg>`;
  if (kind === 'adaptive-mono') return `${head}${monoAt(0.5)}</svg>`;
  if (kind === 'mono') return `${head}${monoAt(0.8)}</svg>`;
  if (kind === 'round') return `${head}<clipPath id="pj-c"><circle cx="256" cy="256" r="256"/></clipPath><g clip-path="url(#pj-c)">${art(1)}</g></svg>`;
  // Safe zone is the inner 80 percent circle: the art at 80 percent over its own turquoise.
  if (kind === 'maskable') return `${head}<rect width="512" height="512" fill="${TURQUOISE}"/>${art(0.8)}</svg>`;
  if (kind === 'store') return `${head}${art(1)}</svg>`;
  return `${head}<clipPath id="pj-r"><rect width="512" height="512" rx="104"/></clipPath><g clip-path="url(#pj-r)">${art(1)}</g></svg>`;
}

// 1024 x 500 Play Store feature graphic (from the brand kit).
export function featureSvg() {
  const F = brand('feature-graphic-1024x500');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="${F.viewBox}">${F.body}</svg>`;
}
