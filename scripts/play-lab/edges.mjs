import {buildWorld} from '../collision-sweep.mjs';
import {createVehicle,stepVehicle} from '../../src/entities/vehicle.js';
import {REGIONS} from '../longdrive.mjs';
import fs from 'node:fs';
const record=process.argv[2]==='base',path='../ends.json',base=record?{}:JSON.parse(fs.readFileSync(path));
let moved=0, tests=0, escaped=0, missed=0, sites=0;
for(const id of [...REGIONS,'south-beach']){
 const W=buildWorld(id), {roadEnds,nodes,edges}=W.city;
 function drive(spec,x,z,h,length){
 const v=createVehicle(spec,x,z,h),u=Math.cos(h),w=Math.sin(h);
 v.vx=8*u;v.vz=8*w;W.world.crafts=[v];
 let best=0,impact=0;
 for(let i=0;i<180;i++){
 W.world.time=i/60;
 stepVehicle(v,{steer:0,throttle:.55,brake:0},1/60,W.world);
 best=Math.max(best,(v.x-x)*u+(v.z-z)*w);
 impact=Math.max(impact,v.impact||0);
 if(best>=length)break;
 }
 return {pass:best>=length,best:+best.toFixed(2),impact:+impact.toFixed(2)};
 }
 if(id==='miami-beach'){
 const e=edges[1884];console.log('LINK',e.length,e.width,nodes[e.a].x,nodes[e.a].z,nodes[e.b].x,nodes[e.b].z);
 for(const spec of ['sedan','truck'])for(const dir of [1,-1]){
 const a=nodes[dir===1?e.a:e.b],b=nodes[dir===1?e.b:e.a],h=Math.atan2(b.z-a.z,b.x-a.x);
 for(const off of [0,e.width*.22,-e.width*.22]){
 const r=drive(spec,a.x-Math.sin(h)*off,a.z+Math.cos(h)*off,h,e.length);
 console.log('PATH',spec,dir,off,r);
 if(!record&&!off&&!r.pass)process.exitCode=1;
 }
 }}
 if(record){base[id]=roadEnds;continue}
 for(const re of roadEnds){
 const b=re.barrier,a=base[id].find(x=>x.edge===re.edge&&x.node===re.node).barrier;
 if(Math.hypot(b.x-a.x,b.z-a.z)<.01)continue;
 moved++;
 const u=Math.cos(b.heading),w=Math.sin(b.heading),posts=W.statics.circles.filter(c=>c.tag==='barrier'&&Math.abs((c.x-b.x)*u+(c.z-b.z)*w)<.01&&Math.abs((c.z-b.z)*u-(c.x-b.x)*w)<=b.w/2+.01);
 if(posts.length<Math.ceil(b.w)+1)missed++;
 let count=0;
 for(const spec of ['sedan','truck'])for(const ratio of [-.45,0,.45]){
 const off=ratio*re.width;
 const r=drive(spec,b.x-u*8-w*off,b.z-w*8+u*off,b.heading,10);
 tests++;
 if(r.pass){escaped++;count++;console.log('ESCAPE',id,re.edge,spec,ratio,r)}
 }
 let side=0;
 for(const sign of [-1,1]){
 const off=sign*(b.w/2+2.5);
 const r=drive('sedan',b.x-u*8-w*off,b.z-w*8+u*off,b.heading,15);
 if(r.pass)side++;
 }
 if(side)sites++;
 console.log('ROW',id,re.edge,b.x,b.z,posts.length,count,side);
 }}
if(record)fs.writeFileSync(path,JSON.stringify(base));
else {console.log('ENDCHECK',{moved,tests,escaped,missed,sites});if(!moved||escaped||missed)process.exitCode=1}
