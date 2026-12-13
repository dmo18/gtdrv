// Run from repository root with node scripts/solstice-lab/run.mjs
import {readFileSync as read, writeFileSync as write, existsSync, mkdirSync, copyFileSync, rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {packParts} from "../../scripts/pack-model.mjs";
import {decodeModel} from '../../src/render/authored.js';
import {VEHICLE_SPECS} from '../../src/entities/vehicle.js';
import {wheelLayout} from '../../src/render/carbody.js';

const dir='scripts/solstice-lab', folder=resolve('build/solstice-lab');
mkdirSync(folder,{recursive:true});
const config=join(dir,'solstice.json'), cfg=JSON.parse(read(config)), id=cfg.id;
assert.equal(id,'solstice');
const spec=VEHICLE_SPECS[id],{wr,ax,az,tw}=wheelLayout(spec);
const chassis=JSON.stringify({wr,ax,az,tw,length:spec.length});
const kit='scripts/car-lab/';
const model=folder+'/shell.json';
const blender=process.env.BLENDER||'blender';
const python=process.env.PYTHON||'python3';
const version=execFileSync(blender,['--version']).toString().split('\n')[0];
const numpy=execFileSync(python,['-c','import numpy; print(numpy.__version__)']).toString();
const shellHash=createHash('sha256').update(chassis+version);
for(const file of [config,dir+'/shell.py',kit+'geometry.py','scripts/blender/shoreline.py','scripts/blender/kestrel.py']) shellHash.update(read(file));
const key=shellHash.digest('hex'), stamp=folder+'/shell.key';
if(!existsSync(model)||!existsSync(stamp)||read(stamp,'utf8')!==key){
  execFileSync(blender,['-b','-t','5','--python-exit-code','1','-P',dir+'/shell.py','--','--fast','--out',model,'--chassis',chassis]);
  write(stamp,key);
}
const ref=process.argv[2] || 'scripts/car-lab/concept.png';
const digest=createHash('sha256').update(key+numpy);
for(const path of [config,model,kit+'coachwork.py','src/render/solsticeFinish.js',dir+'/fit.py',dir+'/run.mjs',dir+'/view.js','src/render/vehiclemats.js','src/render/vehiclemesh.js','src/render/authored.js','src/entities/specialty.js','scripts/pack-model.mjs',ref]){
  if(!existsSync(path) && path===ref && !process.argv[2]) continue;
  digest.update(read(path));
}
const hash=digest.digest('hex').slice(0,16),out=join(folder,hash),path=n=>join(out,n);
mkdirSync(out,{recursive:true});
const save=(n,v)=>write(path(n),JSON.stringify(v));
const publish=()=>{
  for(const file of ['comparison.jpg','report.json','review.html']) copyFileSync(path(file),join(folder,file));
  write(join(folder,'latest.txt'),hash);
  console.log(JSON.parse(read(path('report.json'))).summary);
};
if(['report.json','review.html','comparison.jpg','solstice.gen.js'].every(n=>existsSync(path(n)))){publish();process.exit(0);}
execFileSync(process.env.PYTHON||'python3',[dir+'/fit.py',out,config,model,chassis],{env:{...process.env,OPENBLAS_NUM_THREADS:'1'}});
const report=JSON.parse(read(path('fit.json')));
const candidate=JSON.parse(read(path('candidate.json')));
const {head,bytes}=packParts(candidate), b64=Buffer.from(bytes).toString('base64');
const decoded=decodeModel(head,b64);
let tris=0;
for(const [name,g] of Object.entries(decoded)){
  tris+=g.index.count/3*(name==='wheel'?4:1);
  assert.ok(g.index.count > 0);
  for(const attr of Object.values(g.attributes)) assert.ok(attr.array.every(Number.isFinite));

  g.computeBoundingBox();
}
const b=decoded.body.boundingBox;
assert.ok(Math.abs(b.max.x-b.min.x-spec.length)<.09 && (cfg.openRoof ? b.max.y>=cfg.heightRange[0] && b.max.y<=cfg.heightRange[1] : Math.abs(b.max.y-spec.height)<.06),'Body outside chassis envelope');
assert.ok(Math.abs(decoded.wheel.boundingBox.max.y-wr)<.002);

assert.ok(decoded.lamps.boundingBox.min.x < -2 && decoded.lamps.boundingBox.max.x>2);
assert.ok(tris<=Math.min(cfg.triangleLimit,42000));
const p=decoded.body.attributes.position;
let intrusions=0;
for(let i=0;i<p.count;i++){
  const x=Math.abs(p.getX(i)), y=p.getY(i), z=Math.abs(p.getZ(i));
  if(z>az-tw/2 && z<az+tw/2 && Math.hypot(x-ax,y-wr)<wr-.005 &&
    decoded.body.attributes.aCls.getX(i)===0) intrusions++;
}
assert.ok(p.count>1500 && Math.max(b.max.z,-b.min.z)<spec.width*.55,'Body collapsed or disconnected trim');
assert.equal(intrusions,0,'Painted body enters the tire envelope');
assert.match(cfg.paint,/^[0-9a-f]{6}$/i);
report.triangles=tris;report.bytes=bytes.length;report.hash=hash;
report.status='REVIEW';
write(path('solstice.gen.js'),"export const HEAD="+JSON.stringify(head)+";export const DATA='"+b64+"';\n");
save('scene.json',{...report,...cfg});
const result=await build({entryPoints:[dir+'/view.js'],bundle:true,minify:true,write:false,plugins:[{
  name:'car-lab',setup(b){
    b.onResolve({filter:/^lab-/},a=>({path:path(a.path==='lab-model'?'solstice.gen.js':'scene.json')}));
    b.onResolve({filter:/models\/.*gen\.js$/},a=>a.kind==='dynamic-import'?{path:a.path,external:true}:null);
  },
}]});
const html=`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Solstice RS | Form study</title><style>body{background:#16142b;color:white;font:16px system-ui;margin:0 auto;max-width:1200px}
canvas{width:100%;touch-action:none}button{background:#81eedc;border:0;margin:5px;padding:12px;border-radius:9px;cursor:pointer}
header{padding:20px;font-weight:bold}</style><header>SOLSTICE RS &nbsp; / &nbsp; Drag to rotate · Scroll to zoom</header>
<main></main><button>Front</button><button>Concept angle</button><button>Side</button><button>Rear</button>
<script>${result.outputFiles[0].text.replaceAll('</script','<\\/script')}</script>`;
write(path('review.html'),html);
const executablePath=process.env.CHROMIUM || (existsSync('build/tmp/chromium')?resolve('build/tmp/chromium'):undefined);
if(!existsSync(process.env.TMPDIR || "/tmp")) process.env.TMPDIR=folder;
const {chromium}=await import('playwright');
const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:cfg.referenceWidth,height:500}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,200));});
  await page.goto(new URL('file://'+path('review.html')).href);
  assert.equal(errors.length,0,errors.join(' '));
  const shots=await page.evaluate(()=>window.captureLab());
  assert.equal(errors.length,0,errors.join(' '));
  report.drawCalls=shots[1].calls-1;
  assert.ok(report.drawCalls<=cfg.drawLimit);
  assert.equal(shots[0].calls,shots[1].calls);
  assert.ok(shots.every(s=>s.triangles>=tris && s.image.length>5000));
  assert.notEqual(shots[1].image,shots[3].image);
  const refRow=existsSync(ref)?'<header>01 &nbsp; CONCEPT</header><section><img style="margin-top:-'+cfg.cropTop+'px" src="data:image/png;base64,'+read(ref).toString('base64')+'"></section>':'';
  const img=i=>'<img src="'+shots[i].image+'">';
  await page.setContent(`<style>*{margin:0}body{background:#19182b;color:white;font:bold 18px Arial}header{padding:12px 20px;letter-spacing:2px}img{width:100%;display:block}section{height:${cfg.referenceHeight}px;overflow:hidden}aside{display:flex}aside div{width:50%}</style>
  ${refRow}<header>02 &nbsp; SOLSTICE RS &nbsp; / &nbsp; GAME MODEL IN STUDIO LIGHTING</header>${img(1)}<aside><div>${img(2)}</div><div>${img(3)}</div></aside>`);
  await page.screenshot({path:path('comparison.jpg'),quality:92,fullPage:true});
} finally {await browser.close();}
report.summary=report.status+' | '+tris+' triangles | '+report.drawCalls+' vehicle draws | '+hash;
save('report.json',report);
for(const name of ['candidate.json']) rmSync(path(name));
publish();
