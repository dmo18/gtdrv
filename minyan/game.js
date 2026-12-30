"use strict";
/* ================= CORE ================= */
const W=960,H=600;
// Palmjacked passes ?low on its Low graphics tier: draw at one pixel per CSS pixel.
const LOWQ=/[?&]low(?:[=&]|$)/.test(location.search);
const cv=document.getElementById('c'), ctx=cv.getContext('2d');
const S={kavana:60,cash:72,patience:100,bumper:100,zone:0};
let LV=null, paused=true, T=0, dialog=null, errCount=0;
const keys=new Set();
const fx=[];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rnd=(a,b)=>a+Math.random()*(b-a);
const pick=a=>a[Math.floor(Math.random()*a.length)];
const dist=(a,b,c,d)=>Math.hypot(a-c,b-d);
function angDiff(a,b){let d=a-b;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return d}

function resize(){
  const wrap=document.getElementById('stagewrap'), st=document.getElementById('stage');
  const r=wrap.getBoundingClientRect();
  const k=Math.max(.1,Math.min(r.width/W,r.height/H));
  st.style.width=Math.floor(W*k)+'px'; st.style.height=Math.floor(H*k)+'px';
  const d=Math.min(window.devicePixelRatio||1,LOWQ?1:2)*k;
  cv.width=Math.max(320,Math.round(W*d)); cv.height=Math.max(200,Math.round(H*d));
}
window.addEventListener('resize',resize);

/* ================= AUDIO ================= */
let AC=null;
function ac(){try{if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();}catch(e){AC=null}return AC}
function tone(f,d,type,vol,slide){const a=ac();if(!a)return;try{const o=a.createOscillator(),g=a.createGain(),t=a.currentTime;o.type=type||'square';o.frequency.setValueAtTime(f,t);
  if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(30,f+slide),t+d);g.gain.setValueAtTime(vol||.06,t);g.gain.exponentialRampToValueAtTime(.0001,t+d);
  o.connect(g);g.connect(a.destination);o.start(t);o.stop(t+d+.03);}catch(e){}}
function noise(d,vol){const a=ac();if(!a)return;try{const n=Math.floor(a.sampleRate*d),b=a.createBuffer(1,n,a.sampleRate),ch=b.getChannelData(0);
  for(let i=0;i<n;i++)ch[i]=(Math.random()*2-1)*(1-i/n);const s=a.createBufferSource(),f=a.createBiquadFilter(),g=a.createGain();s.buffer=b;f.type='lowpass';f.frequency.value=500;g.gain.value=vol;
  s.connect(f);f.connect(g);g.connect(a.destination);s.start();}catch(e){}}
const SFX={
  bump(){noise(.2,.5);tone(110,.22,'sine',.3,-60)},
  coin(){tone(988,.08,'square',.05);setTimeout(()=>tone(1319,.16,'square',.05),70)},
  good(){[523,659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,.16,'triangle',.08),i*90))},
  bad(){tone(330,.25,'sawtooth',.05,-150);setTimeout(()=>tone(220,.3,'sawtooth',.05,-90),170)},
  horn(){tone(392,.22,'square',.04);tone(494,.22,'square',.03)},
  click(){tone(700,.04,'square',.03)},
  whistle(){tone(1800,.12,'sine',.05,300);setTimeout(()=>tone(1800,.25,'sine',.05,500),140)},
  sip(){tone(500,.12,'sine',.05,250)}
};

/* ================= HUD / UI ================= */
function updateHUD(){
  for(const k of ['kavana','patience']){document.getElementById('n-'+k).textContent=Math.round(S[k]);document.getElementById('b-'+k).style.width=clamp(S[k],0,100)+'%'}
  document.getElementById('n-cash').textContent='$'+Math.round(S.cash);document.getElementById('b-cash').style.width=clamp(S.cash,0,100)+'%';
}
function flash(k){const el=document.getElementById('st-'+k);if(!el)return;el.classList.remove('hit');void el.offsetWidth;el.classList.add('hit')}
function mod(k,d,quiet){
  S[k]=clamp(S[k]+d,0,k==='cash'?9999:100);
  if(!quiet&&d<0)flash(k);
  updateHUD();
  if(k==='patience'&&S.patience<=0&&!paused)outOfPatience();
}
let toastT=null;
function toast(msg,ms){const t=document.getElementById('toast');t.textContent=msg;t.style.opacity=1;clearTimeout(toastT);toastT=setTimeout(()=>t.style.opacity=0,ms||2400)}
function addFx(x,y,txt,col){fx.push({x,y,txt,col:col||'#fff',t:1.3})}
function showDialog(who,text,opts){dialog={who,text,opts:opts||[]};const d=document.getElementById('dialog');d.innerHTML='<b>'+who+':</b> '+text;d.hidden=false;lastSig=''}
function closeDialog(){dialog=null;document.getElementById('dialog').hidden=true;lastSig=''}
function overlay(html){const o=document.getElementById('overlay');o.innerHTML=html;o.hidden=false;paused=true}
function hideOverlay(){document.getElementById('overlay').hidden=true;paused=false}

/* contextual buttons */
let curActs={e:null,one:null,two:null}, lastSig='';
function refreshActions(){
  let a=LV&&LV.actions?LV.actions():{};
  if(dialog){a={e:a.e,one:dialog.opts[0]||null,two:dialog.opts[1]||null}}
  curActs={e:a.e||null,one:a.one||null,two:a.two||null};
  const sig=[curActs.one&&curActs.one.label,curActs.two&&curActs.two.label,curActs.e&&curActs.e.label].join('|');
  if(sig===lastSig)return; lastSig=sig;
  const box=document.getElementById('ctx'); box.innerHTML='';
  // round glass buttons, bottom right (Palmjacked's action cluster): the main action nearest the thumb
  const mk=(act,key,cls)=>{const b=document.createElement('button');b.type='button';b.className='act glass '+cls;b.innerHTML=(act?act.label:'Action')+'<kbd>'+key+'</kbd>';
    if(!act)b.disabled=true;b.addEventListener('pointerdown',e=>{e.preventDefault();b.classList.add('down');trigger(key)});
    ['pointerup','pointercancel','pointerleave'].forEach(ev=>b.addEventListener(ev,()=>b.classList.remove('down')));
    b.addEventListener('click',e=>{if(e.detail===0)trigger(key)});box.appendChild(b)};
  mk(curActs.e,'E','e');
  if(curActs.one)mk(curActs.one,'1','one small');
  if(curActs.two)mk(curActs.two,'2','two small');
}
function trigger(key){
  ac();
  if(!document.getElementById('overlay').hidden)return;
  const m={E:'e','1':'one','2':'two'}[key];const a=curActs[m];
  if(a&&a.fn){SFX.click();a.fn();lastSig=''}
}

