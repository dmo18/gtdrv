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
  return until(selector, () => read(`(() => {
    if (innerWidth <= innerHeight) return null;
    for (const el of document.querySelectorAll('${selector}')) {
      if (el.disabled) continue;
      const r = (el.querySelector('.rw-face') || el).getBoundingClientRect();
      const x = (Math.max(0,r.left)+Math.min(innerWidth,r.right))/2;
      const y = (Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2;
      if (!r.width || !r.height || x<=0 || y<=0 || x>=innerWidth || y>=innerHeight || !el.contains(document.elementFromPoint(x,y))) continue;
      return [Math.round(x/innerWidth*${width}), Math.round(y/innerHeight*${height})];
    }
    return null;
  })()`));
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
 const gas=await control('.rw-touch .rw-gas'), brake=await control('.rw-touch .rw-brake');
 await touch('touchStart',[gas]);
 const c=await wait('drive',s=>s.speed>.5&&Math.hypot(s.x-b.x,s.z-b.z)>=3,180);
 console.log('DRIVE',c);
 await touch('touchEnd');
 const wheel=await control('.rw-touch .rw-wheel');
 const top=[wheel[0],wheel[1]-height*.09];
 await touch('touchStart',[top]);
 await touch('touchMove',[[wheel[0]+height*.09,wheel[1]]]);
 const d=await wait('steering',s=>Math.abs(s.steer)>.05&&s.time>c.time);
 console.log('STEER',d);
 await touch('touchEnd');
 await touch('touchStart',[brake]);
 const e=await wait('brake',s=>Math.abs(s.speed)<Math.abs(d.speed)&&Math.abs(s.speed)<2);
 await touch('touchEnd');
 console.log('BRAKE',e);
 input('tap',...await control('.rw-touch .rw-exit'));
 await wait('exit',s=>s.mode==='foot');
 input('tap',...await control('.rw-touch .rw-enter'));
 const f=await wait('reentry',s=>s.mode==='car'&&s.time>e.time);
 console.log('REENTRY',f);
 if(f.errors||f.lost||!(f.frames>b.frames&&f.render>b.render))throw Error('rendering');
 appendFileSync(process.env.GITHUB_STEP_SUMMARY,JSON.stringify({resume,elapsed:Date.now()-started,speed:c.speed,braked:e.speed})+'\\n');
}
try {await run()}catch(err){console.log('FINAL',await state());throw err}finally{ws.close()}
