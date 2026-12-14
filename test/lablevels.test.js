import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAB_FLEET } from '../src/entities/labfleet.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { createVehicleMesh, updateVehicleMesh, setVehicleNearLevel, setVehicleLod, setHeroDetail, labEntry, modelKey } from '../src/render/vehiclemesh.js';
import { authoredParts, loadAuthored } from '../src/render/authored.js';
import { lodTris, LAB_MID_TRIS, LAB_FAR_TRIS } from '../src/render/lablod.js';

const ids = Object.keys(LAB_FLEET);
const tris = (g) => g.index.count / 3;
// (assert.ok, not equal: a failing deepEqual message would print whole geometries)

// Promoted generated cars draw their own mesh at every level, never the
// donor's procedural body (the hero slot only, before 0.x). Runs on a
// promoted fleet (empty until approval; asset-lab/trial.mjs runs it in a copy).
test('promoted lab cars use generated geometry at near, medium and distant levels', { skip: ids.length === 0 && 'no promoted lab cars' }, async () => {
  for (const id of ids) {
    await loadAuthored(id);
    setHeroDetail(false); // Low tier first
    const v = createVehicle(id, 0, 0, 0);
    const m = createVehicleMesh(v.spec, v.color);
    v.mesh = m;
    updateVehicleMesh(m, v, 1, 0);
    const parts = authoredParts(modelKey(v.spec)), lab = labEntry(v.spec), ud = m.userData;
    assert.ok(parts && lab, id + ': model loaded');
    assert.ok(ud.body.geometry === lab.near, id + ': near level is the generated reduction');
    assert.ok(ud.bodyMid.geometry === lab.low, id + ': medium level (Low tier: the lighter reduction)');
    assert.ok(tris(lab.low) < tris(lab.mid) * 0.6, id + ': Low medium level is lighter');
    assert.ok(ud.far.geometry === lab.far, id + ': distant level');
    assert.ok(ud.lampLevels[0].geometry === parts.lamps, id + ': generated lamps');
    // The hero slot (Normal and High): the full model.
    setHeroDetail(true);
    ud.heroNear = true;
    v.meshDirty = true;
    updateVehicleMesh(m, v, 1, 0);
    assert.ok(ud.body.geometry === parts.body, id + ': hero is the full model');
    assert.ok(ud.bodyMid.geometry === lab.mid, id + ': medium stays generated while hero');
    setVehicleNearLevel(m, 1);
    setVehicleLod(m, true);
    const full = tris(parts.body) + tris(parts.glass) + tris(parts.lamps) + 4 * tris(parts.wheel);
    assert.ok(tris(lab.mid) >= 0.6 * LAB_MID_TRIS && tris(lab.mid) <= 1.45 * LAB_MID_TRIS && tris(lab.mid) < full / 2, `${id}: medium ${tris(lab.mid)} of ${full}`);
    assert.ok(tris(lab.far) >= 0.5 * LAB_FAR_TRIS && tris(lab.far) <= 1.45 * LAB_FAR_TRIS, `${id}: distant ${tris(lab.far)}`);
    assert.equal(lodTris({ index: lab.far.index.array }), tris(lab.far));
  }
});
