// Vehicle model audit (scripts/vehicle-lab/audit.mjs) and equipment probes (profile.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {checkModel, compareCandidate, checkLevels, loadModel} from '../scripts/vehicle-lab/audit.mjs';
import {measureProduction, measureModel} from '../scripts/vehicle-lab/profile.mjs';
import {recipe} from '../scripts/asset-lab/auto.mjs';

const codes = (r) => r.issues.map((i) => i.code);

// The probes are checked on a fixed classic closed van (the Blender Cartway that
// shipped until 0.58.53): the production van is now the V6 Cartway.
const classicVan = () => measureModel('test/fixtures/cartway-blender.gen.js', 'van');

test('equipment probes read the body type from geometry', async () => {
  assert.equal((await classicVan()).equipment.box, 'van');
  assert.equal((await measureProduction('truck')).equipment.box, 'truck');
  assert.equal((await measureProduction('pickup')).equipment.bed, true);
  const suv = (await measureProduction('suv')).equipment;
  assert.equal(suv.box, null);
  assert.equal(suv.roofRack, false, 'roof rails alone are not a rack');
});

test('load bodies fit as a closed van and a box behind a truck cab', async () => {
  const van = await classicVan();
  assert.ok(van.blind > 0 && van.cabin[0] < -2.5, 'roof runs to the tail, sides closed behind the cab');
  const truck = {...await measureProduction('truck'), specId: 'truck'};
  const c = recipe('box-truck', 'refresh-truck', 0, Buffer.alloc(32, 3), 'Stockman', 1, truck);
  assert.ok(c.cargo.x < c.cabin[0], 'box stands behind the cab');
  assert.ok(c.cargo.floor >= 1, 'box floor above the tyres');
  assert.ok(c.roofHeight < c.height - .4, 'cab roof under the box top');
});

test('production sedan passes; a stretched or re-wheeled copy fails', async () => {
  const parts = await loadModel('src/render/models/brigham.gen.js');
  const ok = checkModel(parts, 'sedan');
  assert.deepEqual(ok.issues.filter((i) => i.level === 'fail'), []);
  // The same model drawn for the school bus is a substitution: its size is wrong.
  assert.ok(codes(checkModel(parts, 'schoolbus')).includes('length'));
  // The truck's layout has a much larger wheel than the sedan model carries.
  assert.ok(codes(checkModel(parts, 'truck')).includes('wheel-radius'));
});

test('candidate comparison flags missing, duplicated and substituted equipment', () => {
  const m = (e, paint = .4, glass = 2) => ({measure: {equipment: {roofRack: false, lightBar: false, bed: false, spare: false, box: null, ...e}, paintShare: paint, glassArea: glass}});
  assert.ok(compareCandidate(m({lightBar: true}), m({}), 'police').some((i) => i.code === 'duplicate-equipment'));
  assert.ok(compareCandidate(m({}), m({roofRack: true}), 'suv').some((i) => i.code === 'missing-equipment'));
  assert.ok(compareCandidate(m({}), m({box: 'van'}), 'van').some((i) => i.code === 'model-substitution'));
  assert.ok(compareCandidate(m({}, .4, .2), m({}), 'sedan').some((i) => i.code === 'material-mismatch'));
  assert.deepEqual(compareCandidate(m({}), m({}), 'sedan'), []);
});

test('detail levels: empty, resized and procedural stand-ins fail', () => {
  const shot = (o) => ({car: 'refresh-van', generated: true, hour: 13, tris: 900, source: 'generated-full', size: [6, 2.1, 2], ...o});
  const good = {shots: [shot({level: 'near-full', asked: 'hero'}), shot({level: 'medium', asked: 'medium', size: [5.9, 2.08, 2]})]};
  assert.deepEqual(checkLevels(good).issues, []);
  const bad = {shots: [shot({level: 'near-full', asked: 'hero', source: 'procedural'}), shot({level: 'distant', asked: 'distant', size: [4.6, 2.1, 2]}),
    shot({level: 'medium', asked: 'medium', tris: 0})]};
  assert.deepEqual(checkLevels(bad).issues.map((i) => i.code).sort(), ['detail-transition', 'missing-geometry', 'model-substitution']);
});

test('a car the game draws procedurally is held to its drawn style', () => {
  const m = (e) => ({measure: {equipment: {roofRack: false, lightBar: false, bed: false, spare: false, box: null, ...e}, paintShare: .4, glassArea: 2}});
  // The authored Tidewinder file is a pickup, but the game draws a wagon with a rack and a spare.
  assert.deepEqual(compareCandidate(m({roofRack: true, spare: true}), m({bed: true}), 'tidewinder'), []);
  assert.ok(compareCandidate(m({spare: true}), m({bed: true}), 'tidewinder').some((i) => i.code === 'missing-equipment'));
});

test('a size jump on a trial-mapped chassis is a warning, elsewhere a failure', async () => {
  const {trialChassis} = await import('../scripts/vehicle-lab/audit.mjs');
  assert.ok(trialChassis().has('crossover') && !trialChassis().has('sedan'));
  const shot = (o) => ({car: 'refresh-crossover', generated: true, hour: 13, tris: 900, source: 'generated-lod', ...o});
  const r = {shots: [shot({level: 'near', asked: 'hero', size: [4.77, 1.7, 1.86]}), shot({level: 'medium', asked: 'medium', size: [4.76, 1.7, 2.1]})]};
  assert.equal(checkLevels(r, new Set(['refresh-crossover'])).issues[0].level, 'warn');
  assert.equal(checkLevels(r).issues[0].level, 'fail');
});
