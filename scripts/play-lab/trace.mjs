import {buildWorld} from '../collision-sweep.mjs';
import {runLongDrive,REGIONS} from '../longdrive.mjs';
import {generateCity} from '../../src/world/citygen.js';
import fs from 'node:fs';
const coords=[["miami-beach",4823.1,584.9],["miami-downtown",-714.7,711.3],["miami-south",-2657.5,1909.6],["miami-south",-2572.7,3043.6],["miami-south",-1133.2,2031.4],["miami-west",-4302.8,-465.8],["miami-west",-4287.6,-783.5],["miami-west",-4150.3,751.5],["miami-west",-2784.9,704.6],["miami-west",-2759.5,1456.1],["miami-west",-2451.7,690.9]];
if(!process.argv[2]||process.argv[2]==='trace')for(const id of [...REGIONS,'south-beach']){
 const W=buildWorld(id);
 const {city}=W;
 for(const [map,x,z] of coords.filter(c=>c[0]===id)){
 const matches=[...city.props,...city.signals].filter(p=>Math.hypot(p.x-x,p.z-z)<.1);
 console.log('OBJECT',map,x,z,matches.map(p=>p.type||'signal'));
 }
 for(const [map,seed,end] of [['miami-north',2,190800],['south-beach',2,658800],['miami-downtown',7,270801]]){
 if(map!==id)continue;
 const frames=[],edges=new Set();let stopped=0,meters=0,previous;
 runLongDrive(W,{region:id,seed,spec:'sedan',km:82,until:end+1,onStep(i,v,d){
 if(i<end-7200)return;
 if(previous)meters+=Math.hypot(v.x-previous[0],v.z-previous[1]);previous=[v.x,v.z];
 if(Math.abs(v.speed)<.5)stopped++;
 edges.add(d.e0);
 if(i%600===0||i===end)frames.push([i,+v.x.toFixed(1),+v.z.toFixed(1),+v.speed.toFixed(1),d.e0,d.e1,+d.targetSpeed.toFixed(1),d.pause,Number.isFinite(d.obsGap)?d.obsGap:null]);
 }});
 console.log('HISTORY',map,JSON.stringify({meters,stopped:stopped/60,edges:[...edges],frames}));
 }
}
const all=[];
for(const seed of JSON.parse(fs.readFileSync(new URL("./target.json",import.meta.url))).seeds)for(const spec of ['sedan','truck']){
 const W=buildWorld('island',generateCity());
 const r=runLongDrive(W,{region:'island',seed,spec,km:12});
 console.log('ISLAND',seed,spec,r.km,JSON.stringify(r.counts),JSON.stringify(r.glitches.slice(0,1)));
 all.push(...r.glitches);
 if(r.km<11.9||r.glitches.length)process.exitCode=1;
}
fs.writeFileSync('../island.json',JSON.stringify(all));