/* input */
const KEYMAP={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right'};
window.addEventListener('keydown',e=>{
  if(KEYMAP[e.code]){keys.add(KEYMAP[e.code]);e.preventDefault();return}
  if(e.repeat)return;
  if(e.code==='KeyE'||e.code==='Enter'){ if(!introOn&&!document.getElementById('overlay').hidden){const b=document.querySelector('#overlay .btn');if(b){b.click();e.preventDefault()}return} trigger('E')}
  else if(e.code==='Digit1'||e.code==='Numpad1')trigger('1');
  else if(e.code==='Digit2'||e.code==='Numpad2')trigger('2');
  else if(e.code==='KeyM'){if(document.getElementById('overlay').hidden)goMap()}
});
window.addEventListener('keyup',e=>{if(KEYMAP[e.code])keys.delete(KEYMAP[e.code])});
window.addEventListener('blur',()=>keys.clear());
/* the floating stick (as Palmjacked's on-foot stick): touch anywhere on the
   left, drag; full speed at STICK_R px, nothing inside STICK_DEAD */
const STICK_R=46,STICK_DEAD=.15;
const stick={id:null,cx:0,cy:0,x:0,y:0};
const stickZone=document.getElementById('stickzone'),stickEl=document.getElementById('stick'),knob=stickEl.querySelector('.knob');
function stickMove(e){let dx=(e.clientX-stick.cx)/STICK_R,dy=(e.clientY-stick.cy)/STICK_R;const l=Math.hypot(dx,dy);if(l>1){dx/=l;dy/=l}
  stick.x=dx;stick.y=dy;knob.style.transform='translate('+(dx*STICK_R).toFixed(1)+'px,'+(dy*STICK_R).toFixed(1)+'px)'}
function stickEnd(e){if(e.pointerId!==stick.id)return;stick.id=null;stick.x=stick.y=0;knob.style.transform='';stickEl.classList.remove('on');stickEl.style.left='';stickEl.style.top='';stickEl.style.bottom=''}
stickZone.addEventListener('pointerdown',e=>{if(stick.id!==null)return;e.preventDefault();ac();stick.id=e.pointerId;try{stickZone.setPointerCapture(e.pointerId)}catch(_){}
  const z=stickZone.getBoundingClientRect();stick.cx=e.clientX;stick.cy=e.clientY;
  stickEl.style.left=(e.clientX-z.left-64)+'px';stickEl.style.top=(e.clientY-z.top-64)+'px';stickEl.style.bottom='auto';stickEl.classList.add('on');stickMove(e)});
stickZone.addEventListener('pointermove',e=>{if(e.pointerId===stick.id)stickMove(e)});
['pointerup','pointercancel','lostpointercapture'].forEach(ev=>stickZone.addEventListener(ev,stickEnd));
if(LOWQ)document.body.classList.add('low');
document.getElementById('mapBtn').addEventListener('click',()=>{ac();if(document.getElementById('overlay').hidden)goMap()});
function dirInput(){let x=0,y=0;if(keys.has('left'))x--;if(keys.has('right'))x++;if(keys.has('up'))y--;if(keys.has('down'))y++;
  if(stick.id!==null&&Math.hypot(stick.x,stick.y)>STICK_DEAD){x=stick.x;y=stick.y}return [x,y]}
function canvasPos(e){const r=cv.getBoundingClientRect();return [(e.clientX-r.left)/r.width*W,(e.clientY-r.top)/r.height*H]}
let mouse=[-1,-1];
cv.addEventListener('pointermove',e=>{mouse=canvasPos(e)});
cv.addEventListener('pointerleave',()=>{mouse=[-1,-1]});
cv.addEventListener('pointerdown',e=>{ac();if(paused)return;const p=canvasPos(e);mouse=p;if(LV&&LV.click)LV.click(p[0],p[1])});

/* ================= DRAW HELPERS ================= */
function rr(x,y,w,h,r){ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h)}
function frr(x,y,w,h,r,c){ctx.fillStyle=c;rr(x,y,w,h,r);ctx.fill()}
function circ(x,y,r,c){ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}
function ell(x,y,rx,ry,c){ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(x,y,Math.abs(rx),Math.abs(ry),0,0,Math.PI*2);ctx.fill()}
function line(x1,y1,x2,y2,c,w){ctx.strokeStyle=c;ctx.lineWidth=w||1;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()}
function poly(pts,c,stroke,sw){ctx.beginPath();ctx.moveTo(pts[0],pts[1]);for(let i=2;i<pts.length;i+=2)ctx.lineTo(pts[i],pts[i+1]);ctx.closePath();if(c){ctx.fillStyle=c;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=sw||1;ctx.stroke()}}
function txt(s,x,y,size,col,align,weight,stroke,font){
  ctx.font=(weight||700)+' '+size+'px '+(font||'Outfit, system-ui, sans-serif');ctx.textAlign=align||'center';ctx.textBaseline='middle';
  if(stroke){ctx.lineJoin='round';ctx.lineWidth=Math.max(3,size/5);ctx.strokeStyle=stroke;ctx.strokeText(s,x,y)}
  ctx.fillStyle=col||'#fff';ctx.fillText(s,x,y);
}
function bubble(x,y,s,maxW){
  ctx.font='600 13px Outfit, system-ui, sans-serif';const w=Math.min(maxW||220,ctx.measureText(s).width+18),h=26;
  let bx=clamp(x-w/2,4,W-w-4),by=y-h;
  ctx.fillStyle='rgba(0,0,0,.25)';rr(bx+2,by+3,w,h,10);ctx.fill();
  frr(bx,by,w,h,10,'#fffef4');poly([x-6,by+h-1,x+6,by+h-1,x,by+h+8],'#fffef4');
  ctx.strokeStyle='#222';ctx.lineWidth=1.5;rr(bx,by,w,h,10);ctx.stroke();
  ctx.save();ctx.beginPath();ctx.rect(bx+4,by,w-8,h);ctx.clip();txt(s,bx+w/2,by+h/2+1,13,'#222','center',600);ctx.restore();
}
function tree(x,y,r){
  if(((x*7+y*13)|0)%3===0){palm(x,y,r);return} // a Palmjacked palm among the shade trees
  ell(x+r*.35,y+r*.45,r*1.05,r*.7,'rgba(0,40,0,.28)');
  circ(x,y,r,'#2f7d32');circ(x-r*.35,y-r*.2,r*.7,'#3c9a3f');circ(x+r*.3,y-r*.35,r*.6,'#4cb050');circ(x-r*.1,y-r*.5,r*.35,'#6cc96b');
}
/* a palm seen from above: fronds round the crown, lit from the top left */
function palm(x,y,r){
  ell(x+r*.4,y+r*.5,r*1.05,r*.65,'rgba(0,40,0,.26)');
  for(let i=0;i<7;i++){const a=i*0.898+0.3;ctx.save();ctx.translate(x,y);ctx.rotate(a);
    ctx.fillStyle=i%2?'#1f8a4c':'#2aa35a';ctx.beginPath();ctx.ellipse(r*.55,0,r*.62,r*.2,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='rgba(190,255,170,.45)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(r*.1,0);ctx.lineTo(r*1.1,0);ctx.stroke();ctx.restore()}
  circ(x,y,r*.22,'#8a5a2b');circ(x-r*.06,y-r*.06,r*.12,'#b9824a');
}
function bush(x,y,r){circ(x,y,r,'#2e7a34');circ(x-r*.5,y+1,r*.7,'#3a9440');circ(x+r*.5,y,r*.7,'#45a34a')}

/* front-facing cartoon person, feet at (x,y) */
function person(x,y,s,o){
  o=o||{};const ph=o.ph||0;ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  ell(0,0,14,4,'rgba(0,0,0,.25)');
  const sw=o.walk?Math.sin(ph)*4:0, bob=o.walk?Math.abs(Math.sin(ph))*1.5:(o.dance?Math.abs(Math.sin(ph))*5:0);
  ctx.translate(0,-bob);
  frr(-7+sw*.5,-17,6,16,2,o.pants||'#15151a');frr(1-sw*.5,-17,6,16,2,o.pants||'#15151a');
  ell(-4+sw*.5,-1,4.6,2.4,'#050505');ell(4-sw*.5,-1,4.6,2.4,'#050505');
  if(o.kaz){ctx.scale(1,.8+.1*Math.sin(ph*2.4));const k=Math.sin(ph*1.4);ctx.strokeStyle=o.pants||'#15151a';ctx.lineWidth=6;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(k>0?3:-3,-15);ctx.lineTo(k>0?25:-25,-4);ctx.stroke();ell(k>0?27:-27,-3,5,2.4,'#050505')}
  const coat=o.coat||'#17171d';
  frr(-11,-43,22,29,6,coat);
  if(o.long){frr(-11,-20,22,8,3,coat)}
  if(o.db){for(const yy of[-34,-27,-20]){circ(-3,yy,1.1,'#000');circ(3,yy,1.1,'#000')}line(-1,-31,-6,-43,'rgba(0,0,0,.5)',1.2);line(1,-31,6,-43,'rgba(0,0,0,.5)',1.2)}
  poly([-4,-43,4,-43,0,-31],o.shirt||'#ffffff');
  if(o.tzitzit!==false){ctx.strokeStyle='#ffffff';ctx.lineWidth=1.1;for(const sd of[-1,1]){for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(sd*(9+i*.8),-18);ctx.quadraticCurveTo(sd*(10+i),-12,sd*(9.5+i*1.2),-6+i);ctx.stroke()}}}
  if(o.talis){frr(-13.5,-44,27,26,6,'#f7f4ea');line(-13,-27,13,-27,'#1a1a1a',1.6);line(-13,-24,13,-24,'#1a1a1a',1.6);frr(-6,-45,12,4,2,'#d8c27a')}
  if(o.vest){frr(-11.5,-43,23,24,4,'#d9ff1e');frr(-11.5,-34,23,3,1,'#cfd6de');frr(-11.5,-27,23,3,1,'#cfd6de');line(-2,-43,-2,-19,'#a8c800',1.5);line(2,-43,2,-19,'#a8c800',1.5)}
  // arms
  ctx.strokeStyle=o.vest?'#2c3a7a':coat;ctx.lineWidth=5;ctx.lineCap='round';
  if(o.armsUp){const a=Math.sin(ph*1.0)*4;ctx.beginPath();ctx.moveTo(-10,-39);ctx.lineTo(-18,-50-a);ctx.stroke();ctx.beginPath();ctx.moveTo(10,-39);ctx.lineTo(18,-50+a);ctx.stroke();
    circ(-18,-51-a,2.8,o.skin||'#f2c9a0');circ(18,-51+a,2.8,o.skin||'#f2c9a0')}
  else if(o.armOut){ctx.beginPath();ctx.moveTo(-10,-39);ctx.lineTo(-13,-24);ctx.stroke();ctx.beginPath();ctx.moveTo(10,-39);ctx.lineTo(21,-33);ctx.stroke();circ(-13,-23,2.8,o.skin||'#f2c9a0');circ(22,-33,2.8,o.skin||'#f2c9a0')}
  else if(o.pump){const a=Math.abs(Math.sin(ph))*7;ctx.beginPath();ctx.moveTo(-10,-39);ctx.lineTo(-13,-24);ctx.stroke();circ(-13,-23,2.8,o.skin||'#f2c9a0');ctx.beginPath();ctx.moveTo(10,-39);ctx.lineTo(17,-46-a);ctx.stroke();circ(17,-48-a,3.4,o.skin||'#f2c9a0')}
  else{const a=o.walk?Math.sin(ph)*3:0;ctx.beginPath();ctx.moveTo(-10,-39);ctx.lineTo(-13+a,-24);ctx.stroke();ctx.beginPath();ctx.moveTo(10,-39);ctx.lineTo(13-a,-24);ctx.stroke();circ(-13+a,-23,2.8,o.skin||'#f2c9a0');circ(13-a,-23,2.8,o.skin||'#f2c9a0')}
  if(o.cross){frr(-10,-34,20,6,3,o.coat||'#17171d');circ(-9,-31,2.8,o.skin||'#f2c9a0');circ(9,-31,2.8,o.skin||'#f2c9a0')}
  if(o.cup){frr(10,-31,7,8,1.5,'#ffffff');frr(10,-31,7,2,1,'#c9a37a')}
  if(o.tefillinArm){line(-12,-36,-13,-26,'#111',2.2)}
  // head
  circ(0,-51,9,o.skin||'#f2c9a0');
  if(o.beard){ctx.fillStyle=o.beard;ctx.beginPath();ctx.moveTo(-8.5,-52);ctx.quadraticCurveTo(-9,-38,0,o.beardLong?-33:-38);ctx.quadraticCurveTo(9,-38,8.5,-52);ctx.quadraticCurveTo(0,-45,-8.5,-52);ctx.fill()}
  circ(-3.2,-52,1.3,'#1a1a1a');circ(3.2,-52,1.3,'#1a1a1a');
  if(o.glasses){ctx.strokeStyle='#b8b8b8';ctx.lineWidth=.9;ctx.beginPath();ctx.arc(-3.4,-52,2.8,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.arc(3.4,-52,2.8,0,Math.PI*2);ctx.stroke();line(-.6,-52.4,.6,-52.4,'#b8b8b8',.9)}
  if(!o.beard){ctx.strokeStyle='#8a4a3a';ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(0,-48,3,0.2,Math.PI-0.2);ctx.stroke()}
  if(o.payos){ctx.strokeStyle=o.payos;ctx.lineWidth=1.8;for(const sd of[-1,1]){ctx.beginPath();ctx.moveTo(sd*8.5,-53);for(let i=0;i<5;i++)ctx.lineTo(sd*(8.5+(i%2?2.5:-.5)),-51+i*2.6);ctx.stroke()}}
  // headwear
  if(o.hat==='fedora'){ell(0,-58,13.5,3.6,'#0b0b0d');frr(-8.5,-70,17,12,4,'#111115');frr(-8.5,-61.5,17,3,1,'#2a2a30');line(-4,-69,4,-69,'#2a2a30',1.5)}
  else if(o.hat==='shtreimel'){ell(0,-59,14,5,'#6b3d17');frr(-11,-67,22,9,5,'#7d4a1e');for(let i=-10;i<=10;i+=3)line(i,-67,i+1,-59,'#5a3212',1);ell(0,-67,8,2.5,'#0b0b0b')}
  else if(o.hat==='kippa'){ell(0,-59,6.5,2.6,o.kippa||'#121212')}
  else if(o.hat==='velvet'){ctx.fillStyle='#0d0d10';ctx.beginPath();ctx.ellipse(0,-57.5,9.6,6.2,0,Math.PI,0);ctx.fill();ell(-2,-61,4,1.4,'rgba(255,255,255,.12)')}
  else if(o.hat==='cap'){ell(0,-57,10,4,'#253064');frr(-8,-63,16,7,4,'#253064');ell(6,-57,8,2,'#1a2350');txt('SECURITY',0,-60,3.6,'#fff')}
  if(o.tefillin){frr(-3,-64,6,6,1,'#0a0a0a');line(-8,-58,8,-58,'#0a0a0a',1.5)}
  ctx.restore();
}

/* top-down car, heading along +x */
function car(x,y,a,col,o){
  o=o||{};ctx.save();ctx.translate(x,y);ctx.rotate(a);
  frr(-25,-12,54,30,9,'rgba(0,0,0,.25)');
  ctx.fillStyle='#111';[[-17,-16],[11,-16],[-17,12],[11,12]].forEach(p=>{rr(p[0],p[1],10,4,1.5);ctx.fill()});
  frr(-26,-14,52,28,8,col);
  ctx.strokeStyle='rgba(0,0,0,.45)';ctx.lineWidth=1.5;rr(-26,-14,52,28,8);ctx.stroke();
  frr(-14,-11,26,22,5,shade(col,-0.22));
  frr(9,-11,8,22,3,'#9fd8ff');frr(-17,-10,5,20,2,'#86c4ec');
  frr(-12,-9,20,18,4,shade(col,0.12));
  frr(-10,-8,15,4,2,'rgba(255,255,255,.28)');frr(13,-12,9,3,1.5,'rgba(255,255,255,.22)'); // gloss on the roof and hood, as the main game's paint
  frr(23,-11,3,5,1,'#fff7b0');frr(23,6,3,5,1,'#fff7b0');
  frr(-26,-11,2.5,5,1,'#e23b3b');frr(-26,6,2.5,5,1,'#e23b3b');
  if(o.brake){frr(-29,-12,5,7,2,'rgba(255,40,40,.7)');frr(-29,5,5,7,2,'rgba(255,40,40,.7)')}
  if(o.label){ctx.rotate(-a);txt(o.label,0,-26,11,'#fff','center',700,'#000')}
  ctx.restore();
}
function shade(hex,p){let c=hex.replace('#','');if(c.length===3)c=c.split('').map(x=>x+x).join('');let n=parseInt(c,16),r=n>>16,g=n>>8&255,b=n&255;
  const f=v=>clamp(Math.round(p<0?v*(1+p):v+(255-v)*p),0,255);return 'rgb('+f(r)+','+f(g)+','+f(b)+')'}
const CAR_COLS=['#cfd5dc','#2b2f36','#f4f4f4','#8a939e','#7a2030','#24447a','#c9b79a','#4a5a3a','#b03a2e','#e9e2d0','#3a3f47'];

function wheelchair(cx,cy,s,col){
  ctx.save();ctx.translate(cx,cy);ctx.scale(s/20,s/20);ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();ctx.arc(-1.5,-7.5,2.2,0,Math.PI*2);ctx.fill();
  ctx.lineWidth=2.4;ctx.beginPath();ctx.moveTo(-1.5,-4);ctx.lineTo(-1.5,2);ctx.lineTo(4.5,2);ctx.lineTo(7,7.5);ctx.stroke();
  ctx.beginPath();ctx.moveTo(-1.5,-1);ctx.lineTo(3.5,-1);ctx.stroke();
  ctx.lineWidth=2;ctx.beginPath();ctx.arc(-1.5,3.5,6.2,Math.PI*0.15,Math.PI*1.4);ctx.stroke();
  ctx.restore();
}
function hcSign(x,y,crossed){ // post base at x,y
  line(x,y,x,y-18,'#9aa2ad',2.5);
  frr(x-12,y-42,24,26,3,'#ffffff');frr(x-10.5,y-40.5,21,23,2,'#1f5fbf');
  wheelchair(x,y-29,18,'#ffffff');
  if(crossed){ctx.strokeStyle='#e0262a';ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y-29,13,0,Math.PI*2);ctx.stroke();line(x-9,y-38,x+9,y-20,'#e0262a',3)}
}

/* aerial tent (white party rental), oblique */
function tentTop(x,y,w,h,letter,hl){
  // guy lines + stakes
  ctx.strokeStyle='rgba(60,60,60,.55)';ctx.lineWidth=1;
  const gl=[[x,y,-12,-10],[x+w,y,12,-10],[x,y+h,-12,10],[x+w,y+h,12,10],[x+w/2,y,0,-14],[x+w/2,y+h,0,14]];
  gl.forEach(g=>{ctx.beginPath();ctx.moveTo(g[0],g[1]);ctx.lineTo(g[0]+g[2],g[1]+g[3]);ctx.stroke();circ(g[0]+g[2],g[1]+g[3],1.8,'#555')});
  // front skirt wall
  frr(x+2,y+h-2,w-4,12,2,'#d5dbe4');for(let i=x+12;i<x+w-6;i+=22)line(i,y+h,i,y+h+9,'#c0c8d4',1);
  ell(x+w/2,y+h+12,w/2,5,'rgba(0,0,0,.15)');
  // hip roof faces
  const r=Math.min(w,h)/2, cx=x+w/2, cy=y+h/2;
  let p1,p2;if(w>=h){p1=[x+r,cy];p2=[x+w-r,cy]}else{p1=[cx,y+r];p2=[cx,y+h-r]}
  if(w>=h){
    poly([x,y,x+w,y,p2[0],p2[1],p1[0],p1[1]],'#ffffff');
    poly([x,y+h,x+w,y+h,p2[0],p2[1],p1[0],p1[1]],'#e9edf4');
    poly([x,y,p1[0],p1[1],x,y+h],'#f2f5fa');
    poly([x+w,y,p2[0],p2[1],x+w,y+h],'#dfe5ee');
  }else{
    poly([x,y,x,y+h,p2[0],p2[1],p1[0],p1[1]],'#f2f5fa');
    poly([x+w,y,x+w,y+h,p2[0],p2[1],p1[0],p1[1]],'#e2e7ef');
    poly([x,y,x+w,y,p1[0],p1[1]],'#ffffff');
    poly([x,y+h,x+w,y+h,p2[0],p2[1]],'#e9edf4');
  }
  ctx.strokeStyle='#b5bfcc';ctx.lineWidth=1.2;
  [[x,y,p1[0],p1[1]],[x,y+h,p1[0],p1[1]],[x+w,y,p2[0],p2[1]],[x+w,y+h,p2[0],p2[1]],[p1[0],p1[1],p2[0],p2[1]]].forEach(l=>line(l[0],l[1],l[2],l[3],'#aeb8c6',1.4));
  // cross bracing seams
  ctx.setLineDash([3,4]);for(let i=1;i<4;i++){line(x+w*i/4,y,x+w*i/4,y+h,'rgba(150,160,175,.45)',1)}ctx.setLineDash([]);
  ctx.strokeStyle=hl?'#ffe23a':'#9aa6b6';ctx.lineWidth=hl?4:1.5;rr(x,y,w,h,3);ctx.stroke();
  // scalloped valance
  for(let i=x;i<x+w-1;i+=10){ctx.fillStyle='#ffffff';ctx.beginPath();ctx.arc(i+5,y+h,5,0,Math.PI);ctx.fill();ctx.strokeStyle='#c4ccd8';ctx.lineWidth=1;ctx.stroke()}
  // peak finials
  circ(p1[0],p1[1],2.5,'#c9d2df');circ(p2[0],p2[1],2.5,'#c9d2df');
  // badge
  const br=Math.min(16,h/2-3);circ(cx,cy,br,'#1e3c78');ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,cy,br,0,Math.PI*2);ctx.stroke();
  txt(letter,cx,cy+1,br*1.2,'#fff','center',800,null,'Rubik, sans-serif');
}
function house(x,y,w,h,label,siding,hl,opt){
  opt=opt||{};const roof=opt.roof||['#5a4a42','#7a645a'];
  const fy=y+h, fh=48;
  ell(x+w/2,fy+fh+4,w/2+8,8,'rgba(0,0,0,.18)');
  frr(x+6,fy,w-12,fh,2,siding);for(let i=fy+6;i<fy+fh;i+=6)line(x+6,i,x+w-6,i,'rgba(0,0,0,.08)',1);
  const ww=22,wh=18;[[x+22,fy+14],[x+56,fy+14],[x+w-78,fy+14],[x+w-44,fy+14]].forEach(p=>{frr(p[0]-4,p[1]-2,ww+8,wh+4,1,'#2f3b4f');frr(p[0],p[1],ww,wh,1,'#bfe6ff');line(p[0]+ww/2,p[1],p[0]+ww/2,p[1]+wh,'#fff',2);line(p[0],p[1]+wh/2,p[0]+ww,p[1]+wh/2,'#fff',2)});
  frr(x+w/2-11,fy+10,22,38,2,'#6b3a1e');circ(x+w/2+6,fy+30,1.8,'#f2c94c');
  frr(x+w/2-26,fy+4,52,5,1,'#e9e3d6');
  frr(x+w/2-22,fy+fh,44,6,1,'#c9c9c9');frr(x+w/2-18,fy+fh+6,36,6,1,'#b6b6b6');frr(x+w/2-14,fy+fh+12,28,6,1,'#a3a3a3');
  line(x+w/2-24,fy+fh-10,x+w/2-24,fy+fh+12,'#fff',2);line(x+w/2+24,fy+fh-10,x+w/2+24,fy+fh+12,'#fff',2);
  poly([x-6,y+h*.5,x+w+6,y+h*.5,x+w-4,y,x+4,y],roof[0]);
  poly([x-8,y+h*.5,x+w+8,y+h*.5,x+w+2,y+h+4,x-2,y+h+4],roof[1]);
  for(let i=y+7;i<y+h*.5;i+=7)line(x,i,x+w,i,'rgba(0,0,0,.18)',1);
  for(let i=y+h*.5+8;i<y+h+4;i+=8)line(x-4,i,x+w+4,i,'rgba(0,0,0,.15)',1);
  line(x-6,y+h*.5,x+w+6,y+h*.5,'rgba(0,0,0,.45)',3);
  if(opt.dormers){for(let i=0;i<4;i++){const dx=x+30+i*(w-60)/3;frr(dx-10,y+h*.5+4,20,12,2,'#bfe6ff');frr(dx-12,y+h*.5+1,24,4,1,roof[0])}}
  if(opt.heb){frr(x+w-118,fy+2,108,11,2,'#ffffff');txt(opt.heb,x+w-64,fy+8,8,'#7a1a1a','center',800,null,'Rubik, sans-serif')}
  if(opt.porch){frr(x+12,fy-4,w*.45,7,1,'#8a5a32');for(let i=0;i<5;i++)line(x+16+i*(w*.45-8)/4,fy+3,x+16+i*(w*.45-8)/4,fy+fh,'#f4efe6',2)}
  if(hl){ctx.strokeStyle='#ffe23a';ctx.lineWidth=4;rr(x-10,y-4,w+20,h+fh+26,8);ctx.stroke()}
  if(!opt.noSign){frr(x+w/2-40,fy+fh+18,80,18,5,'#fffbe8');ctx.strokeStyle='#5a4a20';ctx.lineWidth=1.5;rr(x+w/2-40,fy+fh+18,80,18,5);ctx.stroke();txt(label,x+w/2,fy+fh+27.5,12,'#3a2a10','center',700)}
}
function mini(x,y,a,col){ctx.save();ctx.translate(x,y);ctx.scale(.72,.72);car(0,0,a,col);ctx.restore()}
/* minyan clock: tent -> minute mark */
const MINYAN={'א':0,'ב':15,'ג':30,'ד':45};
function nextMinyan(t){const m=MINYAN[t];if(m===undefined)return null;const d=new Date();const now=d.getMinutes()+d.getSeconds()/60;let diff=m-now;if(diff<0)diff+=60;return Math.ceil(diff)}
function minyanLine(t){const n=nextMinyan(t);if(n===null)return '';const mm=String(MINYAN[t]).padStart(2,'0');return 'Minyan every hour at :'+mm+' · next in '+n+' min'}

