// Offline smoke test, isolated from the game and the normal unit suite.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync as read} from 'node:fs';
import {requireSetup,short} from './common.mjs';

requireSetup();

const root='build/asset-lab-v5/classic-muscle/proof-v4/';
function run(limit=199999){
  const p=spawnSync(process.execPath,['scripts/asset-lab/auto.mjs','classic','proof-v4',String(limit)],{encoding:'utf8'});
  assert.equal(p.status,limit===1?1:0,short(p.stderr));
  assert.ok(p.stdout.length+p.stderr.length<400,'Console output too long');
  const result=JSON.parse(read(root+'report.json'));
  assert.equal(result.limit,limit);
  assert.equal(result.passed.length+result.rejected.length,3);
  return result;
}
const first=run().passed;
assert.equal(new Set(first.map(p=>p.sha)).size,3);
assert.ok(first.every(p=>p.triangles<=22000 && p.draws<=4));
assert.ok(first.every((p,i)=>!i||first[i-1].score>=p.score),'Selection ignores quality score');
assert.equal(first[0].preset.label,'Proof V4');
const limited=run(Math.min(...first.map(p=>p.bytes)));
assert.equal(limited.passed.length,1);
assert.equal(limited.rejected.length,2);
assert.equal(run(1).passed.length,0);
for(const file of ['review.html','selected.json']) assert.ok(!existsSync(root+file));
const start=performance.now();
const last=run().passed;
assert.ok(last.every(p=>p.cached));
assert.deepEqual(last.map(p=>p.sha),first.map(p=>p.sha));
assert.deepEqual(JSON.parse(read(root+'selected.json')),first[0].preset);
assert.equal(read(root+'review.html','utf8').split('data:image/jpeg').length,4);
console.log('PASS | 3 unique models | quality-ranked selection | 2 budget rejections | all-fail cleanup | cached rerun '+Math.round(performance.now()-start)+' ms');
