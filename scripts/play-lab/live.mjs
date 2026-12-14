import {buildGame,serve} from '../build.mjs';
import {chromium} from 'playwright';
await buildGame();
const server=await serve(0),browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-precise-memory-info']});

const page=await browser.newPage({viewport:{width:780,height:360},hasTouch:true,isMobile:true});
page.setDefaultTimeout(120000);
page.on('pageerror',e=>{console.log('ERROR',String(e));process.exitCode=1});
try{
 await page.goto('http://127.0.0.1:'+server.address().port+'/?autostart',{waitUntil:'commit'});
 await page.waitForFunction(()=>window.__rw?.loop.running&&!window.__rw.paused);
 await page.evaluate(()=>__rw.menu.open());
 await page.getByRole('tab',{name:'Settings',exact:true}).tap();
 await page.locator('.rw-menu-groups [data-group="display"]').tap();
 const measure=()=>page.evaluate(async()=>{
 await document.fonts.ready;
 const body=document.querySelector('.rw-menu-body');
 return {w:innerWidth,h:innerHeight,overflow:body.scrollHeight-body.clientHeight,font:getComputedStyle(body).fontFamily,
 bad:[...document.querySelectorAll('.rw-menu button')].filter(b=>b.offsetWidth).filter(b=>{const r=b.getBoundingClientRect();return r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1||r.height<47.5||r.width<47.5}).map(x=>x.textContent)};
 });
 for(const mode of ['display','sound']){
 if(mode==='sound')await page.locator('[data-role="soundtest"]').tap();
 for(const width of [780,748,640]){
 await page.setViewportSize({width,height:360});
 await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
 const m=await measure();console.log('LAYOUT',mode,JSON.stringify(m));if(m.bad.length||m.overflow>1)process.exitCode=1;
 }
 await page.setViewportSize({width:780,height:360});
 }
 if(!process.argv.includes('--settings-only')){
 await page.locator('.rw-menu-back').tap();
 await page.evaluate(()=>{if(__rw.paused){__rw.input.press('pause');__rw.input.release('pause')}});
 await page.waitForFunction(()=>!__rw.paused);
 const session=await page.context().newCDPSession(page);
 await session.send('Page.setWebLifecycleState',{state:'frozen'});
 await new Promise(r=>setTimeout(r,1800));
 await session.send('Page.setWebLifecycleState',{state:'active'});
 console.log('WAKE',await page.evaluate(()=>[document.hidden,__rw.paused,__rw.time]));
 await page.evaluate(()=>{if(__rw.paused){__rw.input.press('pause');__rw.input.release('pause')}});
 await page.waitForFunction(()=>!__rw.paused);
 await page.evaluate(()=>{const a=window.stats={last:performance.now(),times:[]};function tick(){const t=performance.now();a.times.push(t-a.last);a.last=t;requestAnimationFrame(tick)}requestAnimationFrame(tick)});
 let last=0;
 for(let i=0;i<6;i++){
 const key=i%2?'ArrowDown':'ArrowUp';
 await page.keyboard.down(key);await page.waitForTimeout(15000);await page.keyboard.up(key);
 const m=await page.evaluate(()=>{
 const g=__rw,a=stats.times.splice(0).sort((x,y)=>x-y);
 return {dt:g.time,drawn:g.drawn,frames:a.length,p95:a[Math.floor(a.length*.95)],max:a.at(-1),v:g.player.vehicle?.speed,x:g.player.x,z:g.player.z,traffic:g.vehicles.filter(v=>v.driver&&v.driver!=='player').length,calls:g.renderer.info.render.calls,errors:g.errors.count,lost:g.renderer.getContext().isContextLost()};
 });
 console.log('CADENCE',JSON.stringify(m));if(m.errors||!m.frames||m.lost||m.dt<=last)process.exitCode=1;last=m.dt;
 }
 }
}finally{await browser.close();server.close()}
