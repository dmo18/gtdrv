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
 await page.evaluate(()=>{const g=__rw;g.loop.stop();window.advance=n=>{for(let i=0;i<n;i++)g.step(1/60);g.draw(1,1/60)};advance(180)});
 const test=(name,ok,data)=>{console.log('OBS',name,ok,JSON.stringify(data));if(!ok)process.exitCode=1};
 for(const width of [780,915]){
 await page.setViewportSize({width,height:360});
 const hud=await page.evaluate(()=>{
 const g=__rw,c=g.city,n=c.nodes.find(q=>q.edges.some(i=>c.edges[i].name==='Washington Avenue')&&q.edges.some(i=>c.edges[i].name==='Lincoln Road'));
 g.waypoint={x:n.x,z:n.z};g.objective.refresh();advance(90);
 const el=document.querySelector('.rw-nav'),r=el.getBoundingClientRect();return [el.textContent,r.width,r.height,r.bottom];
 });
 test('nav'+width,/^[\d.]+ (ft|mi) · \S.+/.test(hud[0])&&hud[1]>0&&hud[2]<=30&&hud[3]<=90,hud);
 }
 await page.setViewportSize({width:748,height:360});
 await page.keyboard.down('ArrowUp');await page.evaluate(()=>advance(600));await page.keyboard.up('ArrowUp');
 const tap=async(sel)=>{await page.locator(sel).tap();await page.evaluate(()=>advance(2));};
 await tap('.rw-snapcam');
 const dl=page.waitForEvent('download',{timeout:90000}).catch(()=>null);
 const before=await page.evaluate(()=>__rw.phone.gallery.count);
 await tap('[data-role="pm-snap"]');
 const file=await dl;
 const sig=file?(await import('node:fs')).readFileSync(await file.path()).subarray(0,8).toString('hex'):'';
 const after=await page.evaluate(()=>__rw.phone.gallery.count);
 test('png',sig==='89504e470d0a1a0a'&&/^palmjacked-photo-\d+\.png$/.test(file.suggestedFilename())&&after===before+1,[file?.suggestedFilename(),sig,before,after]);
 await tap('[data-role="pm-exit"]');await page.evaluate(()=>__rw.menu.open());await tap('.rw-menu [data-role="replay"]');
 const shots=await page.evaluate(()=>{
 const g=__rw,p=g.replay.player,d=p.k>0?p.t/p.k:g.replay.buffer.duration,pl=p.plan;
 const at=pl?[pl.b1/2,(pl.b1+pl.b2)/2,(pl.b2+d)/2]:[.15*d,.5*d,.85*d];
 return at.map(t=>{p.t=t;advance(1);return [document.querySelector('[data-role="rp-shot"]').textContent,g.camera.position.y]});
 });
 test('shots',shots.map(x=>x[0]).join()==='Low chase,Side pan,Top orbit'&&shots[2][1]>shots[0][1]+5,shots);
 await tap('[data-role="rp-exit"]');
 await page.evaluate(()=>{const g=__rw;g.touch.setLeftHanded(true);g.touch.setHudMode('full');g.hud.setHudMode('full');g.hud.stack.reset();g.hud.setObjective(true,40,'0.4 mi');g.hud.toast('First Light',4,'objective');g.hud.toast('Pulled over! Off with a warning.',1.5,'police');g.hud.toast('Tap EXIT to get out. Walk up to anything and tap ENTER.',4.5,'hint');});
 const row=await page.evaluate(()=>{advance(1);return ['.rw-m1','.rw-m2'].map(s=>document.querySelector(s).className)});
 test('toast',row[0].includes('police')&&row[1].includes('hint'),row);
}finally{await browser.close();server.close()}
