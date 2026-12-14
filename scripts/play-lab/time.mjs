import {createLoop} from '../../src/core/loop.js';
let frame;
globalThis.requestAnimationFrame=fn=>{frame=fn;return 1};
globalThis.cancelAnimationFrame=()=>{};
let delayed=false;
for(const late of [0,100,500,2000,49475]){
 let now=86402,steps=0,renders=0,first;
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
 const loop=createLoop({fixedUpdate:()=>steps++,render:()=>renders++,getPace:()=>1/60});
 loop.start();frame(now-late);
 for(let i=1;!steps&&i<600;i++){now+=500;frame(now);if(steps)first=i}
 console.log({late,first,steps,renders});
 if(!steps||first>1)delayed=true;
 loop.stop();
}
import {createAdaptiveRes} from '../../src/render/adaptres.js';
let t=0,calls=0;
const loop=createLoop({clock:()=>t,fixedUpdate:()=>{calls++;t+=.014},render:()=>{}});
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>0}});
loop.start();
for(let i=1;i<=120;i++)frame(i*65);
console.log('BUSY',calls);
loop.stop();
const c=createAdaptiveRes({max:2.25,min:1.25,start:1.85});
let shedAt=0,backAt=0;
for(let i=1;i<=100;i++){c.update(.065,.044);if(c.shed&&!shedAt)shedAt=i*.065}
const scale=c.scale;
for(let i=1;i<=7200;i++){c.update(1/60,.008);if(shedAt&&!c.shed&&!backAt)backAt=i/60}
console.log('RECOVERY',{shedAt,scale,backAt});
if(process.argv[2]==='candidate'&&(delayed||!shedAt||!backAt||calls>240))process.exitCode=1;
