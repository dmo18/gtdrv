import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { building, vegetation, bench, engine } from '../scripts/asset-lab/assets.mjs';

const presets=JSON.parse(readFileSync(new URL('../scripts/asset-lab/presets.json',import.meta.url)));
test('asset lab samples are finite colored meshes within preset budgets',()=>{
  for (const [name,generate] of [['ocean-drive',building],['royal-palm',vegetation],['promenade',bench]]) {
    const cfg=presets[name], g=generate(cfg);
    const {position,color}=g.attributes;
    assert.equal(color.count,position.count);
    assert.ok(position.count>0 && position.count/3<=cfg.triangleLimit);
    assert.ok(position.array.every(Number.isFinite));
    g.dispose();
  }
  assert.throws(()=>building({...presets['ocean-drive'],floors:0}));
});
test('asset lab engine sample is deterministic signed PCM with headroom',()=>{
  const cfg=presets.roadster, {data,metrics}=engine(cfg);
  assert.equal(data.toString('ascii',0,4),'RIFF');
  assert.equal(data.readUInt32LE(40),data.length-44);
  assert.ok(metrics.peak<1 && metrics.rms>0 && metrics.seam<.05);
  assert.deepEqual(data,engine(cfg).data);
  assert.throws(()=>engine({...cfg,voice:'unknown'}));
});
