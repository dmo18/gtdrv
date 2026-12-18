import {statSync,realpathSync} from 'node:fs';
import {delimiter} from 'node:path';
import {gzipSync} from 'node:zlib';
// Run from repository root with node scripts/asset-lab/run.mjs <preset>
import {readFileSync as read, writeFileSync as write, existsSync, mkdirSync, copyFileSync, rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {packParts} from "../../scripts/pack-model.mjs";
import {decodeModel} from '../../src/render/authored.js';
import {VEHICLE_SPECS} from '../../src/entities/vehicle.js';
import {FINISHES} from '../../src/core/custom.js';
import {wheelLayout} from '../../src/render/carbody.js';

export async function runVehicle(id, reference, batchDir) {
  assert.match(id,/^[a-z0-9-]+$/);
  const dir='scripts/vehicle-lab', folder=resolve(batchDir || 'build/'+id+'-lab');
  const config=batchDir?join(folder,'preset.json'):'scripts/asset-lab/vehicles/'+id+'.json',cfg=JSON.parse(read(config));
  assert.equal(cfg.id,id);
  assert.match(cfg.label,/^[A-Za-z0-9 .-]+$/);
  const base={exotic:'kestrel',classic:'redtail',utility:'tallgrass'}[cfg.family];
  // Any production chassis whose body type suits the family (fitted candidates use their own spec).
  const bodyType=VEHICLE_SPECS[cfg.chassis]?.body;
  if(cfg.family) assert.ok(base && {exotic:['sedan','coupe'],classic:['sedan','coupe'],utility:['suv','pickup','van','crossover','truck']}[cfg.family].includes(bodyType),'Unknown family or chassis');
  if(!base) assert.ok(cfg.section.length===9 && cfg.section.every(Number.isFinite),'Expected nine section controls');
  const spec=VEHICLE_SPECS[cfg.chassis],{wr,ax,az,tw}=wheelLayout(spec);
  const chassis=JSON.stringify({wr,ax,az,tw,length:spec.length,width:spec.width});
  // Draw both meshes with one renderer, camera and lighting rig.
  const before=!batchDir && process.env.LAB_BEFORE;
  let prior,priorPaint,priorFinish;
  const finish=cfg.factoryFinish??0;
  assert.ok(Number.isInteger(finish) && FINISHES[finish],'Invalid factory finish');
  if(before){
    assert.ok(base && /^[a-f0-9]{16}$/.test(before),'Expected a cached V3 build hash');
    const scene=JSON.parse(read(join(folder,before,'scene.json')));
    assert.ok(scene.id===id && scene.chassis===cfg.chassis && scene.hash===before,'Incompatible baseline');
    prior=join(folder,before,id+'.gen.js');
    priorPaint=scene.paint; priorFinish=scene.factoryFinish??0;
  }
  const ref=reference||cfg.reference;
  const kit='scripts/car-lab/';
  const blender=process.env.BLENDER||'blender';
  // Cache hits read executable metadata only. Invalidate on an installed upgrade.
  const binary=base?null:[blender,...(process.env.PATH||'').split(delimiter).map(d=>join(d,blender))].find(f=>existsSync(f)&&statSync(f).isFile());
  const stamp=binary?realpathSync(binary)+statSync(binary).mtimeMs+':'+statSync(binary).size:null;
  const digest=createHash('sha256').update(chassis+process.version);
  if(prior) digest.update(before+priorPaint+priorFinish).update(read(prior));
  for(const file of [config,dir+'/families.py',...(base?['src/render/models/'+base+'.gen.js']:[]),dir+'/surfaces.py',kit+'geometry.py',kit+'coachwork.py','scripts/blender/shoreline.py',
    'scripts/blender/kestrel.py',dir+'/shell.py',dir+'/fit.py',dir+'/qa.py',dir+'/view.js',dir+'/run.mjs',
    'src/core/custom.js','src/render/vehiclemats.js','src/render/solsticeFinish.js','src/render/vehiclemesh.js',
    'src/render/carbody.js','src/render/authored.js','src/entities/specialty.js',
    'src/entities/vehicle.js','scripts/pack-model.mjs','package-lock.json',...(ref?[ref]:[])]) digest.update(read(file));
  const hash=digest.digest('hex').slice(0,16),out=join(folder,hash),path=n=>join(out,n);
  mkdirSync(out,{recursive:true});
  const save=(n,v)=>write(path(n),JSON.stringify(v));
  const generated=id+'.gen.js',model=path('shell.json');
  const outputs=['comparison.jpg','review.html',generated];
  if(batchDir) outputs.push('preview.jpg');
  const checksum=()=>outputs.map(n=>createHash('sha256').update(read(path(n))).digest('hex')).join(':');
  function publish(cached){
    const info=JSON.parse(read(path('report.json')));
    for(const file of ['comparison.jpg','report.json','review.html']) copyFileSync(path(file),join(folder,file));
    write(join(folder,'latest.txt'),hash);
    if(batchDir) return {...info,cached,dir:out};
    console.log((cached?'cached ':'')+info.summary);
    return {...info,output:'build/'+id+'-lab/'+hash+'/'+generated};
  }
  if(!process.env.LAB_REBUILD && existsSync(path('report.json')) && outputs.every(n=>existsSync(path(n)))){
    try {
        const last=JSON.parse(read(path('report.json')));
        if((!stamp || stamp===last.blenderStamp) && last.checksum===checksum()) return publish(true);
      }
    catch(e){ if(!(e instanceof SyntaxError)) throw e; }
  }
  const python=process.env.PYTHON||'python3';
  execFileSync(python,['-c','import numpy'],{stdio:'pipe'});
  let version=null;
  if(!base){
    version=execFileSync(blender,['--version'],{encoding:'utf8'}).split('\n')[0];
    assert.match(version,/^Blender 4\.3\./,'This shell requires Blender 4.3.x');
    execFileSync(blender,['-b','-t','1','--python-exit-code','1','-P',dir+'/shell.py','--','--fast',
    '--out',model,'--chassis',chassis,'--preset',config],{stdio:'pipe'});
  }
  try{ execFileSync(python,[dir+(base?'/families.py':'/fit.py'),out,config,model,chassis],{stdio:'pipe',env:{...process.env,OPENBLAS_NUM_THREADS:'1'}}); }
  // Surface the generator's own last error line (QA failure or assertion), not the command.
  catch(e){ throw new Error(String(e.stderr||e.message).trim().split('\n').pop(),{cause:e}); }
  const report=JSON.parse(read(path('fit.json')));
  report.blenderStamp=stamp; report.blenderVersion=version;
  const candidate=JSON.parse(read(path('candidate.json')));
  const {head,bytes}=packParts(candidate), b64=Buffer.from(bytes).toString('base64');
  // Tinted see-through glass shows the cabin silhouettes; open roofs keep their clear screen.
  head.parts.glass.opacity=cfg.openRoof?.34:(cfg.glassOpacity??.78);
  const decoded=decodeModel(head,b64);
  let tris=0;
  for(const [name,g] of Object.entries(decoded)){
    tris+=g.index.count/3*(name==='wheel'?4:1);
    assert.ok(g.index.count > 0);
    for(const attr of Object.values(g.attributes)) assert.ok(attr.array.every(Number.isFinite));

    g.computeBoundingBox();
  }
  const b=decoded.body.boundingBox;
  assert.ok(Math.abs(b.max.x-b.min.x-spec.length)<.09 && (b.max.y>=cfg.heightRange[0] && b.max.y<=cfg.heightRange[1]),'Body outside chassis envelope');
  assert.ok(Math.abs(decoded.wheel.boundingBox.max.y-wr)<.002);

  assert.ok(decoded.lamps.boundingBox.min.x < -2 && decoded.lamps.boundingBox.max.x>2);
  assert.ok(tris<=Math.min(cfg.triangleLimit,42000),'Triangle limit exceeded');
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
  write(path(generated),"export const HEAD="+JSON.stringify(head)+";export const DATA='"+b64+"';\n");
  report.gzipBytes=gzipSync(read(path(generated))).length;
  if(base) assert.ok(report.gzipBytes<200000,'Compressed model exceeds 200 KB');
  save('scene.json',{...report,...cfg,priorPaint,priorFinish});
  const result=await build({entryPoints:[dir+'/view.js'],bundle:true,minify:true,write:false,plugins:[{
    name:'car-lab',setup(b){
      b.onResolve({filter:/^lab-/},a=>({path:a.path==='lab-base'?(prior || (base?resolve('src/render/models/'+base+'.gen.js'):path(generated))):path(a.path==='lab-model'?generated:'scene.json')}));
      b.onResolve({filter:/models\/.*gen\.js$/},a=>a.kind==='dynamic-import'?{path:a.path,external:true}:null);
    },
  }]});
  const html=`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
  <title>${cfg.label} | Form study</title><style>body{background:#16142b;color:white;font:16px system-ui;margin:0 auto;max-width:1200px}
  canvas{width:100%;touch-action:none}button{background:#81eedc;border:0;margin:5px;padding:12px;border-radius:9px;cursor:pointer}
  header{padding:20px;font-weight:bold}</style><header>${cfg.label.toUpperCase()} &nbsp; / &nbsp; Drag to rotate · Scroll to zoom</header>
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
    if(batchDir) write(path('preview.jpg'),Buffer.from(shots[1].image.split(',')[1],'base64'));
    report.drawCalls=shots[1].calls-1;
    assert.ok(report.drawCalls<=cfg.drawLimit);
    assert.equal(shots[0].calls,shots[1].calls);
    assert.ok(shots.slice(0,4).every(s=>s.triangles>=tris && s.image.length>5000));
    assert.notEqual(shots[1].image,shots[3].image);
    const refRow=prior?'<header>01 &nbsp; BEFORE &nbsp; / &nbsp; '+cfg.label.toUpperCase()+'</header><img src="'+shots[4].image+'">':base?'<header>01 &nbsp; GAME BASELINE &nbsp; / &nbsp; '+base.toUpperCase()+'</header><img src="'+shots[4].image+'">':ref && existsSync(ref)?'<header>01 &nbsp; CONCEPT</header><section><img style="margin-top:-'+cfg.cropTop+'px" src="data:image/png;base64,'+read(ref).toString('base64')+'"></section>':'';
    const img=i=>'<img src="'+shots[i].image+'">';
    await page.setContent(`<style>*{margin:0}body{background:#19182b;color:white;font:bold 18px Arial}header{padding:12px 20px;letter-spacing:2px}img{width:100%;display:block}section{height:${cfg.referenceHeight}px;overflow:hidden}aside{display:flex}aside div{width:50%}</style>
    ${refRow}<header>02 &nbsp; ${prior?'AFTER &nbsp; / &nbsp; ':''}${cfg.label.toUpperCase()} &nbsp; / &nbsp; GAME MODEL IN STUDIO LIGHTING</header>${img(1)}<aside><div>${img(2)}</div><div>${img(3)}</div></aside>`);
    await page.screenshot({path:path('comparison.jpg'),quality:92,fullPage:true});
  } finally {await browser.close();}
  report.checksum=checksum();
  report.width=b.max.z-b.min.z;
  assert.ok(Math.abs(report.width-spec.width)<.003,'Body width differs from chassis');
  report.summary=cfg.label+' '+report.status+' | '+tris+' triangles | '+report.drawCalls+' vehicle draws | '+hash;
  save('report.json',report);
  for(const name of ['candidate.json','shell.json']) rmSync(path(name),{force:true});
  return publish(false);
}
