// Development only. Never copy a candidate into the game from this command.
import { readFileSync as read, writeFileSync as write, mkdirSync, existsSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { runVehicle } from '../vehicle-lab/run.mjs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { building, vegetation, bench, engine } from './assets.mjs';

const root='scripts/asset-lab';
const presets=JSON.parse(read(root+'/presets.json'));
for(const file of readdirSync(root+'/vehicles').sort()){
  if(!file.endsWith('.json')) continue;
  const id=file.slice(0,-5);
  assert.ok(!Object.hasOwn(presets,id),'Duplicate preset '+id);
  presets[id]={kind:'vehicle'};
}
const kinds={building,vegetation,bench,engine};
function digest(data){ return createHash('sha256').update(data).digest('hex'); }

function mesh(g, spec){
  const p=g.attributes.position, triangles=p.count/3;
  assert.ok(Number.isInteger(triangles) && triangles>0 && triangles<=spec.triangleLimit,'Triangle budget');
  for(const a of Object.values(g.attributes)) assert.ok(a.count===p.count && a.array.every(Number.isFinite));
  g.computeBoundingBox();
  const {min,max}=g.boundingBox;
  assert.ok(max.x>min.x && max.y>min.y && max.z>min.z,'Collapsed mesh');
  return {data:JSON.stringify(g.toJSON()),ext:'json',metrics:{triangles,bounds:[min.toArray(),max.toArray()]}};
}

async function run(id){
  assert.ok(Object.hasOwn(presets,id) && /^[a-z0-9-]+$/.test(id),'Unknown asset '+id);
  const spec=presets[id];
  const dir='build/asset-lab/'+id+'/';
  mkdirSync(dir,{recursive:true});
  const report=dir+'report.json';
  if(spec.kind==='vehicle'){
    const info=await runVehicle(id);
    write(report,JSON.stringify(info));
    return;
  }
  assert.ok(Object.hasOwn(kinds,spec.kind));
  const inputs=[root+'/run.mjs',root+'/assets.mjs','package-lock.json'];
  if(spec.kind==='building') inputs.push('src/render/buildings.js');
  if(spec.kind==='engine') inputs.push('src/audio/engines.js','src/audio/dsp.js','src/core/rng.js');
  const key=digest(JSON.stringify([process.version,spec,...inputs.map(f=>digest(read(f)))]));
  if(existsSync(report)){
    const last=JSON.parse(read(report));
    if(last.key===key && existsSync(last.output) && digest(read(last.output))===last.sha){
      console.log(id,'cached',last.output);
      return;
    }
  }
  const result=kinds[spec.kind](spec);
  const {data,ext,metrics}=result.isBufferGeometry?mesh(result,spec):result;
  const output=dir+id+'.'+ext;
  write(output,data);
  write(report,JSON.stringify({id,key,output,sha:digest(data),bytes:Buffer.byteLength(data),...metrics}));
  console.log(id,metrics.triangles ? metrics.triangles+' triangles' : metrics.seconds.toFixed(2)+' s',output);
}
const ids=process.argv.slice(2);
for(const id of (ids.length?ids:Object.keys(presets))) {
  try { await run(id); }
  catch(err) {
    if(process.env.LAB_DEBUG) throw err;
    const lines=String(err.stderr || err.stdout || err.message).trim().split('\n');
    console.error(id+': '+(lines.reverse().find(l=>/Error:|Exception:/.test(l))||lines.at(-1)).slice(0,200));
    process.exitCode=1;
    break;
  }
}
