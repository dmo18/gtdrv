import test from 'node:test';
import assert from 'node:assert/strict';
import { LAB_FLEET } from '../src/entities/labfleet.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { PARKED_MIX } from '../src/systems/parked.js';
import { loadAuthored, authoredParts } from '../src/render/authored.js';
import { createVehicleMesh, setHeroDetail, updateVehicleMesh, labEntry } from '../src/render/vehiclemesh.js';
import { classOf } from '../src/render/carbody.js';
import { engineFor } from '../src/audio/engines.js';
import { sanitizeGarage } from '../src/core/garage.js';

for (const [id, cfg] of Object.entries(LAB_FLEET)) {
  test(id+' approval registers the car, fallback, authored model and garage', async () => {
    const v=createVehicle(id,10,20), donor=createVehicle(cfg.base,10,20);
    assert.equal(v.spec.id,id);
    assert.equal(v.spec.factoryFinish,cfg.factoryFinish);
    assert.equal(classOf(v.spec),classOf(donor.spec));
    assert.equal(engineFor(v),engineFor(donor));
    assert.ok(PARKED_MIX[cfg.district].includes(id));
    const record={spec:id,x:10,z:20,heading:0,health:1,color:v.color};
    assert.deepEqual(sanitizeGarage([record]),[record]);
    v.driver='player';
    const mesh=createVehicleMesh(v.spec,v.color);
    const light=mesh.userData.body.geometry;
    await loadAuthored(id);
    setHeroDetail(true);
    try {
      updateVehicleMesh(mesh,v);
      assert.ok(mesh.userData.body.geometry===authoredParts(id).body,id+': hero is the generated model');
    } finally { setHeroDetail(false); }
    updateVehicleMesh(mesh,v);
    // The car the player drives keeps its full model on Low too (D 2026-12-30: the reduction showed flat panels).
    assert.ok(v.driver!=='player' || mesh.userData.body.geometry===authoredParts(id).body,id+': the player car keeps the generated model on Low');
    v.driver=null;
    updateVehicleMesh(mesh,v);
    // Without the hero level (Low) a car nobody drives keeps a generated reduction, not its donor's body.
    assert.ok(light!==labEntry(v.spec).near && mesh.userData.body.geometry===labEntry(v.spec).near,id+': Low draws the generated reduction');
    // ...with the model's own see-through glass, not panes baked into the body
    // (0.58.51, owner: "it has no windshield and the window is just white").
    const lab=labEntry(v.spec), cls=(g,k)=>{ const I=g.index.array, K=g.attributes.aCls.array; let n=0; for (let t=0;t<I.length;t+=3) if (K[I[t]]===k&&K[I[t+1]]===k&&K[I[t+2]]===k) n++; return n; };
    assert.equal(cls(lab.near,4),0,id+': no opaque glass in the near body');
    assert.ok(cls(mesh.userData.glassLevels[0].geometry,4)>=cls(authoredParts(id).glass,4)&&cls(authoredParts(id).glass,4)>0,id+': the near level draws the model glass');
  });
}
