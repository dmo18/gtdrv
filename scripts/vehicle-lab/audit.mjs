// Vehicle model audit (v0.58 Agent 3). Deterministic geometry checks of every
// production car model and every generated candidate, plus the detail-level
// records of a gameplay-lab run. Node only (decodes packed models, no renderer).
//
//   node scripts/vehicle-lab/audit.mjs [--batch build/asset-lab-v5] [--gameplay build/gameplay-lab/report.json] [--out build/vehicle-audit]
//
// Detects: missing authored models, chassis dimensions off the spec, wheels
// off their arches or cutting the body, material classes a part may not use,
// equipment the production car has and the candidate lacks (or that the game
// already attaches at runtime), model substitution (a candidate of another
// vehicle type, or the game drawing the wrong source), broken detail levels
// (empty or resized levels). Writes audit.json and audit.md; exit code 1 when a
// candidate or a gameplay record fails.
import {readFileSync, writeFileSync, existsSync, mkdirSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {decodeModel} from '../../src/render/authored.js';
import {VEHICLE_SPECS} from '../../src/entities/vehicle.js';
import {wheelLayout} from '../../src/render/carbody.js';
import {LAB_FLEET} from '../../src/entities/labfleet.js';
import {productionModelFile, measureParts} from './profile.mjs';

// Material classes per draw group (vehiclemats.js CLS). Body may use every class
// (8 GLOW: baked marker lamps, 10 CABIN: interior); the lamp group draws with its
// own material (class 0 or 8); glass and wheel are fixed.
export const ALLOWED = {body: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], glass: [4], lamps: [0, 8], wheel: [2, 3, 5, 6]};
// Equipment the game attaches at runtime: a model must not bake its own copy.
export function runtimeEquipment(specId) {
  const spec = VEHICLE_SPECS[specId] || {};
  return {lightBar: specId === 'police' || !!spec.lightbar || LAB_FLEET[specId]?.base === 'police'};
}

// Cars the game draws with their procedural carbody.js style even at the hero
// level (gameplay lab: source 'procedural', heroOn false), so a candidate is
// held to that style's equipment, not to the unused authored model's.
// Tidewinder: STYLES.tidewinder is a long-roof wagon with rack: true, spare: true;
// its authored model (tidewinder.gen.js) is a pickup.
export const DRAWN_PROCEDURAL = {tidewinder: {roofRack: true, lightBar: false, bed: false, spare: true, box: null}};

export function labModelFile(specId) {
  const src = readFileSync(new URL('../../src/render/labmodels.js', import.meta.url), 'utf8');
  const m = src.match(new RegExp('"' + specId + '": \\(\\) => import\\(\'\\./models/([a-z0-9-]+)\\.gen\\.js\'\\)'));
  return m ? 'src/render/models/' + m[1] + '.gen.js' : null;
}

/** Load and decode a packed model file (repository-relative or absolute path). */
export async function loadModel(file) {
  const m = await import(pathToFileURL(resolve(file)).href);
  return decodeModel(m.HEAD, m.DATA);
}

function area(part) {
  // Triangle area per material class (indexed geometry).
  const p = part.attributes.position.array, k = part.attributes.aCls.array, idx = part.index.array, out = {};
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const s = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    out[k[idx[i]]] = (out[k[idx[i]]] || 0) + s;
  }
  return out;
}

/**
 * Geometry checks of one decoded model against the spec it is drawn for.
 * Returns {measure, issues: [{level: 'fail'|'warn', code, detail}]}.
 */
