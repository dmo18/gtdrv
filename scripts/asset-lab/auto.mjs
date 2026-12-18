// Offline candidate search. No production writes or automatic promotion.
import {readFileSync as read,writeFileSync as write,mkdirSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,relative} from 'node:path';
import assert from 'node:assert/strict';
import {requireSetup,short,displayName,paletteFit} from './common.mjs';
import {VEHICLE_SPECS} from '../../src/entities/vehicle.js';
import {wheelLayout} from '../../src/render/carbody.js';

const designs=JSON.parse(read('scripts/asset-lab/designs.json'));
const legacy={classic:'classic-muscle',exotic:'sports',utility:'suv'};
const profiles=[
  {name:'touring',wheel:'dish',bars:[9,4,21]},
  {name:'sport',wheel:'split',bars:[6,3,15]},
  {name:'light',wheel:'stock',bars:[5,2,11]},
];
const FAMILIES=['classic','exotic','utility'];
// Weighted quality score. Invalid candidates are rejected by the generator before this runs.
export const WEIGHTS={proportion:.3,geometry:.2,distinct:.15,color:.15,placement:.1,efficiency:.1};
export function distinctness(p,key){
  let best=1;
  for(const [name,d] of Object.entries(designs)){
    if(name===key||name[0]==='_') continue;
    const diffs=Object.entries(d.targets).map(([k,[lo,hi]])=>Math.abs(p[k]-(lo+hi)/2)/((lo+hi)/2));
    best=Math.min(best,Math.min(1,diffs.reduce((a,b)=>a+b,0)/diffs.length/.15));
  }
  return best;
}
export function quality(qa,look,triangles,bytes,key){
  const parts={...qa.scores,distinct:distinctness(qa.metrics.proportions,key),color:look,
    efficiency:Math.max(0,1-.5*triangles/22000-.5*bytes/200000)};
  const total=Object.entries(WEIGHTS).reduce((sum,[k,w])=>sum+w*parts[k],0);
  return {total:Math.round(total*1000)/1000,parts:Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,Math.round(v*1000)/1000]))};
}
// fit: a production side profile (scripts/vehicle-lab/profile.mjs) plus its spec id.
// The candidate then uses that car's own chassis, ride height, belt and cabin
// stations, and its proportion targets become the production ratios, so ranking
// rewards staying true to the car it would replace.
export function recipe(key,id,i,seed,title,scale=1,fit=null){
  const d=designs[key],p=profiles[i];
  const base=JSON.parse(read('scripts/asset-lab/vehicles/'+d.base+'.json'));
  const c={...base,...d.set,id,label:displayName(id,title),chassis:d.chassis,design:key,targets:d.targets,
    paint:d.paints[(seed[0]+i)%d.paints.length],factoryFinish:d.finishes[i],
    wheelStyle:d.set?.wheelStyle||p.wheel,blackout:i===1||!!d.set?.blackout,
    grilleBars:p.bars[FAMILIES.indexOf(d.set?.family||base.family)],spokes:[5,5,7][i],segments:[36,36,32][i]};
  for(const k of Object.keys(c)) if(c[k]===null) delete c[k];
  // Plain classic grilles (no street pack) allow at most five bars.
  if(c.family==='classic'&&!c.streetPack) c.grilleBars=Math.min(c.grilleBars,5);
  // Stable per-ID changes within the family envelope; scale shrinks them on correction retries.
  const delta=(n,range)=>scale*range*(seed[n]/127.5-1);
  c.sweep+=delta(1,.016);
  c.fall=Math.max(0,c.fall+delta(2,.012));
  c.crown+=delta(3,.006)+scale*(i===1?.009:i===2?-.007:0);
  c.waist+=i===1?.009*scale:0;
  c.roofWidth+=delta(4,.014)-scale*i*.012;
  c.cabin=c.cabin.map((x,k)=>x+scale*(k===2?-.04*i:k===1?.025*i:0));
  const k=fit?VEHICLE_SPECS[fit.specId].length/fit.length:1;
  if(fit){
    c.chassis=fit.specId; c.height=fit.height;
  }
  if(fit&&!fit.dimsOnly){
    c.belt=fit.belt; c.sill=fit.sill;
    // The generator's hood rides about 0.11 m above its belt; drop it to the production hood.
    // Production head lamp line (profile.mjs); the generator keeps it below the hood.
    if(fit.headLamp!=null) c.lampY=fit.headLamp;
    c.noseDrop=fit.hood>c.belt-.3?Math.round(Math.min(.2,Math.max(0,c.belt+.11-fit.hood))*1000)/1000:0;
    // A pickup bed floor stays above the tyres on this chassis.
    if(typeof c.accessories?.bed==='number'){
      const {wr}=wheelLayout(VEHICLE_SPECS[fit.specId]);
      c.accessories={...c.accessories,bed:Math.round(Math.min(c.accessories.bed,c.belt-2*wr-.04)*1000)/1000};
    }
    // Production cabin, with only a small variant spread (no roof stretch).
    c.cabin=fit.cabin.map((x,n)=>Math.round((x*k+scale*(n===1?.012:n===2?-.012:0)*i)*1000)/1000);
    c.targets=Object.fromEntries(Object.keys(d.targets).concat(['roof','greenhouse']).filter((v,n,a)=>a.indexOf(v)===n)
      .map(t=>{const v=t==='stance'?VEHICLE_SPECS[fit.specId].width/fit.height:fit.ratios[t];return [t,[+(v-.035).toFixed(3),+(v+.035).toFixed(3)]];}));
  }
  // Load bodies fitted from the production van or truck (profile.mjs probeEquipment).
  if(fit&&!fit.dimsOnly&&fit.blind!=null){
    c.blind=Math.round(fit.blind*k*1000)/1000;
    // Keep the load box's tail inside the rolled rear corner.
    c.cabin=[c.cabin[0]+.06,c.cabin[1]+.06,c.cabin[2],c.cabin[3]];
  }
  if(fit&&!fit.dimsOnly&&fit.cargo){
    // The box floor stays above the tyres (the lower body keeps the arches).
    const {wr}=wheelLayout(VEHICLE_SPECS[fit.specId]);
    c.cargo={x:Math.round(fit.cargo.x*k*1000)/1000,floor:Math.round(Math.max(fit.cargo.floor,2*wr+.08)*1000)/1000};
    c.roofHeight=Math.round((fit.glassTop+.04)*1000)/1000;
  }
  c.heightRange=[c.height-.05,c.height+.1];
  if(c.streetPack) c.streetPack={...c.streetPack,scoop:Math.min(.15,c.streetPack.scoop*[1,1.6,0][i]),
    spoiler:Math.min(.12,c.streetPack.spoiler*[1,1.5,0][i]),sideStripe:i!==0&&c.streetPack.sideStripe!==false};
  if(c.performance) c.performance={...c.performance,satinHood:i===1,
    extractors:[3,5,2][i],projectors:[2,3,1][i],ducktail:[.04,.086,.025][i]};
  return c;
}

