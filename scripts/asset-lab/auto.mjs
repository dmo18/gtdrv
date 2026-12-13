// Offline candidate search. No production writes or automatic promotion.
import {readFileSync as read,writeFileSync as write,mkdirSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,relative} from 'node:path';
import assert from 'node:assert/strict';
import {runVehicle} from '../vehicle-lab/run.mjs';

const templates={classic:'cinder',exotic:'serein',utility:'meridian'};
const colors=['ff671f','186b75','921a36','392965','e5ab22','297abb','c5c9d1','132035'];
const profiles=[
  {name:'touring',wheel:'dish',finish:1,bars:[9,4,21]},
  {name:'sport',wheel:'split',finish:4,bars:[6,3,15]},
  {name:'light',wheel:'stock',finish:1,bars:[5,2,11]},
];
function recipe(base,id,i,seed){
  const p=profiles[i], family=base.family;
  const c={...base,id,label:id.replaceAll('-',' '),paint:colors[(seed[0]+3*i)%colors.length],
    wheelStyle:p.wheel,factoryFinish:p.finish,blackout:i===1,
    grilleBars:p.bars[Object.keys(templates).indexOf(family)],
    spokes:[5,5,7][i],segments:[36,36,32][i]};
  // Stable per-ID changes within the donor envelope.
  const delta=(n,range)=>range*(seed[n]/127.5-1);
  c.sweep+=delta(1,.016);
  c.fall+=delta(2,.012);
  c.crown+=delta(3,.006)+(i===1?.009:i===2?-.007:0);
  c.waist+=i===1?.009:0;
  c.roofWidth+=delta(4,.014)-i*.012;
  c.cabin=base.cabin.map((x,k)=>x+(k===2?-.055*i:k===1?.032*i:0));
  if(base.streetPack) c.streetPack={...base.streetPack,scoop:[.057,.12,0][i],
    spoiler:[.042,.1,0][i],sideStripe:i!==0,grilleDepth:[.03,.055,.021][i]};
  if(base.performance) c.performance={...base.performance,satinHood:i===1,
    extractors:[3,5,2][i],projectors:[2,3,1][i],ducktail:[.04,.086,.025][i]};
  return c;
}

async function main([family,id,budget='199999',...extra]){
  assert.ok(Object.hasOwn(templates,family) && /^[a-z][a-z0-9-]{1,39}$/.test(id||'') && !extra.length,
    'Usage: node scripts/asset-lab/auto.mjs classic|exotic|utility new-id [maxGzipBytes]');
  const limit=Number(budget);
  assert.ok(Number.isInteger(limit)&&limit>0&&limit<200000,'Budget must be 1 to 199999 bytes');
  const base=JSON.parse(read('scripts/asset-lab/vehicles/'+templates[family]+'.json'));
  const root=join('build/asset-lab-v4',family,id);
  mkdirSync(root,{recursive:true});
  for(const file of ['review.html','report.json','selected.json']) rmSync(join(root,file),{force:true});
  const seed=createHash('sha256').update(id).digest();
  const passed=[],rejected=[];
  for(const [i,{name}] of profiles.entries()){
    const dir=join(root,name),preset=recipe(base,id,i,seed);
    mkdirSync(dir,{recursive:true});
    write(join(dir,'preset.json'),JSON.stringify(preset,null,2)+'\n');
    try{
      const r=await runVehicle(id,null,dir);
      assert.ok(r.gzipBytes<=limit,'Over compressed budget');
      const model=join(r.dir,id+'.gen.js');
      const sha=createHash('sha256').update(read(model)).digest('hex');
      assert.ok(!passed.some(p=>p.sha===sha),'Duplicate geometry');
      passed.push({name,sha,triangles:r.triangles,bytes:r.gzipBytes,draws:r.drawCalls,
        cached:r.cached,path:relative(root,r.dir),preset});
    }catch(e){
      if(process.env.LAB_DEBUG) console.error(e);
      rejected.push({name,reason:e.message.split('\n')[0].slice(0,110)});
    }
  }
  passed.sort((a,b)=>a.bytes-b.bytes||a.triangles-b.triangles);
  write(join(root,'report.json'),JSON.stringify({limit,passed,rejected},null,2));
  assert.ok(passed.length,'No candidates passed. See '+root+'/report.json');
  const best=passed[0];
  const cards=passed.map(p=>{
    const jpg=read(join(root,p.path,'preview.jpg')).toString('base64');
    return '<article><h2>'+p.name+(p===best?' · smallest':'')+'</h2><img src="data:image/jpeg;base64,'+jpg+'"><p>'+p.triangles+' triangles · '+p.bytes+' B gzip · '+p.draws+' draws</p><a href="'+p.path+'/review.html">Rotate</a> · <a href="'+p.name+'/preset.json">Preset</a></article>';
  });
  write(join(root,'review.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#161329;color:white;font:16px system-ui;margin:3%}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(410px,100%),1fr));gap:20px}img{width:100%}a{color:#7fecd4}</style><h1>'+id+' / review</h1><main>'+cards.join('')+'</main>');
  write(join(root,'selected.json'),JSON.stringify(best.preset,null,2)+'\n');
  console.log(passed.length+'/3 passed, '+passed.filter(p=>p.cached).length+' cached | '+best.name+' '+best.bytes+' B | '+root+'/review.html');
}
main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