export function checkModel(parts, specId) {
  const spec = VEHICLE_SPECS[specId], issues = [];
  const add = (level, code, detail) => issues.push({level, code, detail});
  for (const key of ['body', 'glass', 'lamps', 'wheel']) {
    if (!parts[key]) { add('fail', 'missing-part', key); continue; }
    const used = new Set(parts[key].attributes.aCls.array);
    const bad = [...used].filter((c) => !ALLOWED[key].includes(c));
    if (bad.length) add('fail', 'material-class', key + ' uses ' + bad.join(','));
  }
  if (issues.length) return {issues};
  const m = measureParts(parts);
  // Chassis dimensions: the model must fill the spec's box (collision and handling use the spec).
  const dl = m.length - spec.length, dw = m.width - spec.width, dh = m.height - spec.height;
  if (Math.abs(dl) > Math.max(.12, spec.length * .03)) add('fail', 'length', `${m.length} m vs spec ${spec.length}`);
  if (Math.abs(dw) > spec.width * .06) add('fail', 'width', `${m.width} m vs spec ${spec.width}`);
  if (Math.abs(dh) > spec.height * .06) add('fail', 'height', `${m.height} m vs spec ${spec.height}`);
  // Wheels: the game instances the model's master wheel at wheelLayout(spec).
  const {wr, ax, az, tw} = wheelLayout(spec);
  parts.wheel.computeBoundingBox();
  const wb = parts.wheel.boundingBox;
  const radius = Math.max(wb.max.x, -wb.min.x, wb.max.y, -wb.min.y);
  if (Math.abs(radius - wr) > .02) add('fail', 'wheel-radius', `${radius.toFixed(3)} vs layout ${wr}`);
  // Arch alignment: along each axle, where the body's lower edge lifts above the tyre
  // shoulder (outer half of the body width) is the arch; its centre must sit on the axle.
  const p = parts.body.attributes.position.array, half = m.width / 2;
  const mid = (() => { let a = Infinity, b = -Infinity; for (let i = 0; i < p.length; i += 3) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return (a + b) / 2; })();
  const arch = [];
  for (const sx of [-1, 1]) {
    const c = sx * ax, bins = new Map();
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] - mid, z = Math.abs(p[i + 2]);
      if (Math.abs(x - c) > wr + .45 || z < half * .78) continue;
      // A wheel-well liner closing the arch behind the tyre is hidden by it and
      // reaches below the axle; no arch lip does that within 0.8 radius of it.
      if (p[i + 1] < wr && Math.abs(x - c) < wr * .8) continue;
      const k = Math.round((x - c) / .05);
      bins.set(k, Math.min(bins.get(k) ?? Infinity, p[i + 1]));
    }
    // Weighted centre of the raised lower edge within a tyre radius (plus 15 cm) of the
    // axle: bumpers, steps and sills further out don't count; empty bins weigh nothing.
    let sum = 0, wsum = 0;
    for (const [k, y] of bins) {
      const w = y - wr * 1.45;
      if (w > 0 && Math.abs(k * .05) <= wr + .15) { sum += k * .05 * w; wsum += w; }
    }
    const off = wsum ? sum / wsum : null;
    arch.push(off === null ? null : Math.round(off * 1000) / 1000);
    if (off === null) add('warn', 'arch-not-found', sx > 0 ? 'front' : 'rear');
    else if (Math.abs(off) > .1) add('fail', 'wheel-off-arch', `${sx > 0 ? 'front' : 'rear'} arch centre ${off.toFixed(2)} m from axle`);
  }
  // Body cutting through a tyre (inner 85% of the tyre disc, across its tread width).
  let cut = 0;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i] - mid, y = p[i + 1], z = Math.abs(p[i + 2]);
    if (Math.abs(z - az) > tw * .45) continue;
    for (const sx of [-1, 1]) if ((x - sx * ax) ** 2 + (y - wr) ** 2 < (wr * .85) ** 2) cut++;
  }
  if (cut > 150) add('warn', 'body-in-wheel', cut + ' body vertices inside a tyre');
  // Front face: head lamp centre height (bright lamp vertices in the front 0.45 m)
  // and nose top (body on the centre line in the front 0.15 m).
  let maxX = -Infinity;
  for (let i = 0; i < p.length; i += 3) maxX = Math.max(maxX, p[i]);
  const lp = parts.lamps.attributes.position.array, lc = parts.lamps.attributes.color.array;
  let ly = 0, ln = 0, nose = -Infinity;
  for (let i = 0; i < lp.length; i += 3) if (lp[i] > maxX - .45 && lc[i] + lc[i + 1] + lc[i + 2] > 1.5) { ly += lp[i + 1]; ln++; }
  for (let i = 0; i < p.length; i += 3) if (p[i] > maxX - .15 && Math.abs(p[i + 2]) < .3) nose = Math.max(nose, p[i + 1]);
  // Glass lying flat at roof height (reads as a glass roof from raised cameras).
  const gp = parts.glass.attributes.position.array, gn = parts.glass.attributes.normal.array;
  let flat = 0;
  for (let i = 0; i < gp.length; i += 3) if (gn[i + 1] > .85 && gp[i + 1] > m.height - .1) flat++;
  const roofGlass = Math.round(flat / Math.max(1, gp.length / 3) * 1000) / 1000;
  const a = area(parts.body), total = Object.values(a).reduce((s, v) => s + v, 0);
  return {measure: {length: m.length, width: m.width, height: m.height, wheelRadius: Math.round(radius * 1000) / 1000, arch,
    paintShare: Math.round((a[0] || 0) / total * 1000) / 1000, glassArea: Math.round(area(parts.glass)[4] * 100) / 100 || 0,
    equipment: m.equipment, headLamp: ln ? Math.round(ly / ln * 1000) / 1000 : null, roofGlass, noseTop: Math.round(nose * 1000) / 1000, triangles: Object.values(parts).reduce((s, g) => s + g.index.count / 3, 0)}, issues};
}

