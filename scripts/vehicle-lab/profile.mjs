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
  const equipment = probeEquipment(parts, {minX, maxX, maxY, maxZ, gMin, gTop, belt});
  // Head lamp height: mean of the bright lamp vertices in the front 0.45 m
  // (the same reading as audit.mjs), so candidates keep production's lamp line.
  let ly = 0, ln = 0;
  const lp = parts.lamps && parts.lamps.attributes.position.array, lc = parts.lamps && parts.lamps.attributes.color && parts.lamps.attributes.color.array;
  if (lp && lc) for (let i = 0; i < lp.length; i += 3) if (lp[i] > maxX - .45 && lc[i] + lc[i + 1] + lc[i + 2] > 1.5) { ly += lp[i + 1]; ln++; }
  const out = {length: r(length), width: r(maxZ * 2), height, sill: r(minY), belt, deck: Number.isFinite(deck) ? r(deck) : null, hood: r(hood), cabin,
    glassTop: r(gTop), equipment, headLamp: ln ? r(ly / ln) : null};
  if (equipment.roofRack) out.rack = r(maxY - gTop);
  // A closed load box: a van's roof runs to the tail (windowless sides behind
  // the cab); a box truck's box stands apart behind the cab.
  if (equipment.box === 'van') { out.blind = cabin[0]; cabin[0] = r(minX - mid + .04); cabin[1] = r(minX - mid + .12); }
  if (equipment.box === 'truck') out.cargo = {x: r(equipment.boxFront - mid), floor: r(equipment.boxFloor)};
  const [rear, b, f, screen] = cabin, L = length / 2;
  out.ratios = {hood: r((L - screen) / length), deck: r((rear + L) / length), roof: r((f - b) / length),
    greenhouse: r((height - belt) / height), stance: r(maxZ * 2 / height)};
  return out;
}

// Rearmost side window (a van may keep small windows in its rear doors).
function sideGlassMin(parts, maxZ) {
  const g = parts.glass.attributes.position.array;
  let m = Infinity;
  for (let i = 0; i < g.length; i += 3) if (Math.abs(g[i + 2]) > maxZ * .6) m = Math.min(m, g[i]);
  return m;
}

// Equipment a replacement must keep, read from the geometry alone (no names):
//   roofRack  body structure standing above the glass over a run of the roof
//   lightBar  red and blue lamps above the glass line
//   bed       an open cargo bed: the centre line drops well below the belt behind the cab
//             while the side walls stand above it (a low sedan trunk has no walls)
//   spare     a tyre (rubber class) carried high on the tail
//   box       'van' (closed full-height rear, no side glass behind the cab) or
//             'truck' (a separate box behind the cab, taller than the cab glass)
export function probeEquipment(parts, {minX, maxX, maxY, maxZ, gMin, gTop, belt}) {
  const body = parts.body.attributes.position.array, cls = parts.body.attributes.aCls.array;
  const lamps = parts.lamps.attributes.position.array, col = parts.lamps.attributes.color.array;
  const length = maxX - minX;
  let rx0 = Infinity, rx1 = -Infinity, bedTop = -Infinity, wallTop = -Infinity, spare = 0, boxFront = -Infinity, boxFloor = Infinity;
  const b0 = minX + length * .08, b1 = Math.min(gMin - .15, minX + length * .3);
  for (let i = 0, k = 0; i < body.length; i += 3, k++) {
    const x = body[i], y = body[i + 1], z = Math.abs(body[i + 2]);
    if (y > gTop + .03 && z < maxZ * .9) { rx0 = Math.min(rx0, x); rx1 = Math.max(rx1, x); }
    if (x > b0 && x < b1 && z < maxZ * .4) bedTop = Math.max(bedTop, y);
    if (x > b0 && x < b1 && z > maxZ * .8) wallTop = Math.max(wallTop, y);
    if (cls[k] === 5 && x < minX + .3 && y > .55) spare++;
    if (y > gTop + .1) boxFront = Math.max(boxFront, x);
  }
  // A wagon's glass over the load area is not an open bed.
  const glass = parts.glass.attributes.position.array;
  for (let i = 0; i < glass.length; i += 3) if (glass[i] > b0 && glass[i] < b1 && Math.abs(glass[i + 2]) < maxZ * .4) bedTop = Math.max(bedTop, glass[i + 1]);
  let red = 0, blue = 0;
  for (let i = 0; i < lamps.length; i += 3) {
    if (lamps[i + 1] < gTop - .02) continue;
    const R = col[i], G = col[i + 1], B = col[i + 2];
    if (R > .25 && G < .12 && B < .12) red++;
    if (B > .25 && R < .12) blue++;
  }
  const tall = maxY > gTop + .25;
  let box = null;
  if (tall && boxFront < gMin - .05) box = 'truck';
  else if (b1 > b0 && bedTop > maxY - .08 && sideGlassMin(parts, maxZ) > minX + length * .45) box = 'van';
  if (box === 'truck') {
    // Box floor: the low edge of the box sides (15th percentile, so fenders and steps don't count).
    const ys = [];
    for (let i = 0; i < body.length; i += 3) {
      const x = body[i], z = Math.abs(body[i + 2]);
      if (x < boxFront - .3 && x > minX + .3 && z > maxZ * .9) ys.push(body[i + 1]);
    }
    ys.sort((a, b) => a - b);
    boxFloor = ys[Math.floor(ys.length * .15)];
  }
  return {
    roofRack: !tall && rx1 - rx0 > .8 && maxY - gTop > .07, // roof rails alone stay under 7 cm
    lightBar: red > 8 && blue > 8,
    bed: !box && b1 - b0 > .2 && Number.isFinite(bedTop) && bedTop < belt - .15 && wallTop > bedTop + .15,
    spare: spare > 20,
    box, ...(box === 'truck' ? {boxFront, boxFloor} : {}),
  };
}

export async function measureProduction(specId) {
  const file = productionModelFile(specId);
  return file ? measureModel(file, specId) : null;
}

/** measureProduction for any packed model file (repository-relative), measured against specId's spec. */
export async function measureModel(file, specId) {
  const m = await import(new URL('../../' + file, import.meta.url).href);
  const out = measureParts(decodeModel(m.HEAD, m.DATA));
  out.file = file;
  out.spec = {length: VEHICLE_SPECS[specId].length, width: VEHICLE_SPECS[specId].width, height: VEHICLE_SPECS[specId].height};
  return out;
}

if (process.argv[1]?.endsWith('profile.mjs')) {
  for (const id of process.argv.slice(2)) console.log(id, JSON.stringify(await measureProduction(id)));
}
