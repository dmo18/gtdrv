// Batch generation: every entry runs the full auto search (cached and incremental),
// then one summary table and one contact sheet are written. One line per vehicle.
import {readFileSync as read,writeFileSync as write,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {requireSetup,short} from './common.mjs';

const list=JSON.parse(read(process.argv[2]||'scripts/asset-lab/batch.json'));
requireSetup();
const {main}=await import('./auto.mjs');
const rows=[];
for(const {design,id,title,fit} of list){
  const t=Date.now();
  try{ await main([design,id,'199999',title,...(fit?['--fit='+fit]:[])]); }catch(e){ console.error(design+' '+id+': '+short(e.message)); }
  const file=join('build/asset-lab-v5',design,id,'report.json');
  if(!existsSync(file)){ rows.push({design,id,title,error:true}); continue; }
  const r=JSON.parse(read(file)),b=r.passed[0];
  if(!b){ rows.push({design,id,title,error:true}); continue; }
  rows.push({design,id,title,score:b.score,triangles:b.triangles,draws:b.draws,gzip:b.bytes,seconds:(Date.now()-t)/1000,
    rejected:r.rejected.length,image:resolve('build/asset-lab-v5',design,id,b.path,'preview.jpg')});
}
const table=['| Family | Vehicle | Score | Triangles | Draws | Gzip KB | Seconds |','|---|---|---|---|---|---|---|',
  ...rows.map(r=>r.error?`| ${r.design} | ${r.title} | failed | | | | |`:
    `| ${r.design} | ${r.title} | ${r.score} | ${r.triangles} | ${r.draws} | ${(r.gzip/1024).toFixed(1)} | ${r.seconds.toFixed(1)} |`)].join('\n');
write('build/asset-lab-v5/summary.md',table+'\n');
write('build/asset-lab-v5/summary.json',JSON.stringify(rows,null,2));
const ok=rows.filter(r=>!r.error);
if(ok.length){
  const {chromium}=await import('playwright');
  const browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:1600,height:Math.ceil(ok.length/4)*178}});
  const html=resolve('build/asset-lab-v5/contact.html');
  write(html,'<body style="margin:0;background:#16142b;display:grid;grid-template-columns:repeat(4,400px);font:14px system-ui;color:#fff">'+
    ok.map(r=>`<figure style="margin:0;position:relative"><img src="file://${r.image}" style="width:400px;height:178px;object-fit:contain;display:block"><figcaption style="position:absolute;left:8px;top:6px;text-shadow:0 1px 3px #000">${r.title} · ${r.design}</figcaption></figure>`).join(''));
  await page.goto('file://'+html);
  await page.screenshot({path:'build/asset-lab-v5/contact.jpg',quality:85,type:'jpeg'});
  await browser.close();
}
console.log(ok.length+'/'+rows.length+' families selected | build/asset-lab-v5/summary.md | build/asset-lab-v5/contact.jpg');