/** Candidate against the production model it would replace. */
export function compareCandidate(cand, prod, specId) {
  const issues = [], add = (level, code, detail) => issues.push({level, code, detail});
  const ce = cand.measure.equipment, pe = DRAWN_PROCEDURAL[specId] || prod?.measure?.equipment, runtime = runtimeEquipment(specId);
  if (cand.measure.roofGlass > .2) add('warn', 'glass-roof', `${Math.round(cand.measure.roofGlass * 100)}% of the glass lies flat at roof height`);
  for (const [k, v] of Object.entries(runtime)) if (v && ce[k]) add('fail', 'duplicate-equipment', k + ' is attached by the game at runtime');
  if (pe) {
    if ((pe.box || null) !== (ce.box || null)) add('fail', 'model-substitution', `body type ${ce.box || 'car'} vs production ${pe.box || 'car'}`);
    if (pe.bed !== ce.bed) add('fail', 'model-substitution', `open bed ${ce.bed} vs production ${pe.bed}`);
    for (const k of ['roofRack', 'spare']) if (pe[k] && !ce[k]) add('fail', 'missing-equipment', k);
    if (DRAWN_PROCEDURAL[specId] || !prod?.measure) return issues;
    // Front face against the production car (the bulbous-nose finding of rounds 1 to 3).
    for (const k of ['headLamp', 'noseTop']) {
      const c = cand.measure[k], q = prod.measure[k];
      if (c != null && q != null && Math.abs(c - q) > .06) add('warn', 'front-' + k, `${c} m vs production ${q} m`);
    }
    const d = cand.measure.paintShare - prod.measure.paintShare;
    if (Math.abs(d) > .25) add('warn', 'material-mismatch', `paint share ${cand.measure.paintShare} vs production ${prod.measure.paintShare}`);
    if (prod.measure.glassArea > .5 && cand.measure.glassArea < prod.measure.glassArea * .4) add('fail', 'material-mismatch', 'glass area ' + cand.measure.glassArea + ' m² vs ' + prod.measure.glassArea);
  }
  return issues;
}

/** Detail-level records from gameplay.mjs (report.json shots: car, generated, hour, level drawn, source, tris, size = [length, top, width]). */
// Chassis a trial can only draw on the nearest lab chassis (promote.mjs TRIAL_BASE):
// their medium and distant levels take that base's reductions, so a size jump
// there is a known trial limit (a warning), not a generator defect. Promotion of
// these chassis needs renderer support first.
export function trialChassis() {
  const src = readFileSync(new URL('../asset-lab/promote.mjs', import.meta.url), 'utf8');
  const m = src.match(/const TRIAL_BASE=\{([^}]*)\}/);
  return new Set(m ? [...m[1].matchAll(/([a-z]+):/g)].map((x) => x[1]) : []);
}

export function checkLevels(report, trialIds = new Set()) {
  const issues = [], byCar = new Map();
  for (const s of report.shots || []) {
    if (!s.car) continue;
    const key = s.car + (s.generated ? ' (generated)' : ' (production)') + ' ' + s.hour + 'h';
    if (!byCar.has(key)) byCar.set(key, {});
    const lv = byCar.get(key);
    lv[s.level] ??= s;
    if (!(s.tris > 0)) issues.push({level: 'fail', code: 'missing-geometry', detail: `${key} ${s.asked} draws nothing`});
    // A generated car at its full level must draw the generated model, never the procedural body.
    if (s.generated && (s.asked === 'near' || s.asked === 'hero') && s.source === 'procedural')
      issues.push({level: 'fail', code: 'model-substitution', detail: `${key} ${s.asked} drew the procedural body`});
  }
  for (const [key, lv] of byCar) {
    const ref = lv['near-full'] || lv.near;
    if (!ref?.size) continue;
    for (const [name, c] of Object.entries(lv)) {
      if (!c.size || c === ref) continue;
      for (const [i, axis] of ['length', 'top', 'width'].entries()) {
        const d = Math.abs(c.size[i] - ref.size[i]) / ref.size[i];
        if (d > .08) issues.push({level: trialIds.has(key.split(' ')[0]) && key.includes('(generated)') ? 'warn' : 'fail', code: 'detail-transition', detail: `${key} ${name} ${axis} ${c.size[i]} m vs ${ref.size[i]} m at ${ref.level}`});
      }
    }
  }
  return {cars: byCar.size, issues};
}

