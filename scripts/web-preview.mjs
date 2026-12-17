import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
const id = process.env.GITHUB_SHA.slice(0, 7);
const html = readFileSync('dist/index.html','utf8');
writeFileSync('dist/index.html', html.replace('<head>', '<head><script src="isolate.js"></script>'));
writeFileSync('dist/isolate.js', `
for (const name of ['localStorage','sessionStorage']) {
  const raw = window[name], p = 'pj058preview:';
  const keys = () => Object.keys(raw).filter(k => k.startsWith(p)).map(k => k.slice(p.length));
  const view = {
    get length() { return keys().length; },
    key: i => keys()[i] ?? null,
    getItem: k => raw.getItem(p+k),
    setItem: (k,v) => raw.setItem(p+k,v),
    removeItem: k => raw.removeItem(p+k),
    clear: () => keys().forEach(k => raw.removeItem(p+k))
  };
  Object.defineProperty(window,name,{value:view});
}
`);
writeFileSync('dist/sw.js', "self.addEventListener('install',()=>self.skipWaiting());");
renameSync('dist','web-game');
mkdirSync('dist');
renameSync('web-game','dist/'+id);
writeFileSync('dist/index.html','<!doctype html><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="0;url=./'+id+'/"><a href="./'+id+'/">Play 0.58.0 '+id+'</a>');
const server = createServer((req,res)=>{
  try {
    let path = new URL(req.url,'http://localhost').pathname;
    if(path.endsWith('/')) path += 'index.html';
    if(!path.startsWith('/preview/')) throw Error();
    const data = readFileSync('dist'+path.slice(8));
    res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.html')?'text/html':'application/octet-stream');
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
server.listen(0,'127.0.0.1');
await new Promise(resolve=>server.once('listening',resolve));
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:844,height:390}});
  const errors = [];
  page.on('pageerror', e=>{ errors.push(e); console.error(e.message); });
  await page.goto('http://127.0.0.1:'+server.address().port+'/preview/');
  await page.waitForURL('**/'+id+'/');
  await page.waitForFunction(()=>document.querySelector('canvas')?.width > 0);
  await page.waitForTimeout(4000);
  if(errors.length || !(await page.evaluate(()=> !(localStorage instanceof Storage)))) throw Error('Preview failed');
} finally { await browser.close(); server.close(); }