/* ================= LEVEL 0 — CAMPUS MAP ================= */
const L0={
  name:'Campus map',
  init(){
    this.zones=[
      {n:'VIP Lot',sub:'Level 1 · Enter by the right driveway',k:'lot',x:30,y:298,w:900,h:202,go:()=>go(1)},
      {n:'Tent ג',sub:minyanLine.bind(null,'ג'),k:'tent',L:'ג',x:66,y:50,w:226,h:70,go:()=>go(3,'ג')},
      {n:'Tent ה',sub:()=>'Daf Yomi shiur playing all day',k:'tent',L:'ה',x:52,y:134,w:240,h:34,go:dafYomi},
      {n:'Tent ד',sub:minyanLine.bind(null,'ד'),k:'tent',L:'ד',x:52,y:182,w:240,h:92,go:()=>go(3,'ד')},
      {n:'Kelim Mikvah',sub:()=>'Freestanding, for toveling dishes',k:'kelim',x:318,y:214,w:52,h:44,go:()=>{SFX.click();toast('Kelim mikvah: tovel your new dishes here.')}},
      {n:'Tent ב',sub:minyanLine.bind(null,'ב'),k:'tent',L:'ב',x:400,y:70,w:212,h:86,go:()=>go(3,'ב')},
      {n:'Tent א',sub:minyanLine.bind(null,'א'),k:'tent',L:'א',x:688,y:62,w:214,h:92,go:()=>go(3,'א')},
      {n:'20 Forshay',sub:()=>'Rabbi YY Jacobson\'s minyan · office downstairs',k:'house',x:400,y:172,w:222,h:56,hy:120,siding:'#e6ecf1',opt:{roof:['#6f757e','#8d949d']},go:()=>go(3,'20')},
      {n:'18 Forshay (Main)',sub:()=>'Coffee room · men\'s mikvah downstairs · Level 2',k:'house',x:688,y:172,w:214,h:56,hy:120,siding:'#d9a565',opt:{roof:['#a8733e','#c48a50'],heb:'בית מדרש אור חיים',porch:true,dormers:true},go:()=>go(2)},
      {n:'Mobile Sofer Stam Trailer',sub:()=>'Get your tefillin checked',k:'trailer',x:906,y:196,w:30,h:68,go:soferVisit}
    ];
    this.cars=[{x:-60,v:90,y:578,c:'#2b2f36'},{x:500,v:-70,y:556,c:'#cfd5dc'}];
    this.walkers=[{t:0,s:.06,path:[[795,300],[795,320],[300,320],[300,280]]},{t:.5,s:.05,path:[[511,296],[511,330],[640,330],[640,290]]}];
    this.lotCars=[];
    const cols=CAR_COLS;
    for(let i=0;i<12;i++)if(Math.random()<.8)this.lotCars.push([240+i*47+23,478,-Math.PI/2,pick(cols)]);
    for(let i=0;i<4;i++)if(Math.random()<.85)this.lotCars.push([62,322+i*38,Math.PI,pick(cols)]);
    for(let i=0;i<4;i++)if(Math.random()<.85)this.lotCars.push([898,338+i*36,0,pick(cols)]);
    for(let i=0;i<5;i++)this.lotCars.push([708+i*40,318,-Math.PI/2,pick(cols)]);
    for(let i=0;i<3;i++)this.lotCars.push([330+i*36,312,-Math.PI/2,pick(cols)]);
  },
  hover(){for(let i=this.zones.length-1;i>=0;i--){const z=this.zones[i];const hh=z.hy||z.h;if(mouse[0]>=z.x&&mouse[0]<=z.x+z.w&&mouse[1]>=z.y&&mouse[1]<=z.y+hh)return z}return null},
  click(x,y){mouse=[x,y];const z=this.hover();if(z){SFX.click();z.go()}},
  update(dt){this.cars.forEach(c=>{c.x+=c.v*dt;if(c.v>0&&c.x>1020)c.x=-80;if(c.v<0&&c.x<-80)c.x=1020});this.walkers.forEach(w=>{w.t=(w.t+w.s*dt)%1})},
  actions(){return{e:{label:'Start at VIP Lot',fn:()=>go(1)}}},
  draw(){
    ctx.fillStyle='#5fae4c';ctx.fillRect(0,0,W,H);
    for(let i=-H;i<W;i+=44)poly([i,0,i+22,0,i+22+H*.35,H,i+H*.35,H],'rgba(255,255,255,.07)');
    // fence + tree border (back and sides)
    ctx.strokeStyle='#8a5a32';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(34,520);ctx.lineTo(34,40);ctx.lineTo(926,40);ctx.lineTo(926,520);ctx.stroke();
    for(let x=10;x<W;x+=28)tree(x,20,15);
    for(let y=60;y<500;y+=34){tree(14,y,14);tree(946,y,14)}
    // back paths
    frr(904,60,16,240,6,'#9a9ea7');frr(612,58,292,10,4,'#9a9ea7');
    // utilities behind / between
    frr(44,64,12,12,2,'#222');frr(44,80,12,12,2,'#222');frr(40,96,12,10,2,'#c0392b');
    frr(322,60,24,94,3,'#3a86d0');frr(350,60,30,30,3,'#e9edf2');frr(350,96,30,30,3,'#d5dbe4');
    // pergola
    frr(628,176,52,108,2,'#7b8f3a');for(let y=180;y<284;y+=9)line(628,y,680,y,'#a0703e',3);line(628,176,628,284,'#6b4524',3);line(680,176,680,284,'#6b4524',3);
    // street, sidewalk, grass strip
    ctx.fillStyle='#474c55';ctx.fillRect(0,545,W,55);line(0,545,W,545,'#8d9097',2);
    ctx.setLineDash([26,18]);line(0,575,W,575,'#f2c94c',3);ctx.setLineDash([]);
    frr(0,520,W,25,0,'#d4d6da');frr(0,532,W,7,0,'#a34a3a');
    txt('FORSHAY ROAD',300,592,13,'rgba(255,255,255,.5)','center',700);
    this.cars.forEach(c=>car(c.x,c.y,c.v>0?0:Math.PI,c.c));
    const hz=this.hover();
    for(const z of this.zones){
      const hl=hz===z;
      if(z.k==='lot')this.lot(z,hl);
      else if(z.k==='tent')tentTop(z.x,z.y,z.w,z.h,z.L,hl);
      else if(z.k==='house')house(z.x,z.y,z.w,z.h,z.n.replace(' (Main)',''),z.siding,hl,z.opt);
      else if(z.k==='trailer')this.trailer(z,hl);
      else if(z.k==='kelim'){frr(z.x,z.y+10,z.w,z.h-10,3,'#f4f4f0');poly([z.x-4,z.y+12,z.x+z.w/2,z.y,z.x+z.w+4,z.y+12],'#3b3f46');frr(z.x+z.w/2-6,z.y+22,12,22,1,'#5a7aa8');ctx.strokeStyle=hl?'#ffe23a':'#999';ctx.lineWidth=hl?3:1;rr(z.x-6,z.y-4,z.w+12,z.h+8,4);ctx.stroke();txt('KELIM',z.x+z.w/2,z.y+z.h+9,9,'#fff','center',800,'#000')}
    }
    // tent ה screen hint
    txt('▶ DAF YOMI',248,151,9,'#1e3c78','center',800);
    this.walkers.forEach(w=>{const p=pathAt(w.path,w.t);person(p[0],p[1],.42,{hat:'fedora',beard:'#2b1d12',walk:true,ph:T*10})});
    if(hz){const sub=typeof hz.sub==='function'?hz.sub():hz.sub||'';ctx.font='600 11px Outfit, system-ui, sans-serif';const tw=Math.max(170,hz.n.length*9+24,ctx.measureText(sub).width+24);
      const bx=clamp(mouse[0]+14,4,W-tw-4),by=clamp(mouse[1]-48,4,H-50);frr(bx,by,tw,42,8,'rgba(16,20,36,.92)');
      txt(hz.n,bx+10,by+14,15,'#fff','left',700);txt(sub,bx+10,by+31,11,'#d9ff2a','left',600)}
    txt('Tap a building, tent, the trailer or the lot',700,592,13,'#fff','center',700,'rgba(0,0,0,.55)');
  },
  trailer(z,hl){
    const {x,y,w,h}=z;
    ell(x+w/2,y+h+4,w/2+4,4,'rgba(0,0,0,.25)');
    frr(x,y,w,h,4,'#fbfbf7');frr(x,y+4,w,5,0,'#c9a227');frr(x,y+h*.55,w,h*.45-3,2,'#2a6fd0');frr(x+4,y+h*.62,w-8,10,1,'#e23b3b');
    frr(x+5,y+14,w-10,14,2,'#a9dcff');
    circ(x+5,y+h+1,4,'#151515');circ(x+w-5,y+h+1,4,'#151515');
    line(x+w/2,y+h+3,x+w/2,y+h+10,'#555',3);
    ctx.strokeStyle=hl?'#ffe23a':'#8b94a3';ctx.lineWidth=hl?3:1.2;rr(x,y,w,h,4);ctx.stroke();
    txt('SOFER',x+w/2-4,y-12,9,'#fff','center',800,'#1e3c78');txt('STAM',x+w/2-4,y-3,9,'#fff','center',800,'#1e3c78');
  },
  lot(z,hl){
    frr(30,292,900,212,6,'#8f949d');
    // openings through the grass strip
    frr(126,500,96,22,0,'#8f949d');frr(800,500,72,22,0,'#8f949d');
    // grass strip with boulders
    [[30,96],[222,578]].forEach(s=>{frr(s[0],500,s[1],20,0,'#58a548');for(let x=s[0]+10;x<s[0]+s[1]-6;x+=26)ell(x,510,7,4.5,'#d8d1c0')});frr(872,500,58,20,0,'#58a548');
    // stall lines
    for(let i=0;i<=12;i++)line(240+i*47,456,240+i*47,500,'#fff',1.5);
    for(let i=0;i<=4;i++)line(34,306+i*38,92,296+i*38,'#fff',1.5);
    for(let i=0;i<=4;i++)line(870,322+i*36,928,322+i*36,'#fff',1.5);
    for(let i=0;i<=5;i++)line(688+i*40,296,688+i*40,338,'#fff',1.5);
    for(let i=0;i<3;i++){frr(689+i*40,297,38,40,1,'rgba(31,95,191,.55)')}
    this.lotCars.forEach(c=>mini(c[0],c[1],c[2],c[3]));
    tree(470,500,30);
    txt('VIP',640,405,40,'rgba(255,255,255,.6)','center',700);
    // flow arrows
    const ar=(x,y,a)=>{ctx.save();ctx.translate(x,y);ctx.rotate(a);poly([-10,-3,3,-3,3,-7,11,0,3,7,3,3,-10,3],'rgba(255,255,255,.85)');ctx.restore()};
    ar(836,470,-Math.PI/2);ar(836,380,-Math.PI/2);ar(700,360,Math.PI);ar(400,380,Math.PI);ar(174,420,Math.PI/2);ar(174,480,Math.PI/2);
    txt('IN',836,512,10,'#ffe23a','center',800,'#000');txt('OUT',174,512,10,'#ffe23a','center',800,'#000');
    frr(796,516,8,6,1,'#ff7a1a');frr(866,516,8,6,1,'#ff7a1a');
    person(790,524,.44,{vest:true,hat:'cap'});
    ctx.strokeStyle=hl?'#ffe23a':'rgba(255,255,255,.25)';ctx.lineWidth=hl?4:1;rr(30,292,900,212,6);ctx.stroke();
  }
};
function pathAt(p,t){const segs=p.length-1;const f=t*segs;const i=Math.min(segs-1,Math.floor(f));const k=f-i;return[p[i][0]+(p[i+1][0]-p[i][0])*k,p[i][1]+(p[i+1][1]-p[i][1])*k]}
function soferVisit(){
  showDialog('Sofer Stam','Morning! Want me to check your tefillin before davening? $5, two minutes.',[
    {label:'Pay $5',fn:()=>{if(S.cash<5){toast('Not enough cash.');closeDialog();return}mod('cash',-5);mod('kavana',8);SFX.good();toast('Tefillin checked. Kosher! +8 Kavana');closeDialog()}},
    {label:'Maybe later',fn:closeDialog}
  ]);
}
function dafYomi(){
  showDialog('Tent ה','The daf yomi shiur is playing on the big screen, on a loop all day. Sit and catch a few minutes?',[
    {label:'Learn a few minutes',fn:()=>{mod('kavana',6);mod('patience',5);SFX.good();toast('Learned a few blatt-minutes. +6 Kavana, +5 Patience');closeDialog()}},
    {label:'Head to a minyan',fn:closeDialog}
  ]);
}