async function main(argv) {
  const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
  const out = arg('out', 'build/vehicle-audit'), batch = arg('batch', null), gameplay = arg('gameplay', null);
  mkdirSync(out, {recursive: true});
  const result = {production: [], candidates: [], levels: null};
  const prodById = {};
  for (const id of Object.keys(VEHICLE_SPECS)) {
    const file = productionModelFile(id) || labModelFile(id);
    const row = {id, body: VEHICLE_SPECS[id].body, file};
    if (!file) row.issues = [{level: 'info', code: 'no-authored-model', detail: 'procedural body only'}];
    else if (!existsSync(file)) row.issues = [{level: 'fail', code: 'missing-authored-model', detail: file}];
    else { const r = checkModel(await loadModel(file), id); Object.assign(row, r); prodById[id] = r; }
    result.production.push(row);
  }
  if (batch) {
    const summary = JSON.parse(readFileSync(join(batch, 'summary.json'), 'utf8'));
    for (const s of summary) {
      const row = {id: s.id, design: s.design};
      if (s.error) { row.issues = [{level: 'fail', code: 'no-candidate', detail: 'generation failed'}]; result.candidates.push(row); continue; }
      const rep = JSON.parse(readFileSync(join(batch, s.design, s.id, 'report.json'), 'utf8')).passed[0];
      const spec = rep.preset.chassis, replaces = s.id.replace(/^refresh-/, '');
      row.spec = spec; row.replaces = replaces;
      const r = checkModel(await loadModel(join(batch, s.design, s.id, rep.path, s.id + '.gen.js')), spec);
      row.measure = r.measure; row.issues = r.issues;
      if (spec !== replaces) row.issues.push({level: 'fail', code: 'model-substitution', detail: `built on ${spec}, replaces ${replaces}`});
      if (r.measure) row.issues.push(...compareCandidate(r, prodById[replaces], replaces));
      result.candidates.push(row);
    }
  }
  const trial = trialChassis(), trialIds = new Set(result.candidates.filter((r) => trial.has(r.spec)).map((r) => r.id));
  if (gameplay) result.levels = checkLevels(JSON.parse(readFileSync(gameplay, 'utf8')), trialIds);
  const all = [...result.candidates.flatMap((r) => r.issues || []), ...(result.levels?.issues || [])];
  result.failures = all.filter((i) => i.level === 'fail').length;
  writeFileSync(join(out, 'audit.json'), JSON.stringify(result, null, 1));
  const line = (r) => `| ${r.id} | ${r.body || r.spec || ''} | ${r.measure ? r.measure.length + ' x ' + r.measure.width + ' x ' + r.measure.height : ''} | ${(r.issues || []).map((i) => i.level + ' ' + i.code + (i.detail ? ': ' + i.detail : '')).join('<br>') || 'ok'} |`;
  const md = ['# Vehicle model audit', '', `Candidate and detail-level failures: **${result.failures}**`, '',
    '## Candidates', '', '| Candidate | Chassis | L x W x H (m) | Findings |', '|---|---|---|---|', ...result.candidates.map(line), '',
    '## Production models', '', '| Spec | Body | L x W x H (m) | Findings |', '|---|---|---|---|', ...result.production.map(line), ''];
  if (result.levels) md.push('## Detail levels', '', `${result.levels.cars} cars checked.`, '', ...result.levels.issues.map((i) => `- ${i.level} ${i.code}: ${i.detail}`), '');
  writeFileSync(join(out, 'audit.md'), md.join('\n'));
  console.log(`vehicle audit: ${result.production.length} production, ${result.candidates.length} candidates, ${result.failures} failures -> ${out}`);
  if (result.failures) process.exitCode = 1;
}

if (process.argv[1]?.endsWith('audit.mjs')) await main(process.argv.slice(2));
