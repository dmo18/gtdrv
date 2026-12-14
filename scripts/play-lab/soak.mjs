import {buildGame,serve} from '../build.mjs';
import {chromium} from 'playwright';
import {TIERS} from '../../src/core/tiers.js';
await buildGame();
const server=await serve(0),browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-precise-memory-info']});
try{
for(const [tier,q] of Object.entries({Low:.75,Normal:1,High:1.25})){
 const page=await browser.newPage({viewport:{width:915,height:412},hasTouch:true,isMobile:true});
 page.on('pageerror',e=>{console.log('ERROR',String(e));process.exitCode=1});
 try{
 await page.addInitScript(q=>localStorage.setItem('rustwater.save.v1',JSON.stringify({settings:{quality:q,qualityBenchmarked:true}})),q);
 const start=Date.now();
 await page.goto('http://127.0.0.1:'+server.address().port+'/?autostart',{waitUntil:'commit'});
 await page.waitForFunction(()=>window.__rw?.loop.running&&window.__rw.graphics?.warmDone!==false,null,{timeout:150000});
 const ms=Date.now()-start;
 const r=await page.evaluate(()=>{
 const g=window.__rw;g.loop.stop();
 for(let i=0;i<120;i++)g.step(1/60);
 g.draw(1,0);g.draw(1,0);
 const info=g.renderer.info;
 return {q:g.quality,calls:info.render.calls,triangles:info.render.triangles,programs:info.programs.length,region:g.city.mapId};
 });
 const ok=r.q===q&&Object.keys(r).filter(k=>['calls','triangles','programs'].includes(k)).every(k=>r[k]<=TIERS[tier][k]);
 console.log('BUDGET',tier,ms,ok,JSON.stringify(r));if(!ok)process.exitCode=1;
 if(tier!=='Normal')continue;
 const session=await page.context().newCDPSession(page);
 await page.evaluate(()=>{window.ctrl=__rw.input.addSource({steer:0,throttle:0,brake:0});});
 for(let n=0;n<10;n++){
 const a=await page.evaluate(n=>{
 const g=__rw,t=g.time,b=performance.now(),p=g.player;
 let distance=0,reverse=0,max=0,peak=0;
 for(let i=0;i<1800;i++){
 const x=p.x,z=p.z;
 ctrl.throttle=i%600<360?1:0;ctrl.brake=1-ctrl.throttle;ctrl.steer=Math.sin((n*1800+i)/100)*.35;
 const u=performance.now();g.step(1/60);peak=Math.max(peak,performance.now()-u);
 distance+=Math.hypot(p.x-x,p.z-z);reverse=Math.min(reverse,p.vehicle?.speed||0);max=Math.max(max,p.vehicle?.speed||0);
 }
 const cpu=performance.now()-b;g.draw(1,1/60);
 return {dt:g.time-t,cpu,peak,distance,max,reverse,mode:p.mode,vehicles:g.vehicles.length,calls:g.renderer.info.render.calls,frame:g.drawn,lost:g.renderer.getContext().isContextLost(),errors:g.errors.count};
 },n);
 await session.send('HeapProfiler.collectGarbage');
 a.heap=Math.round((await session.send('Runtime.getHeapUsage')).usedSize/1048576);
 console.log('SESSION',n,JSON.stringify(a));
 if(a.lost||a.dt<29||!Number.isFinite(a.distance)||a.errors>0)process.exitCode=1;
 }
 await page.setViewportSize({width:412,height:915});await page.setViewportSize({width:915,height:412});
 console.log('SWITCH',JSON.stringify(await page.evaluate(()=>{
 const g=__rw,p=g.player,results=[];
 ctrl.steer=ctrl.brake=0;ctrl.throttle=1;
 const targets=g.vehicles.filter(v=>v.spec?.body==='bike'||v.kind==='boat'||['plane','heli'].includes(v.kind));
 const ids=[...new Set(targets.map(v=>v.spec?.id))];
 for(const id of ids){
 const v=targets.find(v=>v.spec?.id===id&&!v.driver);if(!v)continue;
 if(p.vehicle){p.vehicle.driver=null;p.vehicle=null;g.setPlayerMode('foot')}
 p.walker.x=p.walker.px=v.x;p.walker.z=p.walker.pz=v.z;
 g.enterVehicle(v);const x=v.x,z=v.z;
 for(let i=0;i<240;i++)g.step(1/60);
 results.push([id,p.mode,p.vehicle===v,Math.round(Math.hypot(v.x-x,v.z-z))]);
 }
 return {ids,results,viewport:[innerWidth,innerHeight]};
 })));
 }catch(e){console.log('FAILED',tier,String(e));process.exitCode=1}finally{await page.close()}
}
}finally{await browser.close();server.close()}
