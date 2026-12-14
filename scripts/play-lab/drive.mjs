import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const [height, width] = process.argv[2].split('x').map(Number);
const resume = process.argv[3] === 'resume';
const started = Date.now();
async function until(name, fn, seconds = 150) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const value = await fn();
    if (value) return value;
    await sleep(750);
  }
  throw Error('Timed out waiting for ' + name);
}
const page = await until('debug WebView', async () => {
  try {
    const res = await fetch('http://127.0.0.1:9222/json/list', { signal: AbortSignal.timeout(3000) });
    return (await res.json()).find(p => p.type === 'page' && p.url.startsWith('https://localhost'));
  } catch { return null; }
}, 60);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
function read(expression,method='Runtime.evaluate',params) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('WebView unresponsive')), 150000);
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id !== id) return;
      clearTimeout(timer);
      if (m.error || m.result.exceptionDetails) reject(Error(data.slice(0, 400)));
      else resolve(m.result.result?.value);
    };
    ws.send(JSON.stringify({ id: ++id, method, params: params || { expression, returnByValue: true } }));
  });
}
async function control(selector) {
  console.log('Looking for', selector);
  const result=await until(selector,()=>read(`(()=>{
    if(innerWidth<=innerHeight)return null;
    const els=[...document.querySelectorAll('${selector}')];
    const label={'.rw-gas':'GAS','.rw-brake':'BRAKE','.rw-exit':'EXIT','.rw-enter':'ENTER'}['${selector}'];
    if(label)els.push(...[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()===label));
    for(const el of els){
      if(el.disabled)continue;
      for(const node of [el,el.querySelector('.rw-face')]){
        if(!node)continue;
        const r=node.getBoundingClientRect();
        if(!r.width||!r.height)continue;
        // Older Android WebViews can report unscaled rectangles for zoomed HUD buttons.
        // Require the actual touch receiver at the chosen point in either convention.
        const zoom=Number(getComputedStyle(el).zoom)||1;
        const wheel=el.matches('.rw-wheel');
        const samples=wheel?[[.5,.16],[.5,.25]]:[[.5,.5],[.25,.5],[.75,.5],[.5,.25],[.5,.75]];
        for(const scale of new Set([1,zoom]))for(const [i,j] of samples){
          const x=(r.left+i*r.width)*scale,y=(r.top+j*r.height)*scale;
          if(x<0||x>=innerWidth||y<0||y>=innerHeight)continue;
          const hit=document.elementFromPoint(x,y);
          if(hit&&(el.contains(hit)||(wheel&&hit.closest('.rw-stickzone'))))return [Math.round(x/innerWidth*${width}),Math.round(y/innerHeight*${height})];
        }
      }
    }
    return null;
  })()`),selector==='#play'?180:60).catch(async e=>{
    console.log('HITTEST',await read(`[...document.querySelectorAll("button,.rw-wheel")].filter(b=>b.offsetWidth).map(b=>{const r=b.getBoundingClientRect();return [b.className,b.textContent.trim().slice(0,12),r.x,r.y,r.width,r.height,document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.className]})`));throw e;
  });
  console.log('TARGET',selector,result);
  return result;
}
const input = (...args) => execFileSync('adb', ['shell','input',...args.map(String)], { timeout: 20000 });
let last=0;
async function state(){
 const s=await read(`(()=>{
 const g=window.__rw,v=g?.player?.vehicle;
 if(!window.qa){
 window.qa={frames:0,taps:0,lost:false};
 const raf=window.requestAnimationFrame.bind(window);
 qa.lag=0;qa.first=[];qa.poll=0;
 window.requestAnimationFrame=fn=>raf(t=>{const lag=performance.now()-t;qa.lag=Math.max(qa.lag,lag);if(qa.first.length<8&&window.__rw?.loop?.running)qa.first.push([t,Math.round(lag),window.__rw.time]);fn(t)});
 function tick(t){qa.stamp=t;qa.frames++;raf(tick)} raf(tick);
 for(const e of ['pointerdown','pointerup','pointercancel'])document.addEventListener(e,x=>{qa.taps++;qa.input=e+':'+x.target.className},true);
 document.addEventListener('webglcontextlost',()=>qa.lost=true,true);
 }
 if(g?.input&&!qa.watch){qa.watch=true;const poll=g.input.poll;g.input.poll=function(...a){qa.poll++;return poll.apply(this,a)}}
 return {...qa,errors:g?.errors?.count,err:g?.errors?.list?.[0]?.message,scale:g?.timeScale,drawn:g?.drawn,gas:g?.input.throttle,ms:Math.round(performance.now()),viewport:[innerWidth,innerHeight],hidden:document.hidden,loading:document.readyState,overlay:document.elementFromPoint(innerWidth/2,innerHeight/2)?.tagName,buttons:[...document.querySelectorAll('button')].filter(b=>b.offsetWidth).map(b=>b.textContent.trim().slice(0,15)).slice(0,7),paused:g?.paused,running:g?.loop?.running,held:g?.loop?.held,render:g?.renderer?.info?.render?.frame,draw:g?.renderer?.info?.render?.calls,mode:g?.player.mode,x:g?.player.x,z:g?.player.z,speed:v?.speed,angle:v?.heading,steer:g?.input?.steer,time:g?.time}
 })()`);
 if(Date.now()-last>9000){console.log('TRACE',JSON.stringify(s));last=Date.now()}
 return s;
}
const wait=(name,p,sec=105)=>until(name,async()=>{const s=await state();return p(s)&&s},sec);
async function touch(type,points=[]){
 const [w,h]=await read('[innerWidth,innerHeight]');
 await read('', 'Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({id,x:x*w/width,y:y*h/height}))});
}
async function run(){
 await wait('title',s=>s.running||s.buttons.length);
 const offline=await read('navigator.onLine === false');
 console.log('OFFLINE',offline);
 appendFileSync(process.env.GITHUB_STEP_SUMMARY,'WebView reports offline: '+offline+'\n');
 if(!resume){const play=await control('#play');console.log('PRE',await state());input('tap',...play)}
 else if((await state()).paused)input('tap',...await control('[data-mode="resume"]'));
 const a=await wait('driver',s=>s.running&&s.mode==='car'&&!s.hidden&&!s.paused);
 console.log('POST',a);
 let b;
 try{b=await wait('clock',s=>s.time>a.time,185)}
 catch(e){
 console.log('NATURAL STALL',await state());
 process.exitCode=1;
 console.log('STEP PROBE',await read(`(()=>{const g=__rw;try{g.step(1/60);return [g.time,g.errors.count]}catch(e){return String(e)}})()`));
 await read(`location.replace(location.origin+location.pathname+'?autostart')`);
 await sleep(6000);
 b=await wait('autostart',s=>s.time>.1&&!s.paused,180);
 }
 console.log('READY',Date.now()-started,b);
 console.log('VISIBLE',await read(`[...document.querySelectorAll("button,.rw-wheel")].filter(b=>b.offsetWidth).map(b=>[b.className,b.textContent.trim().slice(0,12)])`));
 const gas=await control('.rw-gas'), brake=await control('.rw-brake');
 await touch('touchStart',[gas]);console.log('DOWN',await state());
 const c=await wait('drive',s=>s.speed>.5&&Math.hypot(s.x-b.x,s.z-b.z)>=3,240);
 console.log('DRIVE',c);
 await touch('touchEnd');
 const wheel=await control('.rw-wheel');
 const top=wheel;
 await touch('touchStart',[top]);
 await touch('touchMove',[[wheel[0]+height*.09,wheel[1]]]);
 const d=await wait('steering',s=>Math.abs(s.steer)>.05&&s.time>c.time,90);
 console.log('STEER',d);
 await touch('touchEnd');
 await touch('touchStart',[brake]);
 const e=await wait('brake',s=>Math.abs(s.speed)<Math.abs(d.speed)&&Math.abs(s.speed)<2);
 await touch('touchEnd');
 console.log('BRAKE',e);
 input('tap',...await control('.rw-exit'));
 await wait('exit',s=>s.mode==='foot');
 input('tap',...await control('.rw-enter'));
 const f=await wait('reentry',s=>s.mode==='car'&&s.time>e.time);
 console.log('REENTRY',f);
 if(f.errors||f.lost||!(f.frames>b.frames&&f.render>b.render))throw Error('rendering');
 appendFileSync(process.env.GITHUB_STEP_SUMMARY,JSON.stringify({resume,elapsed:Date.now()-started,speed:c.speed,braked:e.speed})+'\\n');
}
try {await run()}catch(err){console.log('FINAL',await state());throw err}finally{ws.close()}