export async function main([family,id,budget='199999',title,...extra]){
  // --fit=<spec> fits the whole profile; --fit=<spec>:dims only the chassis and height
  // (for a car whose game body differs from its authored model, e.g. Tidewinder).
  const [fitArg,fitMode]=extra[0]?.startsWith('--fit=')?extra.shift().slice(6).split(':'):[null];
  const key=legacy[family]||family;
  assert.ok(Object.hasOwn(designs,key) && key[0]!=='_' && /^[a-z][a-z0-9-]{1,39}$/.test(id||'') && !extra.length,
    'Usage: node scripts/asset-lab/auto.mjs '+Object.keys(designs).filter(k=>k[0]!=='_').join('|')+' new-id [maxGzipBytes] ["Display Name"]');
  assert.ok(title===undefined || /^[\w .'&-]{1,32}$/.test(title),'Display name: 1 to 32 letters, digits, spaces or .\'&-');
  requireSetup();
  const {runVehicle}=await import('../vehicle-lab/run.mjs');
  const limit=Number(budget);
  assert.ok(Number.isInteger(limit)&&limit>0&&limit<200000,'Budget must be 1 to 199999 bytes');
  const root=join('build/asset-lab-v5',key,id);
  mkdirSync(root,{recursive:true});
  for(const file of ['review.html','report.json','selected.json']) rmSync(join(root,file),{force:true});
  const seed=createHash('sha256').update(id).digest();
  let fit=null;
  if(fitArg){
    const {measureProduction}=await import('../vehicle-lab/profile.mjs');
    fit=await measureProduction(fitArg);
    assert.ok(fit,'No production model for '+fitArg);
    fit.specId=fitArg; fit.dimsOnly=fitMode==='dims';
  }
  const passed=[],rejected=[];
  const started=Date.now();
  for(const [i,{name}] of profiles.entries()){
    const dir=join(root,name);
    mkdirSync(dir,{recursive:true});
    // Bounded correction: a failed variant is regenerated closer to the family template.
    let reason;
    for(const scale of [1,.5,0]){
      const preset=recipe(key,id,i,seed,title,scale,fit);
      write(join(dir,'preset.json'),JSON.stringify(preset,null,2)+'\n');
      try{
        const r=await runVehicle(id,null,dir);
        assert.ok(r.gzipBytes<=limit,'Over compressed budget');
        const model=join(r.dir,id+'.gen.js');
        const sha=createHash('sha256').update(read(model)).digest('hex');
        assert.ok(!passed.some(p=>p.sha===sha),'Duplicate geometry');
        const look=paletteFit(preset),q=quality(r.qa,look,r.triangles,r.gzipBytes,key);
        passed.push({name,sha,score:q.total,parts:q.parts,look,retries:[1,.5,0].indexOf(scale),triangles:r.triangles,bytes:r.gzipBytes,draws:r.drawCalls,
          cached:r.cached,path:relative(root,r.dir),preset});
        reason=null; break;
      }catch(e){
        if(process.env.LAB_DEBUG) console.error(e);
        reason=short(e.message,140);
      }
    }
    if(reason) rejected.push({name,reason});
  }
  // Budget and QA are hard gates above; survivors rank by weighted quality, then size.
  passed.sort((a,b)=>b.score-a.score||a.bytes-b.bytes||a.triangles-b.triangles);
  write(join(root,'report.json'),JSON.stringify({design:key,limit,seconds:(Date.now()-started)/1000,passed,rejected},null,2));
  assert.ok(passed.length,'No candidates passed. See '+root+'/report.json');
  const best=passed[0];
  const cards=passed.map(p=>{
    const jpg=read(join(root,p.path,'preview.jpg')).toString('base64');
    return '<article><h2>'+p.name+(p===best?' · selected':'')+'</h2><img src="data:image/jpeg;base64,'+jpg+'"><p>'+'score '+p.score+' · '+p.triangles+' triangles · '+p.bytes+' B gzip · '+p.draws+' draws</p><a href="'+p.path+'/review.html">Rotate</a> · <a href="'+p.name+'/preset.json">Preset</a></article>';
  });
  write(join(root,'review.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#161329;color:white;font:16px system-ui;margin:3%}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(410px,100%),1fr));gap:20px}img{width:100%}a{color:#7fecd4}</style><h1>'+id+' / review</h1><main>'+cards.join('')+'</main>');
  write(join(root,'selected.json'),JSON.stringify(best.preset,null,2)+'\n');
  console.log(passed.length+'/3 passed, '+passed.filter(p=>p.cached).length+' cached | '+key+' selected '+best.name+' score '+best.score+' '+best.bytes+' B | '+root+'/review.html');
}
if(process.argv[1]?.endsWith('auto.mjs')) main(process.argv.slice(2)).catch(e=>{console.error(process.env.LAB_DEBUG?e:short(e.message));process.exitCode=1;});
