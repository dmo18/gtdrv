import {buildGame,serve} from '../build.mjs';
import {chromium} from 'playwright';
import {TIERS} from '../../src/core/tiers.js';
await buildGame();
const server=await serve(0),browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-precise-memory-info']});

import fs from 'node:fs';
const base=process.argv[2]==='base';
const newPage=()=>browser.newPage({viewport:{width:780,height:360},hasTouch:true,isMobile:true});
const url='http://127.0.0.1:'+server.address().port+'/';
let page=await newPage();page.setDefaultTimeout(120000);
page.on('pageerror',e=>{console.log('ERROR',String(e));process.exitCode=1});
function check(tag,r,ok){console.log('PLAY',tag,ok,JSON.stringify(r));if(!ok)process.exitCode=1}
async function ready(){
 await page.waitForFunction(()=>window.__rw?.loop.running&&!window.__rw.paused);
 await page.evaluate(()=>__rw.loop.stop());
}
try{
 if(!base)try{
 const start=Date.now();
 await page.goto(url,{waitUntil:'commit'});
 await page.locator('#play').tap();
 const tap=Date.now();
 await page.locator('.rw-touch .rw-gas:visible').first().waitFor();
 const gas=await page.locator('.rw-touch .rw-gas:visible').first().boundingBox();
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:gas.x+gas.width/2,y:gas.y+gas.height/2}]});
 await page.waitForFunction(()=>window.__rw.player.vehicle?.speed>.5);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 console.log('FIRST',Date.now()-start,Date.now()-tap,await page.evaluate(()=>[__rw.time,__rw.player.vehicle.speed]));
 await cdp.send('Emulation.setDeviceMetricsOverride',{mobile:true,deviceScaleFactor:1,width:360,height:780});
 await page.waitForFunction(()=>__rw.paused);
 await cdp.send('Emulation.setDeviceMetricsOverride',{mobile:true,deviceScaleFactor:1,width:780,height:360});
 await page.waitForFunction(()=>!__rw.paused);
 check('rotation',await page.evaluate(()=>[innerWidth,innerHeight,__rw.paused]),true);
 }catch(e){console.log("START FAIL",String(e));process.exitCode=1}
 if(!base){await page.close();page=await newPage();page.setDefaultTimeout(120000);page.on('pageerror',e=>{console.log('ERROR',String(e));process.exitCode=1})}
 if(!base)await page.addInitScript(raw=>{if(!sessionStorage.qa){localStorage.clear();localStorage.setItem('rustwater.save.v1',raw);sessionStorage.qa='1'}},fs.readFileSync('../legacy.json','utf8'));
 await page.goto(url+'?autostart',{waitUntil:'commit'});await ready();
 if(base){
 const r=await page.evaluate(()=>{
 const g=__rw;
 g.wallet.pay(100000,'Lab');
 const balance=g.wallet.balance,d=g.interiors.buyCar('streetbike',0);
 g.saveSession();
 return {balance,after:g.wallet.balance,delivery:!!d.vehicle,charged:d.charged,owned:g.wallet.owns('car-streetbike'),raw:localStorage.getItem('rustwater.save.v1')};
 });
 fs.writeFileSync('../legacy.json',r.raw);delete r.raw;check('legacy purchase',r,r.owned&&r.delivery&&r.balance-r.after===r.charged);
 }else{
 const read=()=>page.evaluate(()=>({owned:__rw.wallet.owns('car-streetbike'),balance:__rw.wallet.balance,version:__rw.progress.version}));
 const a=await read();check('migration',a,a.owned);
 const deal=await page.evaluate(()=>{
 const g=__rw;
 g.wallet.pay(100000,'Lab');const before=g.wallet.balance;
 const d=g.interiors.buyCar('sportbike',0),after=g.wallet.balance;
 g.saveSession();return {before,after,cost:d.charged,delivery:d.vehicle?.spec.id,owned:g.wallet.owns('car-sportbike')};
 });
 check('purchase',deal,deal.delivery==='sportbike'&&deal.owned&&deal.before-deal.after===deal.cost&&deal.cost>0);
 await page.reload({waitUntil:'commit'});await ready();
 const b=await page.evaluate(()=>({both:['sportbike','streetbike'].every(id=>__rw.wallet.owns('car-'+id)),balance:__rw.wallet.balance}));
 check('reload',b,b.both&&b.balance===deal.after);
 const boundary=await page.evaluate(()=>{
 const g=__rw,p=g.player;
 const x=4392.130351965363,z=-4553.643083482818,h=-1.813178657958463;
 if(p.vehicle)g.exitVehicle();
 const v=g.debug.spawnCar('sedan',x,z,h);g.enterVehicle(v);
 v.vx=11*Math.cos(h);v.vz=11*Math.sin(h);
 const c=g.input.addSource({throttle:.65,steer:-.32,brake:0});
 const trace=[];
 for(let i=0;i<480;i++){if(i===60)c.steer=0;g.step(1/60);if(i%60===59)trace.push([v.x,v.z,v.speed,v.wade,p.mode]);}
 c.throttle=0;
 return trace;
 });
 check('alton boundary',boundary,!boundary.some(x=>x[1]<-4605));
 await page.reload({waitUntil:'commit'});await ready();
 const results=await page.evaluate(()=>{
 const g=__rw,p=g.player,ctl=g.input.addSource({steer:0,throttle:0,brake:0});
 function step(n){for(let i=0;i<n;i++)g.step(1/60)}
 function press(key){g.input.press(key);g.input.release(key);step(2)}
 const out=[];
 for(let i=0;i<8;i++){const orig=p.vehicle;press('enter');const foot=p.mode==='foot';press('enter');out.push([foot,!!orig&&p.vehicle===orig]);if(!p.vehicle)break}
 const rides=[];
 for(const id of ['streetbike','sportbike','speedboat','jetski','yacht','fisher']){
 const v=g.vehicles.find(v=>v.spec?.id===id&&!v.driver&&!v.wrecked);
 if(!v){rides.push({id,absent:true});continue}
 if(p.vehicle)press('enter');
 const w=p.walker;
 w.x=w.px=v.x;w.z=w.pz=v.z+1.4;
 press('enter');const ok=p.vehicle===v,x=v.x,z=v.z;
 ctl.throttle=1;step(180);ctl.throttle=0;
 rides.push({id,ok,mode:p.mode,x,z,d:Math.hypot(v.x-x,v.z-z)});
 }
 g.police.heat.level=3;
 let units=0,stars=0;
 for(let i=0;i<900;i++){step(1);units=Math.max(units,g.police.pursuers);stars=Math.max(stars,g.police.stars)}
 return {out,rides,units,stars};
 });
 check('switch',results.out,results.out.length===8&&results.out.every(x=>x.every(Boolean)));
 check('boarding',results.rides,results.rides.every(x=>!x.absent&&x.ok&&x.d>1));
 check('pursuit',[results.units,results.stars],results.units>0&&results.stars>0);
 }
}finally{await browser.close();server.close()}