/* ================= LEVEL 1 — VIP LOT ================= */
const FAKE_PERMITS=['a laminated Costco card','"VIP" written on a napkin in Sharpie','an expired 2009 bus pass','your kid\'s library card','a handicapped tag drawn in crayon','a Kupat Ha\'ir tzedakah receipt'];
const EXCUSES=['"I\'m the tenth man! They can\'t start without me!"','"My wife\'s cousin is the gabbai."','"I\'m only davening quickly. Forty-five minutes, tops."','"Bad knee. From leaning in Shmoneh Esrei."','"I\'m the baal korei and leining is in four minutes!"','"I\'m just going to the mikvah, five minutes!"'];
const L1={
  name:'Level 1 · VIP Lot',
  init(){
    this.car={x:600,y:570,a:0,v:0};this.rev=false;this.passed=false;this.parked=false;this.parkT=0;this.bc=0;this.gcd=0;this.near=false;
    this.guard={x:772,y:530};this.say='';this.sayT=0;S.bumper=100;
    const st=[];
    for(let i=0;i<6;i++)st.push({x:650+i*48,y:150,w:48,h:80,o:'v',out:[0,1],row:'T18',i,hc:i<3});
    for(let i=0;i<5;i++)st.push({x:345+i*48,y:150,w:48,h:80,o:'v',out:[0,1],row:'T20',i});
    for(let i=0;i<4;i++)st.push({x:30,y:300+i*52,w:85,h:52,o:'h',out:[1,0],row:'L',i});
    for(let i=0;i<4;i++)st.push({x:870,y:300+i*52,w:70,h:52,o:'h',out:[-1,0],row:'R',i});
    for(let i=0;i<11;i++)st.push({x:240+i*49,y:430,w:49,h:82,o:'v',out:[0,-1],row:'B',i});
    this.stalls=st;
    this.target=pick(st.filter(s=>!s.hc));
    this.parkedCars=[];
    for(const s of st){
      if(s===this.target)continue;
      const adj=s.row===this.target.row&&Math.abs(s.i-this.target.i)===1;
      if(s.hc||adj||Math.random()<.72){
        let ox=rnd(-4,4),oy=rnd(-4,4);
        if(adj){const toward=Math.sign(this.target.i-s.i)*rnd(5,9);if(s.o==='v')ox=toward;else oy=toward}
        this.parkedCars.push({s,ox,oy,col:pick(CAR_COLS),d:0,npc:false,flip:Math.random()<.5});
      }
    }
    const near=this.parkedCars.filter(p=>!p.s.hc).sort((a,b)=>dist(a.s.x,a.s.y,this.target.x,this.target.y)-dist(b.s.x,b.s.y,this.target.x,this.target.y)).slice(0,4);
    near.forEach((p,i)=>{p.npc=true;p.state='wait';p.t=1.5+i*1.3+rnd(0,1.5);p.max=rnd(48,64)});
    this.traffic={on:false,t:4,path:[[828,500],[828,265],[180,265],[180,500],[180,640]],seg:0,x:828,y:500,a:-Math.PI/2,col:'#f4f4f4'};
    this.walls=[{x:0,y:0,w:30,h:540},{x:940,y:0,w:30,h:540},{x:0,y:0,w:330,h:228},{x:330,y:0,w:610,h:150},
      {x:30,y:512,w:95,h:28},{x:235,y:512,w:555,h:28},{x:866,y:512,w:74,h:28},
      {x:-30,y:500,w:30,h:120},{x:960,y:500,w:30,h:120},{x:0,y:596,w:960,h:30}];
    toast('Drive to the guard at the right driveway.',3000);
  },
  carRect(p){const s=p.s;let cx=s.x+s.w/2+p.ox+s.out[0]*p.d,cy=s.y+s.h/2+p.oy+s.out[1]*p.d;return s.o==='v'?{x:cx-14,y:cy-26,w:28,h:52,cx,cy}:{x:cx-26,y:cy-14,w:52,h:28,cx,cy}},
  trafRect(){const t=this.traffic;const v=Math.abs(Math.sin(t.a))>.5;return v?{x:t.x-14,y:t.y-26,w:28,h:52}:{x:t.x-26,y:t.y-14,w:52,h:28}},
  circles(x,y,a){const c=Math.cos(a),s=Math.sin(a);return[[x+c*15,y+s*15],[x,y],[x-c*15,y-s*15]]},
  hitRects(x,y,a){
    const R=13, cs=this.circles(x,y,a);
    const rects=[...this.walls];
    if(!this.passed){rects.push({x:790,y:512,w:76,h:24});rects.push({x:125,y:512,w:110,h:24})}
    for(const c of cs){
      for(const r of rects){if(cr(c[0],c[1],R,r))return 'wall'}
      for(const p of this.parkedCars){if(cr(c[0],c[1],R-1,this.carRect(p)))return 'car'}
      if(this.traffic.on&&cr(c[0],c[1],R-1,this.trafRect()))return 'car';
      if(dist(c[0],c[1],this.guard.x,this.guard.y)<R+12)return 'guard';
    }
    return null;
  },
  bump(kind){
    if(this.bc>0)return;this.bc=.7;SFX.bump();
    S.bumper=clamp(S.bumper-(kind==='car'?9:6),0,100);mod('patience',-4);mod('kavana',-2);
    addFx(this.car.x,this.car.y-30,kind==='guard'?'HEY! Watch it!':'BUMP!','#ffdf3a');
    if(kind==='guard'){this.say='You almost ran me over!';this.sayT=2}
    if(S.bumper<=0){S.bumper=35;mod('patience',-10);toast('Your bumper fell off. Duct tape applied. -10 Patience');SFX.bad()}
  },
  update(dt){
    const c=this.car;this.bc-=dt;this.gcd-=dt;this.sayT-=dt;
    const [dx,dy]=dirInput();
    if(!this.parked){
      if(dx||dy){
        const tg=Math.atan2(dy,dx),diff=angDiff(tg,c.a);
        if(Math.abs(diff)>2.35&&c.v<35)this.rev=true;else if(Math.abs(diff)<1.4)this.rev=false;
        if(this.rev){const d2=angDiff(tg,c.a+Math.PI);this.na=c.a+clamp(d2,-1,1)*2.8*dt*Math.min(1,Math.abs(c.v)/40+.35);c.v=Math.max(-85,c.v-230*dt)}
        else{this.na=c.a+clamp(diff,-1,1)*3.6*dt*Math.min(1,Math.abs(c.v)/45+.35);const want=Math.cos(diff)>.3?175:55;c.v=c.v<want?Math.min(want,c.v+250*dt):c.v-260*dt}
      }else{this.na=c.a;c.v*=Math.pow(.015,dt);if(Math.abs(c.v)<4)c.v=0}
      if(this.na!==c.a){if(!this.hitRects(c.x,c.y,this.na))c.a=this.na}
      const nx=c.x+Math.cos(c.a)*c.v*dt, ny=c.y+Math.sin(c.a)*c.v*dt;
      const hit=this.hitRects(nx,ny,c.a);
      if(hit){if(Math.abs(c.v)>18)this.bump(hit);c.v=-c.v*.3}else{c.x=nx;c.y=ny}
      const t=this.target;const inside=this.circles(c.x,c.y,c.a).every(p=>p[0]>t.x-5&&p[0]<t.x+t.w+5&&p[1]>t.y-5&&p[1]<t.y+t.h+5);
      const aligned=t.o==='v'?Math.abs(Math.sin(c.a))>.88:Math.abs(Math.cos(c.a))>.88;
      if(inside&&aligned&&Math.abs(c.v)<20){this.parkT+=dt;if(this.parkT>.7){this.parked=true;c.v=0;SFX.good();mod('kavana',8);toast('Parked! Now don\'t get hit. Press E to walk into 18 Forshay.',3500)}}else this.parkT=0;
    }
    const gd=dist(c.x,c.y,this.guard.x,this.guard.y);
    this.near=!this.passed&&gd<140;
    if(this.near&&!dialog&&this.gcd<=0){
      showDialog('Guard','This lot is reserved ONLY for people with a valid parking permit or a handicapped permit!',[
        {label:'Show fake permit',fn:()=>this.tryPass('permit')},{label:'Make up an excuse',fn:()=>this.tryPass('excuse')}]);
    }
    if(!this.near&&dialog&&dialog.who==='Guard')closeDialog();
    for(const p of this.parkedCars){
      if(!p.npc)continue;p.t-=dt;
      const sp=45*dt;let nd=p.d;
      if(p.state==='wait'&&p.t<=0){p.state='out'}
      else if(p.state==='out'){nd=Math.min(p.max,p.d+sp);if(nd>=p.max){p.state='hold';p.t=rnd(1,2.2)}}
      else if(p.state==='hold'&&p.t<=0){p.state='in'}
      else if(p.state==='in'){nd=Math.max(0,p.d-sp);if(nd<=0){p.state='wait';p.t=rnd(2.5,5.5)}}
      if(nd!==p.d){const od=p.d;p.d=nd;const r=this.carRect(p);
        const blocked=this.circles(c.x,c.y,c.a).some(q=>cr(q[0],q[1],13,r));
        if(blocked){p.d=od;
          // a car pulling out into you after you've parked = you get hit
          if(this.parked&&this.bc<=0){this.bump('car');addFx(r.cx,r.cy-30,'CRUNCH!','#ff6b6b')}
          else if(Math.random()<dt*.8){SFX.horn();addFx(r.cx,r.cy-30,'BEEP!','#fff')}}}
    }
    const tr=this.traffic;
    if(!tr.on){tr.t-=dt;if(tr.t<=0){tr.on=true;tr.seg=0;tr.x=828;tr.y=500;tr.a=-Math.PI/2;tr.col=pick(CAR_COLS)}}
    else{
      const tgt=tr.path[tr.seg+1];const ang=Math.atan2(tgt[1]-tr.y,tgt[0]-tr.x);tr.a=ang;
      const ahead=[tr.x+Math.cos(ang)*55,tr.y+Math.sin(ang)*55];
      const stop=dist(ahead[0],ahead[1],c.x,c.y)<50;tr.brake=stop;
      if(!stop){const step=70*dt,dd=dist(tr.x,tr.y,tgt[0],tgt[1]);if(dd<=step){tr.x=tgt[0];tr.y=tgt[1];tr.seg++;if(tr.seg>=tr.path.length-1){tr.on=false;tr.t=rnd(5,9)}}else{tr.x+=Math.cos(ang)*step;tr.y+=Math.sin(ang)*step}}
    }
  },
  tryPass(kind){
    closeDialog();this.gcd=1.6;
    const ok=Math.random()<.5;
    if(kind==='permit'){const f=pick(FAKE_PERMITS);this.say=ok?'Hmm... looks legit. Go ahead.':'That\'s '+f+'. Nice try.';toast('You flash '+f+'.',2600)}
    else{const e=pick(EXCUSES);this.say=ok?'Oy. Fine. Just go.':'I\'ve heard that one six times today.';toast('You: '+e,2800)}
    this.sayT=2.6;
    if(ok){this.passed=true;SFX.whistle();mod('kavana',2);addFx(this.guard.x,this.guard.y-70,'LET IN!','#7dff8a');setTimeout(()=>{if(LV===L1)toast('You\'re in! Find YOUR SPOT (flashing yellow) and squeeze in.',3500)},900)}
    else{SFX.bad();mod('patience',-10);mod('kavana',-5);S.bumper=clamp(S.bumper-5,0,100);addFx(this.guard.x,this.guard.y-70,'DENIED','#ff6b6b')}
  },
  actions(){if(this.parked)return{e:{label:'Walk to 18 Forshay',fn:()=>go(2)}};return{}},
  draw(){
    const c=this.car;
    ctx.fillStyle='#5aa648';ctx.fillRect(0,0,W,H);
    // street + sidewalk + grass strip
    frr(0,512,W,28,0,'#58a548');frr(0,526,W,14,0,'#d3d5d9');frr(0,533,W,5,0,'#a34a3a');
    for(let x=40;x<W;x+=34)if(!(x>120&&x<240)&&!(x>785&&x<870))ell(x,518,7,4.5,'#d8d1c0');
    ctx.fillStyle='#474c55';ctx.fillRect(0,540,W,60);line(0,540,W,540,'#8e9198',2);
    ctx.setLineDash([26,18]);line(0,594,W,594,'#f2c94c',3);ctx.setLineDash([]);
    txt('FORSHAY ROAD',470,582,13,'rgba(255,255,255,.45)','center',700);
    // lot asphalt
    frr(30,228,910,284,0,'#8a8f98');frr(330,145,610,90,0,'#8a8f98');frr(790,510,76,32,0,'#8a8f98');frr(125,510,110,32,0,'#8a8f98');
    for(let i=0;i<80;i++){const sx=(i*137)%900+34,sy=(i*71)%280+232;circ(sx,sy,1,'rgba(0,0,0,.12)')}
    for(const s of this.stalls){
      if(s.hc){frr(s.x+2,s.y+2,s.w-4,s.h-4,2,'rgba(31,95,191,.6)');wheelchair(s.x+s.w/2,s.y+s.h/2+8,20,'rgba(255,255,255,.85)')}
      if(s.o==='v'){line(s.x,s.y,s.x,s.y+s.h,'#eee',2);line(s.x+s.w,s.y,s.x+s.w,s.y+s.h,'#eee',2)}
      else{line(s.x,s.y,s.x+s.w,s.y,'#eee',2);line(s.x,s.y+s.h,s.x+s.w,s.y+s.h,'#eee',2)}
    }
    const arrow=(x,y,a)=>{ctx.save();ctx.translate(x,y);ctx.rotate(a);poly([-14,-4,4,-4,4,-10,16,0,4,10,4,4,-14,4],'rgba(255,255,255,.8)');ctx.restore()};
    arrow(828,470,-Math.PI/2);arrow(828,360,-Math.PI/2);arrow(640,265,Math.PI);arrow(460,265,Math.PI);arrow(280,265,Math.PI);arrow(180,330,Math.PI/2);arrow(180,430,Math.PI/2);
    txt('IN',828,504,12,'#ffe23a','center',800,'#000');txt('OUT',180,504,12,'#ffe23a','center',800,'#000');
    txt('ONE WAY',560,288,10,'rgba(255,255,255,.7)','center',700);
    // target
    const t=this.target,pl=.5+.5*Math.sin(T*6);
    ctx.fillStyle='rgba(255,226,58,'+(.18+.22*pl)+')';ctx.fillRect(t.x+3,t.y+3,t.w-6,t.h-6);
    ctx.strokeStyle='rgba(255,226,58,'+(.6+.4*pl)+')';ctx.lineWidth=3;ctx.setLineDash([8,5]);ctx.strokeRect(t.x+3,t.y+3,t.w-6,t.h-6);ctx.setLineDash([]);
    // sofer trailer (obstacle, parked in the lot)
    // tent ד (front-left)
    tentTop(8,8,312,198,'ד');
    // houses
    house(345,2,270,58,'20 FORSHAY','#e6ecf1',false,{roof:['#6f757e','#8d949d'],noSign:true});
    house(655,2,278,58,'18 FORSHAY','#d9a565',false,{roof:['#a8733e','#c48a50'],heb:'בית מדרש אור חיים',porch:true,dormers:true,noSign:true});
    txt('20 FORSHAY',480,136,13,'#fff','center',800,'#333');txt('18 FORSHAY',870,136,13,'#fff','center',800,'#5a3a10');
    // cars
    for(const p of this.parkedCars){const r=this.carRect(p);const a=p.s.o==='v'?(p.flip?Math.PI/2:-Math.PI/2):(p.flip?0:Math.PI);car(r.cx,r.cy,a,p.col,{brake:p.npc&&p.state!=='wait'})}
    if(this.traffic.on)car(this.traffic.x,this.traffic.y,this.traffic.a,this.traffic.col,{brake:this.traffic.brake});
    car(c.x,c.y,c.a,'#ff7a1a',{label:'YOU',brake:this.rev&&c.v<0});
    if(!this.parked)txt('YOUR SPOT',t.x+t.w/2,t.y+t.h/2,11,'#ffe23a','center',800,'#000');
    if(this.passed&&!this.parked){const ga=Math.atan2(t.y+t.h/2-c.y,t.x+t.w/2-c.x);if(dist(c.x,c.y,t.x+t.w/2,t.y+t.h/2)>90){ctx.save();ctx.translate(c.x+Math.cos(ga)*42,c.y+Math.sin(ga)*42);ctx.rotate(ga);poly([-6,-6,8,0,-6,6],'#ffe23a','#000',1.5);ctx.restore()}}
    // crossed-out handicapped signs in front of 18
    for(const s of this.stalls)if(s.hc)hcSign(s.x+s.w/2,s.y+8,true);
    // barriers
    if(!this.passed){for(let i=0;i<4;i++)frr(792+i*18,514,18,8,0,i%2?'#ffffff':'#e0262a');frr(862,508,7,20,2,'#333');
      for(let i=0;i<5;i++)frr(127+i*21,514,21,8,0,i%2?'#ffffff':'#e0262a')}
    else{ctx.save();ctx.translate(866,518);ctx.rotate(-1.35);for(let i=0;i<4;i++)frr(-72+i*18,-4,18,8,0,i%2?'#ffffff':'#e0262a');ctx.restore();frr(862,508,7,20,2,'#333')}
    const g=this.guard;person(g.x,g.y,1,{vest:true,hat:'cap',beard:'#3a2a1a',armOut:this.near&&!this.passed,coat:'#2c3a7a'});
    if(this.sayT>0&&this.say)bubble(g.x-40,g.y-78,this.say,300);
    else if(this.near&&!this.passed)bubble(g.x-40,g.y-78,'Permit holders ONLY!',220);
    // under the floating HUD pills, in their dark purple glass
    const by=84;frr(16,by,170,40,12,'rgba(26,13,51,.72)');txt('BUMPER HEALTH',26,by+12,11,'#fff','left',800);
    frr(26,by+22,150,8,4,'rgba(255,255,255,.22)');frr(26,by+22,150*S.bumper/100,8,4,S.bumper>60?'#62d474':S.bumper>30?'#ffa646':'#ff5a5a');
    txt(Math.round(S.bumper)+'%',176,by+12,11,'#fff','right',700);
  }
};
function cr(cx,cy,r,R){const nx=clamp(cx,R.x,R.x+R.w),ny=clamp(cy,R.y,R.y+R.h);return (cx-nx)*(cx-nx)+(cy-ny)*(cy-ny)<r*r}

