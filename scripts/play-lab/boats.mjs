import {buildGame,serve} from '../build.mjs';
import {chromium} from 'playwright';
await buildGame();
const server=await serve(0),browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-precise-memory-info']});

const page=await browser.newPage({viewport:{width:748,height:360},hasTouch:true,isMobile:true});
page.setDefaultTimeout(120000);
page.on('pageerror',e=>{console.log('ERROR',String(e));process.exitCode=1});
try{
 await page.goto('http://127.0.0.1:'+server.address().port+'/?autostart',{waitUntil:'commit'});
 await page.waitForFunction(()=>window.__rw?.loop.running&&!window.__rw.paused);
 await page.waitForFunction(()=>!__rw.fleet||__rw.fleet.ready,null,{timeout:180000});
 await page.evaluate(()=>{__rw.loop.stop();window.ctl=__rw.input.addSource({steer:0,throttle:0,brake:0})});
 console.log("FLEET",await page.evaluate(()=>__rw.vehicles.filter(v=>v.kind==='boat'||v.spec?.body==='bike').map(v=>[v.spec.id,v.speed,!!v.driver])));
 for(const id of ['streetbike','sportbike','speedboat','jetski','yacht','fisher']){
 // Restore parked positions so a previous ride cannot displace the next target.
 if(id!=='streetbike'){
   await page.reload({waitUntil:'commit'});
   await page.waitForFunction(()=>window.__rw?.loop.running&&!__rw.paused&&(!__rw.fleet||__rw.fleet.ready),null,{timeout:180000});
   await page.evaluate(()=>{__rw.loop.stop();window.ctl=__rw.input.addSource({steer:0,throttle:0,brake:0})});
 }
 const r=await page.evaluate(id=>{
 const g=__rw,p=g.player,w=p.walker;
 const step=n=>{for(let i=0;i<n;i++)g.step(1/60)};
 const press=key=>{g.input.press(key);g.input.release(key);step(2)};
 const list=g.vehicles.filter(v=>v.spec?.id===id&&!v.driver&&!v.wrecked&&Math.abs(v.speed)<4);
 const picked=new Set();
 for(const v of list){
 if(p.vehicle){press('enter');if(p.vehicle)return {id,blocked:p.mode}}
 for(const radius of [2,3,4,5,6,7,8,9,10,11,12])for(let k=0;k<12;k++){
 const a=k*Math.PI/6,x=v.x+Math.cos(a)*radius,z=v.z+Math.sin(a)*radius;
 if(!g.city.isGround(x,z))continue;
 w.x=w.px=x;w.z=w.pz=z;w.vx=w.vz=0;
 step(1);picked.add(p.near?.spec.id);
 if(p.near!==v)continue;
 press('enter');
 if(p.vehicle!==v)return {id,wrong:p.vehicle?.spec.id,x,z};
 const start=[v.x,v.z];ctl.throttle=1;step(180);ctl.throttle=0;
 const d=Math.hypot(v.x-start[0],v.z-start[1]),speed=v.speed;
 press('enter');
 return {id,x,z,start,d,speed,exit:p.mode,errors:g.errors.count};
 }}
 return {id,locations:list.map(v=>[v.x,v.z]),picked:[...picked]};
 },id);
 console.log('RIDE',JSON.stringify(r));if(!(r.d>1&&r.exit==='foot'&&!r.errors))process.exitCode=1;
 }
}finally{await browser.close();server.close()}

