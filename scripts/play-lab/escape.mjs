import {buildWorld} from '../collision-sweep.mjs';
import {createVehicle,stepVehicle} from '../../src/entities/vehicle.js';
import {REGIONS} from '../longdrive.mjs';
import fs from 'node:fs';
const record=process.argv[2]==='base',path='../escape.json',base=record?{}:JSON.parse(fs.readFileSync(path));
let tests=0,exits=0,added=0;
for(const id of [...REGIONS,'south-beach']){
 const W=buildWorld(id),{roadEnds,nodes,edges,crop}=W.city;
 const outside=(x,z)=>Math.max(crop.x0-x,x-crop.x1,crop.z0-z,z-crop.z1);
 for(const re of roadEnds){
 const b=re.barrier,key=id+'/'+re.edge+'/'+re.node;
 if(record)base[key]={b,paths:{}};
 else if(Math.hypot(b.x-base[key].b.x,b.z-base[key].b.z)<.01)continue;
 const e=edges[re.edge],a=nodes[re.node],o=nodes[e.a===re.node?e.b:e.a];
 const h=Math.atan2(a.z-o.z,a.x-o.x),d=Math.min(e.length*.85,22);
 const x=a.x-d*Math.cos(h),z=a.z-d*Math.sin(h);
 if(outside(x,z)>0)continue;
 for(const steer of [-.65,-.32,-.16,0,.16,.32,.65]){
 const v=createVehicle('sedan',x,z,h);v.vx=Math.cos(h)*11;v.vz=Math.sin(h)*11;W.world.crafts=[v];
 let far=0;
 for(let i=0;i<300;i++){
 W.world.time=i/60;
 stepVehicle(v,{steer:i<60?steer:0,throttle:.65,brake:0},1/60,W.world);
 far=Math.max(far,outside(v.x,v.z));
 if(far>30)break;
 }
 if(record){base[key].paths[steer]=far;continue}
 tests++;
 if(far>30){exits++;const old=base[key].paths[steer];
 if(old<=30)added++;
 console.log('BEYOND',key,JSON.stringify({road:re.road,x,z,h,steer,old,end:[v.x,v.z],wade:v.wade}));
 }
 }
 }}
if(record)fs.writeFileSync(path,JSON.stringify(base));else {console.log('BOUNDARY',{tests,exits,added});if(exits)process.exitCode=1}