/* ================= LEVEL 2 — COFFEE ROOM (narrow walkway: stations on your right, coat rack on your left) ================= */
const L2={
  name:'Level 2 · 18 Forshay coffee room',
  init(){
    this.WW=1560;this.p={x:1470,y:480,ph:0,face:-1,moving:false};this.cam=this.WW-W;this.cool=0;this.cupT=0;this.got={};this.spills=[];this.stun=0;
    this.st=[{x:1280,k:'milk',lab:'Milk station',act:'Grab milk',pat:6},{x:1100,k:'hot',lab:'Hot water urn',act:'Hot water',pat:5},{x:930,k:'inst',lab:'Instant coffee, sugar, cocoa',act:'Instant coffee',pat:8},{x:740,k:'fresh',lab:'Fresh coffee urn',act:'Fresh coffee',pat:14},{x:570,k:'apples',lab:'Apples',act:'Grab an apple',pat:6},{x:420,k:'cookies',lab:'Cookie dispenser',act:'Grab a cookie',pat:7}];
    const looks=[{hat:'fedora',beard:'#1f150d'},{hat:'fedora',beard:'#d8d8d8',beardLong:true},{hat:'kippa',beard:'#5a3a1a'},{hat:'fedora',beard:'#3b2a1a',long:true},{hat:'shtreimel',beard:'#2a1a10'},{hat:'fedora',beard:'#2a1a10',talis:true}];
    this.walkers=[];
    for(let i=0;i<7;i++){const lk=pick(looks);this.walkers.push(Object.assign({x:rnd(300,1350),y:rnd(462,506),vx:rnd(70,130)*(Math.random()<.5?-1:1),vy:rnd(-8,8),sp:rnd(80,115),ph:rnd(0,6),cup:Math.random()<.5,turn:rnd(1,4)},lk))}
    toast('Narrow walkway! Head LEFT to the door. Coats on your left, coffee on your right.',3500);
  },
  update(dt){
    const p=this.p;this.cool-=dt;this.cupT-=dt;this.stun-=dt;
    const [dx,dy]=dirInput();
    const onSpill=this.spills.some(q=>Math.abs(q.x-p.x)<34&&Math.abs(q.y-p.y)<14);
    const sp=this.stun>0?0:(onSpill?105:170);
    p.x=clamp(p.x+dx*sp*dt,80,this.WW-40);p.y=clamp(p.y+dy*sp*.5*dt,462,506);
    p.moving=!!(dx||dy)&&sp>0;if(dx)p.face=dx;if(p.moving)p.ph+=dt*11;
    this.cam=clamp(p.x-W*.5,0,this.WW-W);
    for(const w of this.walkers){
      w.turn-=dt;
      const dxp=p.x-w.x,near=Math.abs(dxp)<260;
      // aggressive: head straight at you when you are close, otherwise pace the aisle fast
      if(near&&w.turn<=0){w.vx=Math.sign(dxp||1)*w.sp*.75;w.turn=rnd(.8,1.8)}
      else if(!near&&w.turn<=0){w.turn=rnd(1,2.5);if(Math.random()<.5)w.vx=Math.sign(w.vx||1)*-1*w.sp}
      if(near)w.vy=clamp((p.y-w.y)*1.4,-35,35);
      w.x+=w.vx*dt;w.y+=w.vy*dt;w.ph+=dt*11;
      if(w.x<120||w.x>this.WW-60)w.vx*=-1;
      w.y=clamp(w.y,462,506);w.x=clamp(w.x,120,this.WW-60);
      if(Math.abs(w.x-p.x)<30&&Math.abs(w.y-p.y)<18){
        // blocked: shoved back, frozen a moment, coffee everywhere
        if(this.cool<=0){p.x=clamp(p.x+(p.x<w.x?-22:22),80,this.WW-40);this.cool=1.6;this.stun=.4;w.vx=(p.x<w.x?1:-1)*w.sp;w.turn=1.6;
          this.spills.push({x:(p.x+w.x)/2,y:clamp(p.y+8,470,510),r:rnd(30,44),t:0});if(this.spills.length>6)this.spills.shift();
          SFX.bump();mod('patience',-5);mod('kavana',-3);addFx(p.x-this.cam,p.y-90,pick(['Coffee spill!','Watch it!','Oy, my coffee!','Excuse me!']),'#ffdf3a')}
      }
    }
    for(const q of this.spills)q.t+=dt;
  },
  nearSt(){const p=this.p;return this.st.find(u=>Math.abs(p.x-u.x)<80)},
  actions(){
    const p=this.p,a={};
    if(p.x<260)a.e={label:'Out to Tent א',fn:()=>go(3,'א')};
    else{const u=this.nearSt();if(u&&(this.got[u.k]||0)<2)a.e={label:u.act,fn:()=>{this.got[u.k]=(this.got[u.k]||0)+1;if(u.k==='fresh'||u.k==='inst'||u.k==='hot')this.cupT=12;SFX.sip();mod('patience',u.pat);addFx(p.x-this.cam,p.y-90,'+'+u.pat+' Patience','#ffa646')}}}
    return a;
  },
  stationArt(u){
    const x=u.x;
    const cab=(w)=>{frr(x-w/2,262,w,92,2,'#9ea5ad');frr(x-w/2,262,w,10,1,'#c9cfd6');frr(x-w/2+6,284,w/2-9,60,1,'#8a9199');frr(x+3,284,w/2-9,60,1,'#8a9199');frr(x-4,300,3,12,1,'#222');frr(x+1,300,3,12,1,'#222')};
    if(u.k==='milk'){cab(130);frr(x-52,196,104,66,3,'#3a3f45');frr(x-46,202,92,54,2,'#c9e6f2');frr(x-26,212,18,36,2,'#f4f4f4');frr(x+4,212,18,36,2,'#f4f4f4');frr(x+36,218,6,30,1,'#f4f4f4');frr(x-26,212,18,8,1,'#d63a3a');frr(x+4,212,18,8,1,'#d63a3a');frr(x+60,206,26,56,3,'#fbfbfb');frr(x+60,206,26,12,2,'#d63a3a');frr(x+70,196,6,12,1,'#d63a3a')}
    else if(u.k==='hot'){cab(110);frr(x-30,176,60,86,7,'#c4c9d0');frr(x-30,176,18,86,7,'#e6e9ee');frr(x-34,170,68,10,4,'#9aa1aa');frr(x+28,236,14,6,2,'#2b2b2b');circ(x,205,9,'#fff');line(x,205,x+3,198,'#c0392b',2);for(let i=0;i<3;i++){const sy=160-((T*28+i*18)%44);ctx.globalAlpha=.5*(1-(160-sy)/44);circ(x-8+i*8+Math.sin(T*2+i)*3,sy,5,'#fff');ctx.globalAlpha=1}}
    else if(u.k==='inst'){cab(120);for(let i=0;i<4;i++){const dx=x-48+i*28;frr(dx-8,196,16,40,3,i===0?'#7a5230':i===1?'#e8dcc0':i===2?'#f4f4f4':'#5a3a22');frr(dx-6,236,12,8,1,'#222');frr(dx-8,190,16,8,2,'#d9d9d9')}frr(x-50,252,100,10,2,'#fff');frr(x-34,240,18,14,2,'#fff');frr(x-6,240,18,14,2,'#fff')}
    else if(u.k==='fresh'){cab(130);frr(x-38,172,76,90,8,'#c7ccd3');frr(x-38,172,24,90,8,'#e6e9ee');frr(x-42,164,84,12,5,'#9aa1aa');frr(x+36,236,16,7,2,'#2b2b2b');frr(x-38,258,76,6,2,'#2b2b2b');txt('COFFEE',x,206,11,'#5a3a22','center',800);for(let i=0;i<3;i++)frr(x-30+i*22,266,16,16,2,'#fff')}
    else if(u.k==='apples'){cab(100);ell(x,258,36,10,'#d8d8d8');for(let i=0;i<7;i++){const ax=x-24+i*8,ay=246+(i%2)*-6;circ(ax,ay,8,i%3?'#c0392b':'#7ea83a');circ(ax-2,ay-2,2.5,'rgba(255,255,255,.4)');line(ax,ay-8,ax+1,ay-11,'#5a3a22',1.5)}}
    else if(u.k==='cookies'){cab(100);frr(x-20,196,40,66,6,'rgba(210,235,250,.7)');ctx.strokeStyle='#9ab';ctx.lineWidth=2;rr(x-20,196,40,66,6);ctx.stroke();for(let i=0;i<4;i++)ell(x,248-i*12,13,4,'#c68a3e');frr(x-18,258,36,10,2,'#444');frr(x-6,270,12,6,1,'#222')}
    txt(u.lab,x,150,11,'#2b3a4a','center',700);
  },
  draw(){
    const cam=this.cam;ctx.save();ctx.translate(-cam,0);
    // pale blue-green walls
    ctx.fillStyle='#b9d3d0';ctx.fillRect(cam,0,W,380);
    ctx.fillStyle='#a9c4c1';ctx.fillRect(cam,0,W,60);
    // framed rabbis (gold frames), dense rows
    for(let x=Math.floor(cam/46)*46;x<cam+W+46;x+=46){for(let r=0;r<2;r++){const fx=x+(r?20:0),fy=10+r*44;frr(fx,fy,34,38,2,'#c9a227');frr(fx+3,fy+3,28,32,1,(x/46+r)%3?'#8c7b66':'#5b5348');circ(fx+17,fy+14,7,'#d9c4a6');frr(fx+10,fy+20,14,12,3,'#e8e8e8')}}
    // ceiling light panels
    for(let x=300;x<this.WW;x+=650){frr(x-60,0,120,10,2,'#f4f4f0');ctx.fillStyle='rgba(255,252,225,.10)';poly([x-60,10,x+60,10,x+130,370,x-130,370],'rgba(255,252,225,.08)')}
    // exit door at far left
    frr(30,130,150,250,4,'#f4f4f0');frr(46,146,118,140,3,'#8fc3e6');line(105,146,105,286,'#f4f4f0',4);line(46,216,164,216,'#f4f4f0',4);circ(150,300,5,'#c9a227');
    frr(66,96,80,28,4,'#fff');txt('EXIT',106,110,16,'#d63a3a','center',800);
    frr(35,60,140,28,6,'#2e7d32');txt('TENT א →',105,74,15,'#fff','center',700);
    // bulletin board + sign + screen
    frr(1400,150,130,100,3,'#c9a26b');const fl=['#fff59d','#ffcdd2','#c8e6c9','#bbdefb','#ffe0b2','#e1bee7'];for(let i=0;i<6;i++){frr(1406+(i%3)*41,156+Math.floor(i/3)*46,37,40,1,fl[i]);line(1410+(i%3)*41,168+Math.floor(i/3)*46,1440+(i%3)*41,168+Math.floor(i/3)*46,'#888',1)}
    frr(1148,176,64,90,2,'#f4f1e6');frr(1154,182,52,78,1,'#ddd');frr(640,186,56,80,2,'#1b2a44');txt('LEARNING',668,214,8,'#fff','center',700);
    frr(1310,40,230,30,6,'#1e3c78');txt('18 FORSHAY COFFEE ROOM',1425,55,13,'#fff','center',700);frr(1310,74,230,24,6,'#1e3c78');txt('MIKVAH ↓ DOWNSTAIRS',1425,86,11,'#fff','center',700);
    // cup towers
    for(const cx of[1280,1000]){for(let i=0;i<6;i++){frr(cx-10,190-i*0,0,0,0,'#fff')}}
    // counter run along back wall
    frr(250,352,this.WW-310,6,2,'#7e868f');
    for(const u of this.st)this.stationArt(u);
    // trash bins by the instant station
    for(const bx of[1000,1030]){frr(bx-14,300,28,52,3,'#8e969e');frr(bx-16,296,32,10,3,'#1a1a1a')}
    // floor: speckled grey
    ctx.fillStyle='#b9b6af';ctx.fillRect(cam,358,W,242);
    for(let i=0;i<500;i++){const x=cam+((i*173)%W),y=360+((i*97)%238);ctx.fillStyle=i%3?'rgba(60,55,50,.22)':'rgba(255,255,255,.25)';ctx.fillRect(x,y,2,2)}
    line(cam,358,cam+W,358,'#6b6b66',3);
    for(const q of this.spills){const g=Math.min(1,q.t*3);ell(q.x,q.y,q.r*g,q.r*.28*g,'#5a3a22');ell(q.x-6,q.y-1,q.r*.6*g,q.r*.16*g,'#7a5233');ell(q.x+q.r*.5,q.y+3,5*g,2*g,'#fff')}
    // depth entities
    const ents=[];
    this.walkers.forEach(w=>ents.push({y:w.y,d:()=>person(w.x,w.y,1.5,{hat:w.hat,beard:w.beard,beardLong:w.beardLong,long:true,walk:true,ph:w.ph,cup:w.cup,talis:w.talis})}));
    const p=this.p;ents.push({y:p.y,d:()=>{if(p.x>cam&&p.x<cam+W)ell(p.x,p.y+2,24,7,'rgba(255,226,58,.55)');person(p.x,p.y,1.5,{hat:'fedora',beard:'#2b1d12',walk:p.moving,ph:p.ph,coat:'#1c2340',cup:this.cupT>0})}});
    ents.sort((a,b)=>a.y-b.y).forEach(e=>e.d());
    // coat rack and cubbies in the foreground along your left (bottom)
    frr(cam,548,W,52,0,'#e9e6df');frr(cam,543,W,8,0,'#c9c5bb');
    for(let x=Math.floor(cam/70)*70;x<cam+W+70;x+=70){const hc=['#16161a','#1d2030','#101014','#232326'][Math.floor(x/70)%4];poly([x,552,x+54,552,x+48,600,x+6,600],hc);line(x+27,543,x+27,552,'#888',2);circ(x+27,542,3,'#aaa')}
    for(let x=Math.floor(cam/90)*90+30;x<cam+W+90;x+=90){ell(x,538,20,5,'#0e0e10');frr(x-12,528,24,11,4,'#0e0e10')}
    line(cam,543,cam+W,543,'#555',4);
    ctx.restore();
    if(this.p.x<260)txt('Press E to go out to Tent א',W/2,330,16,'#fff','center',700,'#000');
    else{const u=this.nearSt();if(u&&(this.got[u.k]||0)<2)txt('Press E: '+u.act,W/2,330,15,'#fff','center',700,'#000')}
    frr(W-230,84,220,28,12,'rgba(26,13,51,.72)');txt('DOOR',W-218,98,10,'#FFD23F','left',800);frr(W-180,94,130,8,4,'rgba(255,255,255,.22)'); // under the HUD buttons
    frr(W-180,94,130*clamp(1-(this.p.x-80)/(this.WW-120),0,1),8,4,'#FFD23F');txt('START',W-44,98,10,'#fff','left',700);
  }
};

