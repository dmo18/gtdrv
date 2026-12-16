// Side-profile measurement of a production (authored) car model, so a generator
// candidate can be fitted to the car it would replace instead of to a family
// template. Runs in node: decodes the packed model, no renderer.
//
// Returned values use generator conventions (X forward, Y up, metres):
//   height  roof top (body max y)
//   sill    lowest body point (ride height)
//   belt    window line at mid car (glass bottom minus the generator's 0.019 gap)
//   cabin   [rear glass base, rear roof edge, front roof edge, windscreen base] x
//   ratios  the qa.py proportions (hood, deck, roof, greenhouse, stance)
import {decodeModel} from '../../src/render/authored.js';
import {VEHICLE_SPECS} from '../../src/entities/vehicle.js';
import {readFileSync} from 'node:fs';

// Production model per spec id, read from authored.js so the two never drift.
export function productionModelFile(specId) {
  const src = readFileSync(new URL('../../src/render/authored.js', import.meta.url), 'utf8');
  const m = src.match(new RegExp('\\n\\s*' + specId + ": \\(\\) => import\\('\\./models/([a-z0-9-]+)\\.gen\\.js'\\)"));
  return m ? 'src/render/models/' + m[1] + '.gen.js' : null;
}

export function measureParts(parts) {
  const body = parts.body.attributes.position.array, glass = parts.glass.attributes.position.array;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = 0;
  for (let i = 0; i < body.length; i += 3) {
    minX = Math.min(minX, body[i]); maxX = Math.max(maxX, body[i]);
    minY = Math.min(minY, body[i + 1]); maxY = Math.max(maxY, body[i + 1]);
    maxZ = Math.max(maxZ, Math.abs(body[i + 2]));
  }
  const length = maxX - minX;
  let gMin = Infinity, gMax = -Infinity, gTop = -Infinity, beltY = Infinity;
  for (let i = 0; i < glass.length; i += 3) {
    gMin = Math.min(gMin, glass[i]); gMax = Math.max(gMax, glass[i]);
    gTop = Math.max(gTop, glass[i + 1]);
    // Side glass bottom near the middle of the cabin (B pillar area).
    if (Math.abs(glass[i + 2]) > maxZ * .55) beltY = Math.min(beltY, glass[i + 1]);
  }
  // Roof edges: where windscreen and back light meet the roof panel, read on the
  // centre line (side glass tops would stretch the roof).
  let back = Infinity, front = -Infinity;
  for (let i = 0; i < glass.length; i += 3) {
    if (glass[i + 1] > gTop - .07 && Math.abs(glass[i + 2]) < maxZ * .3) { back = Math.min(back, glass[i]); front = Math.max(front, glass[i]); }
  }
  // Pickup cabs keep a small back light below the roof: the cab back is near vertical.
  if (front - back < .3) back = gMin + .08;
  const mid = (maxX + minX) / 2;
  const r = (v) => Math.round(v * 1000) / 1000;
  const cabin = [gMin - mid, back - mid, front - mid, gMax - mid].map(r);
  // The generator's deck (trunk lid, bed rail) sits about 0.1 m above its belt.
  // Where the production car has a deck behind the glass, fit the belt to that
  // deck so a pickup's bed walls or a sedan's trunk keep their real height.
  let deck = -Infinity;
  const d0 = minX + length * .1, d1 = Math.min(gMin - .1, minX + length * .2);
  if (d1 > d0) for (let i = 0; i < body.length; i += 3) if (body[i] > d0 && body[i] < d1) deck = Math.max(deck, body[i + 1]);
  let belt = (Number.isFinite(beltY) ? beltY : gTop) - .019;
  if (Number.isFinite(deck)) belt = Math.min(belt, deck - .1);
  belt = r(belt);
  // Hood height on the centre line halfway between windscreen base and nose.
  const hx = (gMax + maxX) / 2;
  let hood = -Infinity;
  for (let i = 0; i < body.length; i += 3) if (Math.abs(body[i] - hx) < .05 && Math.abs(body[i + 2]) < .3) hood = Math.max(hood, body[i + 1]);
  const height = r(maxY);
  const out = {length: r(length), width: r(maxZ * 2), height, sill: r(minY), belt, deck: Number.isFinite(deck) ? r(deck) : null, hood: r(hood), cabin};
  const [rear, b, f, screen] = cabin, L = length / 2;
  out.ratios = {hood: r((L - screen) / length), deck: r((rear + L) / length), roof: r((f - b) / length),
    greenhouse: r((height - belt) / height), stance: r(maxZ * 2 / height)};
  return out;
}

export async function measureProduction(specId) {
  const file = productionModelFile(specId);
  if (!file) return null;
  const m = await import(new URL('../../' + file, import.meta.url).href);
  const out = measureParts(decodeModel(m.HEAD, m.DATA));
  out.file = file;
  out.spec = {length: VEHICLE_SPECS[specId].length, width: VEHICLE_SPECS[specId].width, height: VEHICLE_SPECS[specId].height};
  return out;
}

if (process.argv[1]?.endsWith('profile.mjs')) {
  for (const id of process.argv.slice(2)) console.log(id, JSON.stringify(await measureProduction(id)));
}
