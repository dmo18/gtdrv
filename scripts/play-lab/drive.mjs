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
function read(expression) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('WebView unresponsive')), 150000);
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id !== id) return;
      clearTimeout(timer);
      if (m.error || m.result.exceptionDetails) reject(Error(data.slice(0, 400)));
      else resolve(m.result.result.value);
    };
    ws.send(JSON.stringify({ id: ++id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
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
const state = () => read(`(() => {
  const g = window.__rw;
  if (!g?.loop.running || !g.player.vehicle || document.hidden) return null;
  return { x:g.player.x, z:g.player.z, speed:g.player.vehicle.speed, time:g.time };
})()`);
async function run() {
  if (!['drive','resume'].includes(process.argv[3])) {
    console.log('WebView', await read('navigator.userAgent'));
    const ready = await until('title and telemetry', () => read(`window.__rw?.loop && document.getElementById('play') ? {connected:true, viewport:[innerWidth,innerHeight]} : null`));
    console.log('SETUP OK', ready);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, JSON.stringify(ready) + '\n\n');
    return;
  }
  if (!resume) input('tap', ...await control('#play'));
  const first = await until('active driver', state);
  const before = await until('running clock before input', async () => {
    const s = await state();
    return s && s.time > first.time && s;
  });
  console.log('Driver ready',before,await read('JSON.stringify([innerWidth,innerHeight,document.querySelector(".rw-touch")?.className])'));
  const gas = await control('.rw-touch .rw-gas');
  const readyMs = Date.now() - started;
  console.log('Driving', before, gas);
  input('swipe', ...gas, ...gas, 6000);
  const after = await until('simulation tick', async () => {
    const s = await state();
    return s && s.time > before.time && s;
  }, 30);
  const distance = Math.hypot(after.x-before.x, after.z-before.z);
  if (!(distance >= 3 && after.speed > 0.5)) throw Error('No drive ' + JSON.stringify({before,after,gas}));
  const brake = await control('.rw-touch .rw-brake');
  input('swipe', ...brake, ...brake, 2000);
  const end = await until('brake tick',async()=>{ const s=await state();return s && s.time>after.time && s; },60);
  if (!end || !(end.time > after.time)) throw Error('Simulation stalled during brake');
  if (!(Math.abs(end.speed) < Math.abs(after.speed))) throw Error('Brake did not reduce speed ' + JSON.stringify({after,end}));
  const result = { resume, readyMs, distance, speed:after.speed, brakeSpeed:end.speed };
  console.log(result);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, JSON.stringify(result) + '\n\n');
}
try { await run(); } finally { ws.close(); }