/* ================= LEVEL 3 — MINYAN TENT ================= */
const MESH_LINES=['Tzedakah! Tzedakah!','Hachnosas kallah, a few dollars!','For a yeshiva in Yerushalayim!','A dollar for my eleven kids!','Reb Yid, a nedavah!','Cash, Zelle, anything!','Pidyon shvuyim!','Just ten dollars, it\'s a mitzvah!'];
const SM_LINES=['♪ Oy oy oy, into the bucket! ♪','♪ Ay yai yai, a mitzvah, Reb Yid! ♪','♪ Yasher koach for a little something! ♪','♪ Bim bam bom, the bucket is hungry! ♪','♪ Simcha! Simcha! Throw it in! ♪'];
const NIGUN=[440,440,466.16,440,392,369.99,392,440,0,587.33,523.25,466.16,440,392,369.99,311.13,293.66,0,293.66,369.99,440,466.16,440,0];
const L3={
  name:'Level 3 · Minyan tent',
  init(tent){
    this.tent=tent||'א';L3.pref=this.tent;this.bldg=this.tent==='20';this.name=this.bldg?'Level 3 · 20 Forshay':'Level 3 · Tent '+this.tent;
    this.p={x:480,y:565,ph:0,moving:false};this.stage=0;this.done=false;this.cool=0;this.bcool=0;this.noteI=0;this.noteT=0;this.spawnT=1.2;this.say='';this.sayT=0;this.irq=0;
    this.tables=[];this.chairs=[];
    const rowsY=[165,275,385,480];
    for(const ty of rowsY)for(const sx of[70,590]){this.tables.push({x:sx,y:ty,w:300,h:26});for(let i=0;i<8;i++){const cx=sx+19+i*37.5;this.chairs.push({x:cx,y:ty-16,side:-1});if(ty!==480)this.chairs.push({x:cx,y:ty+42,side:1})}}
    this.obst=[...this.tables,{x:408,y:192,w:144,h:70},{x:415,y:80,w:130,h:48}];
    this.chairs.forEach(c=>{c.occ=Math.random()<.42?{beard:pick(['#1f150d','#d8d8d8','#5a3a1a','#2a1a10']),ph:rnd(0,6)}:null});
    const free=this.chairs.filter(c=>!c.occ&&c.y<450);this.target=pick(free);
    this.sm={x:480,y:420,t:0,wp:[480,343],pause:.5,mode:'roam',cd:999,singT:0,walking:false,stuck:0,line:'',kaz:0,hover:0};
    this.mesh=[];this.phase='walk';this.spawnT=3;
    toast('Walk to the glowing green seat. Follow the arrow. Tasks start when you sit.',4200);
  },
  spawnMesh(){
    const side=Math.random()<.5;const old=Math.random()<.45;
    const g=Math.random()<.5?2:1;
    for(let k=0;k<g&&this.mesh.length<10;k++){
      this.mesh.push({x:side?rnd(60,90):rnd(870,900),y:rnd(520,575),old,sp:old?60:98,state:'seek',t:0,ask:old?Math.ceil(rnd(2,5)):Math.ceil(rnd(1,3)),
        line:pick(MESH_LINES),lt:rnd(0,3),ph:rnd(0,6),hat:old?(Math.random()<.5?'shtreimel':'fedora'):'fedora',beard:old?'#e2e2e2':(Math.random()<.5?'#6a4422':null),wx:rnd(100,860),wy:rnd(300,560)});
    }
  },
  blocked(x,y,r){if(x<50+r||x>910-r||y<140||y>585)return true;for(const o of this.obst)if(cr(x,y,r,o))return true;return false},
  attached(){return this.mesh.filter(m=>m.state==='seek'&&dist(m.x,m.y,this.p.x,this.p.y)<38)},
  update(dt){
    const p=this.p;this.cool-=dt;this.bcool-=dt;this.sayT-=dt;
    if(this.phase==='walk'&&this.atSpot()){this.phase='tasks';this.sm.cd=1.5;this.spawnT=2.5;for(let i=0;i<4;i++)this.spawnMesh();for(const m of this.mesh){m.sp*=1.9;m.fast=true}SFX.whistle();toast('You\'re seated! Open siddur, talis, tefillin. Here come the schnorrers!',4500)}
    const att=this.phase==='tasks'?this.attached():[];
    if(!this.done){
      const [dx,dy]=dirInput();const l=Math.hypot(dx,dy)||1;const sp=150*Math.max(.35,1-.22*att.length);
      const nx=p.x+dx/l*sp*dt, ny=p.y+dy/l*sp*dt;
      if(!this.blocked(nx,p.y,10)&&!this.smHit(nx,p.y))p.x=nx;if(!this.blocked(p.x,ny,10)&&!this.smHit(p.x,ny))p.y=ny;
      p.moving=!!(dx||dy);if(p.moving)p.ph+=dt*11;
      if(att.length){mod('patience',-2.4*att.length*dt,true);mod('kavana',-1.3*att.length*dt,true);if(this.cool<=0){this.cool=1.4;flash('patience')}}
    }
    // Sruli & Mordy
    const sm=this.sm;sm.t+=dt;sm.cd-=dt;sm.walking=false;
    const dP=dist(sm.x,sm.y,p.x,p.y);
    const smMove=(tx,ty,sp)=>{const a=Math.atan2(ty-sm.y,tx-sm.x),d=dist(sm.x,sm.y,tx,ty);const st=Math.min(d,sp*dt);const nx=sm.x+Math.cos(a)*st,ny=sm.y+Math.sin(a)*st;let moved=false;
      const ok=(x,y)=>!this.blocked(x-34,y,11)&&!this.blocked(x+34,y,11)&&dist(x-34,y,p.x,p.y)>26&&dist(x+34,y,p.x,p.y)>26;
      if(ok(nx,sm.y)&&Math.abs(nx-sm.x)>.01){sm.x=nx;moved=true}if(ok(sm.x,ny)&&Math.abs(ny-sm.y)>.01){sm.y=ny;moved=true}
      sm.walking=moved;if(!moved&&d>4){sm.stuck+=dt}else sm.stuck=0;return d<4};
    sm.hover-=dt;sm.kaz-=dt;
    if(this.phase==='tasks'&&!this.done&&sm.kaz<=0&&sm.mode==='roam'&&Math.random()<dt*.07){sm.kaz=4.5;sm.line='HEY! HEY! HEY!';addFx(sm.x,sm.y-120,'KAZATZKA!','#ffdf3a')}
    if(sm.hover<=0&&sm.kaz<=0&&Math.random()<dt*.06)sm.hover=9;
    const spd=sm.hover>0?2.1:1;
    if(sm.kaz>0){sm.x+=Math.sin(sm.t*3)*30*dt;sm.walking=false;if(sm.kaz-dt<=0){sm.cd=Math.min(sm.cd,1)}}
    else if(sm.mode==='roam'&&sm.cd<=0&&dP<(this.phase==='tasks'?420:0)&&!this.done){sm.mode='sing';sm.singT=7;sm.line=pick(SM_LINES);addFx(sm.x,sm.y-100,'Here come Sruli & Mordy!','#ffdf3a')}
    if(sm.mode==='sing'){
      sm.singT-=dt;if(dP>52)smMove(p.x,p.y,60*spd);
      if(dP<120&&!this.done)mod('patience',-1.0*dt,true);
      if(Math.random()<dt*.35)sm.line=pick(SM_LINES);
      if(sm.singT<=0||dP>450||this.done){sm.mode='roam';sm.cd=6;sm.wp=this.smNext(true)}
    }else if(sm.kaz<=0){
      if(sm.pause>0)sm.pause-=dt;
      else if(smMove(sm.wp[0],sm.wp[1],50*spd)){sm.pause=rnd(.6,2.2);sm.wp=this.smNext(false)}
      if(sm.stuck>1.2){sm.stuck=0;sm.wp=this.smNext(true)}
    }
    const bk=this.bucket();
    if(this.phase==='tasks'&&!this.done&&dist(bk[0],bk[1],p.x,p.y-20)<22&&this.bcool<=0){this.bcool=1.2;SFX.bump();mod('patience',-5);mod('kavana',-3);addFx(p.x,p.y-80,'BUCKET TO THE HEAD!','#ffdf3a')}
    // nigun
    this.noteT-=dt;if(this.noteT<=0){const f=NIGUN[this.noteI++%NIGUN.length];this.noteT=.24;const d=dist(sm.x,sm.y,p.x,p.y);const v=clamp(.05-d/12000,.008,.05);if(f)tone(f,.22,'triangle',v)}
    // meshulachim
    if(this.phase==='tasks'){this.spawnT-=dt;if(this.spawnT<=0){this.spawnT=rnd(2,3.5);if(this.mesh.length<10){this.spawnMesh();for(const m of this.mesh)if(!m.fast){m.sp*=1.6;m.fast=true}}}}
    for(const m of this.mesh){
      m.ph+=dt*9;m.lt-=dt;if(m.lt<=0){m.lt=rnd(2.5,4.5);m.line=pick(MESH_LINES)}
      let tx,ty,sp=m.sp;const d=dist(m.x,m.y,p.x,p.y);
      if(m.state==='leave'){tx=m.x<480?40:920;ty=560;sp=110;if(dist(m.x,m.y,tx,ty)<20)m.gone=true}
      else if(m.state==='shoo'){m.t-=dt;tx=m.x+(m.x-p.x);ty=m.y+(m.y-p.y);sp=120;if(m.t<=0)m.state='seek'}
      else if(this.done){tx=m.wx;ty=m.wy;sp=40}
      else if(d<520){tx=p.x+Math.cos(m.ph*.1)*10;ty=p.y;if(d<34)sp=0}
      else{tx=m.wx;ty=m.wy;if(dist(m.x,m.y,tx,ty)<20){m.wx=rnd(100,860);m.wy=rnd(300,560)}}
      const a=Math.atan2(ty-m.y,tx-m.x);let vx=Math.cos(a)*sp,vy=Math.sin(a)*sp;
      for(const o of this.mesh){if(o===m)continue;const od=dist(m.x,m.y,o.x,o.y);if(od<24&&od>0){vx+=(m.x-o.x)/od*60;vy+=(m.y-o.y)/od*60}}
      const nx=m.x+vx*dt,ny=m.y+vy*dt;
      if(m.state==='leave'){m.x=nx;m.y=ny}else{if(!this.blocked(nx,m.y,9))m.x=nx;else m.wy=rnd(300,560);if(!this.blocked(m.x,ny,9))m.y=ny;else m.wx=rnd(100,860)}
      m.moving=sp>0;
    }
    this.mesh=this.mesh.filter(m=>!m.gone);
  },
  smNext(reset){const rows=[343,448,545],sides=[150,300,660,810];const sm=this.sm;
    if(reset){let best=null,bd=1e9;for(const y of rows)for(const x of[480,...sides]){const d=dist(x,y,sm.x,sm.y);if(d<bd&&d>6){bd=d;best=[x,y]}}return best||[480,545]}
    const [cx,cy]=sm.wp;if(cx===480){if(Math.random()<.45){const o=rows.filter(r=>r!==cy);return[480,pick(o)]}return[pick(sides),cy]}
    return Math.random()<.5?[480,cy]:[pick(sides.filter(x=>x!==cx)),cy]},
  smHit(x,y){const sm=this.sm;return dist(x,y,sm.x-34,sm.y)<26||dist(x,y,sm.x+34,sm.y)<26},
  bucket(){const sm=this.sm;const amp=sm.mode==='sing'?1.25:(sm.walking?.7:.35);const ang=Math.sin(sm.t*(sm.mode==='sing'?4:3))*amp;const hx=sm.x+13,hy=sm.y-38;return[hx+Math.sin(ang)*28,hy+Math.cos(ang)*28,hx,hy]},
  nearestMesh(r){let best=null,bd=r;for(const m of this.mesh){if(m.state!=='seek')continue;const d=dist(m.x,m.y,this.p.x,this.p.y);if(d<bd){bd=d;best=m}}return best},
  atSpot(){return dist(this.p.x,this.p.y,this.target.x,this.target.y+6)<26},
  actions(){
    if(this.done)return{};
    const a={};const m=this.nearestMesh(85);
    if(m){a.one={label:'Give $'+m.ask+(m.old?' (older)':' (young)'),fn:()=>{
      if(S.cash<m.ask){SFX.bad();mod('patience',-3);addFx(m.x,m.y-80,'"You take Zelle?"','#fff');toast('Out of cash!');return}
      mod('cash',-m.ask);mod('kavana',2);SFX.coin();m.state='leave';addFx(m.x,m.y-80,'Tizkeh l\'mitzvos!','#7dff8a')}};
      a.two={label:'Shoo',fn:()=>{let n=0;for(const o of this.mesh)if(o.state==='seek'&&dist(o.x,o.y,this.p.x,this.p.y)<120){o.state='shoo';o.t=2.6;n++}mod('patience',-2);addFx(this.p.x,this.p.y-90,'"Not now, I\'m davening!"','#fff');if(n)SFX.whistle()}};
    }else if(dist(this.p.x,this.p.y,this.sm.x,this.sm.y)<130){const sm=this.sm;
      a.one={label:'Drop $2 in the bucket',fn:()=>{if(S.cash<2){toast('Out of cash!');return}mod('cash',-2);mod('kavana',3);SFX.coin();this.smCash=true;addFx(sm.x,sm.y-100,'Sruli & Mordy: "Yasher koach!"','#7dff8a');sm.mode='roam';sm.cd=18;sm.wp=this.smNext(true)}};
      if(sm.mode==='sing')a.two={label:'Wave them off',fn:()=>{mod('patience',-1);addFx(sm.x,sm.y-100,'"Next time, Reb Yid!"','#fff');sm.mode='roam';sm.cd=8;sm.wp=this.smNext(true)}}}
    if(this.atSpot()){
      const lab=['Open siddur','Put on talis','Put on tefillin'][this.stage]||'Daven';
      a.e={label:lab,fn:()=>{
        if(this.nearestMesh(60)){SFX.bad();mod('patience',-3);addFx(this.p.x,this.p.y-90,'A schnorrer is hanging on your arm!','#ffdf3a');return}
        if(dist(this.p.x,this.p.y,this.sm.x,this.sm.y)<90){SFX.bad();mod('patience',-3);addFx(this.p.x,this.p.y-90,'Sruli & Mordy are in your face!','#ffdf3a');return}
        this.stage++;SFX.good();
        if(this.stage===1){mod('kavana',5);addFx(this.p.x,this.p.y-90,'Siddur open! +5','#53c7ff')}
        else if(this.stage===2){mod('kavana',6);addFx(this.p.x,this.p.y-90,'Talis on! +6','#53c7ff')}
        else{mod('kavana',15);this.done=true;setTimeout(()=>{if(LV===L3)win()},900)}
      }};
    }
    return a;
  },
  draw(){
    const p=this.p,Z=1.3;
    const ox=clamp(W/2-p.x*Z,W-W*Z,0),oy=clamp(H*.5-p.y*Z,H-H*Z,0);
    this.view={s:Z,ox,oy};
    ctx.save();ctx.translate(ox,oy);ctx.scale(Z,Z);
    this.drawWorld();
    ctx.restore();
    this.drawHud();
  },
  drawHud(){
    if(this.bldg)txt('20 FORSHAY',W-80,22,14,'#fff','center',800,'rgba(0,0,0,.6)');else txt('TENT '+this.tent,W-70,22,14,'#fff','center',800,'rgba(0,0,0,.6)');
    const nm=nextMinyan(this.tent);if(nm!==null){frr(10,8,190,26,8,'rgba(16,20,36,.85)');txt('Minyan at :'+String(MINYAN[this.tent]).padStart(2,'0')+' · in '+nm+' min',20,21,12,'#d9ff2a','left',700)}
    const att=this.attached().length;
    if(att)txt(att+' meshulach'+(att>1?'im':'')+' holding you up · [1] give cash · [2] shoo',W/2,60,14,'#fff','center',700,'#7a1a1a');
    else if(this.phase==='tasks'&&!this.done)txt('Press E: '+['open your siddur','put on your talis','put on your tefillin'][this.stage],W/2,60,15,'#fff','center',700,'#0b5a20');
    if(this.phase==='walk'){const t=this.target,v0=this.view,tx=t.x*v0.s+v0.ox,ty=t.y*v0.s+v0.oy,a=Math.atan2(ty-this.p.y*v0.s-v0.oy,tx-this.p.x*v0.s-v0.ox),d=Math.round(dist(t.x,t.y,this.p.x,this.p.y)/10);
      txt('Walk to your seat · '+d+' m',W/2,60,16,'#fff','center',800,'#0b5a20');
      if(tx<30||tx>W-30||ty<30||ty>H-30){const ex=clamp(tx,40,W-40),ey=clamp(ty,70,H-40);ctx.save();ctx.translate(ex,ey);ctx.rotate(a);poly([-14,-12,16,0,-14,12],'#27e05a','#063a14',3);ctx.restore()}}
    // Sruli & Mordy locator arrow when off-screen
    const sm=this.sm,v=this.view,sx=sm.x*v.s+v.ox,sy=sm.y*v.s+v.oy;
    if(sx<30||sx>W-30||sy<30||sy>H-30){const a=Math.atan2(sy-H/2,sx-W/2),ex=clamp(W/2+Math.cos(a)*420,40,W-40),ey=clamp(H/2+Math.sin(a)*260,40,H-40);ctx.save();ctx.translate(ex,ey);ctx.rotate(a);poly([-10,-9,12,0,-10,9],'#ffdf3a','#000',2);ctx.restore();txt('Sruli & Mordy',ex,ey+(ey>H/2?-20:20),11,'#fff','center',700,'#000')}
  },
  drawWorld(){
    // dark carpet floor
    ctx.fillStyle='#3c4047';ctx.fillRect(0,0,W,H);
    for(let i=0;i<260;i++){const x=(i*157)%W,y=128+(i*89)%472;ctx.fillStyle=i%2?'rgba(255,255,255,.035)':'rgba(0,0,0,.08)';ctx.fillRect(x,y,3,2)}
    // tent walls + canopy
    if(this.bldg){ctx.fillStyle='#4a3826';for(let x=0;x<W;x+=48){ctx.fillStyle=(x/48)%2?'#8a6a4a':'#7e5f40';ctx.fillRect(x,120,48,480)}}
    frr(0,0,W,128,0,'#cfcac1');
    for(let i=-40;i<W;i+=160){ctx.fillStyle='#ebe8e2';ctx.beginPath();ctx.moveTo(i,0);ctx.quadraticCurveTo(i+80,95,i+160,0);ctx.closePath();ctx.fill();
      for(let k=1;k<4;k++){ctx.strokeStyle='rgba(150,140,125,.35)';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(i+k*10,0);ctx.quadraticCurveTo(i+80,95-k*18,i+160-k*10,0);ctx.stroke()}}
    frr(0,92,W,30,0,'#f6f5f1');for(let x=6;x<W;x+=14)line(x,92,x,122,'rgba(160,155,145,.35)',1.5);
    for(let x=10;x<W;x+=26){circ(x,96,5,'rgba(255,240,180,.25)');circ(x,96,2.2,'#fff6c8')}
    frr(0,118,W,10,0,'#e6e3dc');
    frr(0,120,44,480,0,'#efede8');frr(W-44,120,44,480,0,'#efede8');
    for(let y=130;y<600;y+=14){line(4,y,40,y+4,'rgba(160,155,145,.25)',1);line(W-40,y+4,W-4,y,'rgba(160,155,145,.25)',1)}
    for(let y=140;y<600;y+=30){circ(40,y,2,'#fff6c8');circ(W-40,y,2,'#fff6c8')}
    if(this.bldg){frr(0,0,W,128,0,'#efe6d2');for(let x=0;x<W;x+=60)line(x,0,x,128,'#d9ccb0',2);frr(0,118,W,10,0,'#8a5a32');for(const wx of[90,800]){frr(wx,30,90,70,4,'#5b4a3a');frr(wx+6,36,78,58,2,'#bfe3ff')}frr(0,120,44,480,0,'#e6dcc6');frr(W-44,120,44,480,0,'#e6dcc6')}
    // aron
    frr(408,66,144,66,6,'#7a4a24');frr(420,72,120,56,4,'#9b1b30');frr(420,72,120,10,3,'#c9a227');
    ctx.fillStyle='#e8c547';ctx.beginPath();ctx.moveTo(470,92);ctx.lineTo(475,84);ctx.lineTo(480,92);ctx.lineTo(485,84);ctx.lineTo(490,92);ctx.lineTo(490,98);ctx.lineTo(470,98);ctx.closePath();ctx.fill();
    txt('כתר תורה',480,112,11,'#f6dc7a','center',800,null,'Rubik, sans-serif');
    // bimah
    frr(404,188,152,78,6,'rgba(0,0,0,.25)');frr(408,192,144,70,6,'#7a2e1e');frr(410,192,140,52,4,'#d9c79a');
    for(let x=411;x<550;x+=4)line(x,244,x,251,'#c9a227',1.5);
    frr(452,206,56,30,3,'#1e3c78');txt('✡',480,221,14,'#e8c547');
    // tables + chairs
    const ents=[];
    for(const c of this.chairs){ents.push({y:c.y,d:()=>{
      frr(c.x-9,c.y-8,18,16,4,'#24262a');ctx.strokeStyle='#4a4d54';ctx.lineWidth=1.5;rr(c.x-9,c.y-8,18,16,4);ctx.stroke();
      if(c.side<0)frr(c.x-9,c.y-13,18,6,3,'#16171a');else frr(c.x-9,c.y+7,18,6,3,'#16171a');
      if(c.occ){const sway=Math.sin(T*2.4+c.occ.ph)*2;person(c.x+sway,c.y+6,.8,{talis:true,beard:c.occ.beard,hat:'kippa',tefillin:true,tzitzit:false})}
    }})}
    for(const t of this.tables){ents.push({y:t.y+13,d:()=>{frr(t.x+3,t.y+5,t.w,t.h,4,'rgba(0,0,0,.3)');frr(t.x,t.y,t.w,t.h,4,'#a8743f');ctx.strokeStyle='#6e4520';ctx.lineWidth=1.5;rr(t.x,t.y,t.w,t.h,4);ctx.stroke();
      for(let i=0;i<8;i++){const bx=t.x+12+i*37.5;frr(bx,t.y+5,14,10,1,i%3?'#24447a':'#7a2030');frr(bx+1,t.y+6,12,1.5,0,'#e8c547')}
      frr(t.x+t.w-24,t.y+13,8,9,2,'#fff')}})}
    // target dot
    const tg=this.target;
    // S&M
    const sm=this.sm, bk=this.bucket();
    ents.push({y:sm.y,d:()=>{
      const singing=sm.mode==='sing',kz=sm.kaz>0,hv=sm.hover>0&&!kz,ph=sm.t*(kz?9:singing?8:6);
      person(sm.x-34,sm.y,1.6,{hat:'velvet',beard:'#1c1916',beardLong:true,payos:'#1c1916',long:true,db:true,armsUp:!kz&&(singing||sm.pause>0),cross:kz,kaz:kz,walk:sm.walking&&!singing&&!kz,dance:singing||sm.pause>0,ph,coat:'#3a3d43',tzitzit:false});
      if(hv){const bx=sm.x+34,by=sm.y+2;ell(bx,by+6,34,8,'rgba(90,200,255,'+(.25+.1*Math.sin(T*10))+')');frr(bx-24,by-6,48,9,4,'#1b1d22');circ(bx-16,by-1,8,'#0e0e10');circ(bx+16,by-1,8,'#0e0e10');circ(bx-16,by-1,4,'#4df');circ(bx+16,by-1,4,'#4df')}
      person(sm.x+34,sm.y-(hv?9:0),1.6,{hat:'velvet',beard:'#8e5428',beardLong:true,payos:'#8e5428',glasses:true,long:true,db:true,pump:!kz,cross:kz,kaz:kz,walk:!hv&&sm.walking&&!singing&&!kz,dance:singing&&!hv,ph:ph+1.6,coat:'#3a3d43',tzitzit:false,armOut:hv});
      line(bk[2],bk[3],bk[0],bk[1]-13,'#9aa0a8',1.5);
      ctx.save();ctx.translate(bk[0],bk[1]);ctx.rotate(-Math.atan2(bk[0]-bk[2],bk[1]-bk[3])*.6);ctx.scale(1.4,1.4);
      ctx.strokeStyle='#9aa0a8';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,-2,11,Math.PI,0);ctx.stroke();
      poly([-12,-2,12,-2,10,24,-10,24],'#fbfbfb','#9aa0a8',1.5);ell(0,-2,12,3.5,'#e6e8eb');line(-11.5,3,11.5,3,'#d6d9de',1.5);line(-11,8,11,8,'#d6d9de',1);
      if(this.smCash)for(let i=0;i<3;i++)frr(-6+i*4,-6,6,3,1,'#62b36a');
      ctx.restore();
      txt('Sruli',sm.x-34,sm.y+18,13,'#fff','center',700,'#000');txt('Mordy',sm.x+34,sm.y+18,13,'#fff','center',700,'#000');
      if((singing||kz)&&sm.line)bubble(sm.x,sm.y-122,sm.line,260);
      for(let i=0;i<(singing?3:1);i++){const ny=sm.y-90-((T*30+i*25)%70);ctx.globalAlpha=1-((T*30+i*25)%70)/70;txt(i%2?'♪':'♫',sm.x-30+i*30+Math.sin(T*3+i)*8,ny,18,'#fff','center',700,'#1e3c78');ctx.globalAlpha=1}
    }});
    // meshulachim
    for(const m of this.mesh)ents.push({y:m.y,d:()=>{person(m.x,m.y,m.old?1.05:.92,{hat:m.hat,beard:m.beard,beardLong:m.old,payos:m.old?'#e2e2e2':'#3a2a1a',long:true,walk:m.moving,ph:m.ph,armOut:m.state==='seek'&&dist(m.x,m.y,this.p.x,this.p.y)<80});
      if(m.state==='seek'&&dist(m.x,m.y,this.p.x,this.p.y)<130)bubble(m.x,m.y-(m.old?82:74),m.line,190)}});
    // player
    const p=this.p;ents.push({y:p.y,d:()=>{ell(p.x,p.y+1,16,5,'rgba(255,226,58,.6)');person(p.x,p.y,1.1,{hat:this.stage>=2?'kippa':'fedora',beard:'#2b1d12',walk:p.moving,ph:p.ph,coat:'#1c2340',talis:this.stage>=2,tefillin:this.stage>=3,tefillinArm:this.stage>=3})}});
    ents.sort((a,b)=>a.y-b.y).forEach(e=>e.d());
    if(this.phase==='walk'){ctx.setLineDash([10,8]);ctx.strokeStyle='rgba(60,255,110,.75)';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(p.x,p.y-8);ctx.lineTo(tg.x,tg.y);ctx.stroke();ctx.setLineDash([])}
    if(this.phase==='walk'){const pl=.5+.5*Math.sin(T*6);ctx.fillStyle='rgba(60,255,110,'+(.3*pl)+')';ctx.beginPath();ctx.arc(tg.x,tg.y,26+pl*14,0,Math.PI*2);ctx.fill();circ(tg.x,tg.y,12,'#27e05a');ctx.strokeStyle='#0b5a20';ctx.lineWidth=2;ctx.beginPath();ctx.arc(tg.x,tg.y,12,0,Math.PI*2);ctx.stroke();txt('YOUR SEAT',tg.x,tg.y-34,15,'#27e05a','center',800,'#063a14')}

  }
};

/* ================= FLOW ================= */
const LEVELS=[L0,L1,L2,L3];
function go(z,arg){
  closeDialog();keys.clear();fx.length=0;S.zone=z;LV=LEVELS[z];LV.init(arg);
  document.body.classList.toggle('nomove',LV===L0); // the campus map is tapped, not walked
  const n=LV.name||'';document.getElementById('zoneTag').textContent=n;document.getElementById('zoneTagTop').textContent=n;lastSig='';
  if(document.getElementById('overlay').hidden===false&&z!==null)hideOverlay();
}
function goMap(){go(0)}
function win(){
  SFX.good();
  overlay('<div class="card"><h1>You made it for Borchu!</h1><p>Talis on, tefillin on, seat secured in '+(L3.bldg?'20 Forshay':'Tent '+L3.tent)+'. Sruli and Mordy salute you with the bucket.</p>'+
    '<div class="keys"><span style="color:var(--kavana);font-weight:700">Kavana</span><span>'+Math.round(S.kavana)+' / 100</span><span style="color:var(--cash);font-weight:700">Cash left</span><span>$'+Math.round(S.cash)+'</span><span style="color:var(--patience);font-weight:700">Patience</span><span>'+Math.round(S.patience)+' / 100</span></div>'+
    '<div class="row"><button class="btn vest" type="button" id="againBtn">Play again<kbd>E</kbd></button><button class="btn" type="button" id="mapBtn3">Campus map</button></div></div>');
  document.getElementById('againBtn').addEventListener('click',restart);
  document.getElementById('mapBtn3').addEventListener('click',()=>{hideOverlay();go(0)});
}
function outOfPatience(){
  SFX.bad();const z=S.zone,arg=LV===L3?L3.tent:undefined;
  overlay('<div class="card"><h1>Out of patience</h1><p>Take a breath, say a kapitel Tehillim, and try that again.</p><div class="row"><button class="btn vest" type="button" id="retryBtn">Try again<kbd>E</kbd></button><button class="btn" type="button" id="mapBtn2">Campus map</button></div></div>');
  document.getElementById('retryBtn').onclick=()=>{S.patience=70;updateHUD();hideOverlay();go(z,arg)};
  document.getElementById('mapBtn2').onclick=()=>{S.patience=70;updateHUD();hideOverlay();go(0)};
}
function restart(){S.kavana=60;S.cash=72;S.patience=100;S.bumper=100;updateHUD();hideOverlay();go(1)}
let introOn=false;
function startGame(z){if(!introOn)return;introOn=false;try{ac()}catch(_){}hideOverlay();go(z)}
['pointerdown','click','touchstart','mousedown'].forEach(ev=>document.addEventListener(ev,e=>{try{window.focus()}catch(_){}if(introOn&&!(e.target.closest&&e.target.closest('#introLot'))&&(e.target.closest&&e.target.closest('#overlay')))startGame(0)},true));
document.addEventListener('keydown',e=>{if(introOn&&!['Tab','Shift','Control','Alt','Meta','Escape'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();startGame(e.code==='Digit1'?1:0)}},true);
window.addEventListener('error',e=>{try{const t=document.getElementById('toast');t.textContent='Error: '+e.message;t.style.opacity=1}catch(_){}});
function intro(){
  overlay('<div class="card"><h1>Forshay Minyan Rush</h1><p style="color:var(--vest);font-weight:700">Tap anywhere or press any key to start</p><p>It\'s a busy morning at the 24/7 minyan on Forshay. Talk your way into the VIP lot, squeeze into your spot, survive the coffee room, and get your talis and tefillin on before the meshulachim find you.</p>'+
    '<div class="keys"><kbd>WASD / Arrows</kbd><span>Drive or walk</span><kbd>E</kbd><span>Action (enter, grab coffee, talis &amp; tefillin)</span><kbd>1</kbd><span>First choice: fake permit, give cash</span><kbd>2</kbd><span>Second choice: excuse, shoo</span><kbd>M</kbd><span>Campus map</span></div>'+
    '<div class="row"><button class="btn vest" type="button" id="introMap">Open campus map<kbd>E</kbd></button><button class="btn" type="button" id="introLot">Start at VIP Lot</button></div></div>');
  introOn=true;
  document.getElementById('introMap').addEventListener('click',e=>{e.stopPropagation();startGame(0)});
  document.getElementById('introLot').addEventListener('click',e=>{e.stopPropagation();startGame(1)});
}

/* ================= LOOP ================= */
// Palmjacked's light: warm sun from the top left, a purple dusk in the far
// corner and a soft vignette (two fills, made once; skipped on the Low tier).
let GRADE=null;
function grade(){
  if(LOWQ)return;
  if(!GRADE){const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,'rgba(255,196,120,0.12)');g.addColorStop(.5,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(80,30,150,0.16)');
    const v=ctx.createRadialGradient(W/2,H/2,H*.42,W/2,H/2,H*1.0);v.addColorStop(0,'rgba(26,13,51,0)');v.addColorStop(1,'rgba(26,13,51,0.40)');GRADE=[g,v]}
  ctx.fillStyle=GRADE[0];ctx.fillRect(0,0,W,H);ctx.fillStyle=GRADE[1];ctx.fillRect(0,0,W,H);
}
let last=performance.now();
function drawFx(dt){const cam=LV===L3&&L3.view;if(cam){ctx.save();ctx.translate(cam.ox,cam.oy);ctx.scale(cam.s,cam.s)}for(const f of fx){f.t-=dt;f.y-=28*dt;ctx.globalAlpha=clamp(f.t,0,1);txt(f.txt,f.x,f.y,16,f.col,'center',700,'#111');ctx.globalAlpha=1}if(cam)ctx.restore();for(let i=fx.length-1;i>=0;i--)if(fx[i].t<=0)fx.splice(i,1)}
function frame(now){
  const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;T+=dt;
  try{
    ctx.setTransform(cv.width/W,0,0,cv.height/H,0,0);
    if(!paused&&LV)LV.update(dt);
    if(LV)LV.draw();
    ctx.setTransform(cv.width/W,0,0,cv.height/H,0,0);grade();
    drawFx(paused?0:dt);
    refreshActions();
    errCount=0;
  }catch(e){
    console.error(e);errCount++;
    try{ctx.setTransform(cv.width/W,0,0,cv.height/H,0,0);ctx.fillStyle='#2a3654';ctx.fillRect(0,0,W,H);txt('Hang on, re-setting the scene…',W/2,H/2,26,'#fff')}catch(_){}
    if(errCount>20){errCount=0;try{go(0)}catch(_){}}
  }
  requestAnimationFrame(frame);
}
function boot(){
  try{resize();updateHUD();hideOverlay();go(0);toast('Tap the VIP Lot to start. Drag on the left to move.',5000)}catch(e){console.error(e)}
  requestAnimationFrame(frame);
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{lastSig=''});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();

/* ================= PALMJACKED ================= */
// Leaving: the game listens for this message from its own origin and closes the frame.
function leave(){try{if(AC)AC.close()}catch(_){}try{if(window.parent&&window.parent!==window)window.parent.postMessage({type:'palmjacked-minigame-exit'},location.origin)}catch(_){}}
document.getElementById('leaveBtn').addEventListener('click',e=>{e.stopPropagation();leave()});
window.addEventListener('keydown',e=>{if(e.code==='Escape'){e.preventDefault();leave()}});
