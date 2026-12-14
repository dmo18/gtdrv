import assert from 'node:assert/strict';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { towerOutline } from '../../src/render/buildings.js';
import { createRng } from '../../src/core/rng.js';
import { ENGINES, renderEngineLoop, normalizeSet } from '../../src/audio/engines.js';

function geometry(build) {
  const parts = [];
  function add(shape, color, x, y, z) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.translate(x, y, z);
    const rgb = new T.Color(color);
    const tint = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < tint.count; i++) tint.setXYZ(i, rgb.r, rgb.g, rgb.b);
    g.setAttribute('color', tint);
    g.deleteAttribute('uv');
    parts.push(g);
  }
  function box(color, x, y, z, w, h, d) {
    add(new T.BoxGeometry(w,h,d), color,x,y,z);
  }
  build(add, box);
  return mergeGeometries(parts);
}

export function building({width:w, depth:d, radius:r, floors, floorHeight:h, bays=1,wall=0xffdfb4,band=0xff875c,glazing=0x1e6570}) {
  assert.ok(w>2*r && d>2*r && r>=0 && h>1 && Number.isInteger(floors) && floors>0 && floors<=100);
  assert.ok(Number.isInteger(bays) && bays>=1 && bays<=24);
  return geometry((add, box) => {
    function slab(y, height, extra, color) {
      const pts = new Float32Array(64);
      const n = towerOutline(-w/2-extra,-d/2-extra,w/2+extra,d/2+extra,r,3,pts);
      const shape = new T.Shape(Array.from({length:n},(_,i)=>new T.Vector2(pts[i*2],pts[i*2+1])));
      const g = new T.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false});
      add(g.rotateX(-Math.PI/2),color,0,y,0);
    }
    slab(0,floors*h,0,wall);
    for(let i=0;i<floors;i++) {
      slab((i+1)*h-.18,.18,.26,band);
      for (const side of [-1,1]) {
        const bay=(w-2*r)/bays;
        for(let j=0;j<bays;j++) {
          box(glazing,(j+.5-bays/2)*bay,(i+.51)*h,side*d/2,bay*(bays===1?1:.86),h*.5,.05);
        }
        box(glazing,side*w/2,(i+.51)*h,0,.05,h*.5,d-2*r);
      }
    }
    box(0xfbf4d8,0,floors*h+.55,0,w*.48,1.1,d*.45);
  });
}

export function vegetation({height:h,fronds:n,lean=0,spread=.26}) {
  assert.ok(h>1 && Number.isInteger(n) && n>=4 && n<=32);
  return geometry(add => {
    assert.ok(Math.abs(lean)<.5 && spread>.1 && spread<.6);
    const trunk=new T.CylinderGeometry(.10,.21,Math.hypot(h,h*lean),8);
    add(trunk.rotateZ(-Math.atan(lean)),0x936348,h*lean/2,h/2,0);
    for(let i=0;i<n;i++) {
      const a=i*2.4, span=h*(spread+.05*(i%3));
      const leaf=new T.PlaneGeometry(1,1,2,5);
      const p=leaf.attributes.position;
      for(let j=0;j<p.count;j++) {
        const t=p.getY(j)+.5;
        p.setXYZ(j,p.getX(j)*span*(.02+.27*Math.sin(t*Math.PI)),
          span*(.42*Math.sin(t*Math.PI)-.14*(i%3)*t-Math.abs(p.getX(j))*.075),-span*t);
      }
      leaf.computeVertexNormals();
      add(leaf.rotateY(a),i%2?0x388651:0x699b45,h*lean,h,0);
    }
  });
}

export function bench({width:w}) {
  assert.ok(w>.8 && w<5);
  return geometry((add,box) => {
    for(const s of [-1,1]) {
      box(0x234652,s*w*.36,.21,0,.08,.42,.44);
      box(0x234652,s*w*.36,.63,-.2,.06,.52,.06);
    }
    for(let i=0;i<3;i++) box(0xf29655,0,.44,i*.15-.15,w,.05,.135);
    for(let i=0;i<2;i++) box(0x159d9c,0,.68+i*.155,-.165,w,.13,.05);
  });
}

export function engine({voice,speed,load,seed,seconds,peak}) {
  assert.ok(Object.hasOwn(ENGINES,voice) && speed>=0 && speed<=1 && [0,1].includes(load));
  assert.ok(seconds>=.25 && seconds<=10 && peak>0 && peak<1 && Number.isInteger(seed));
  const sr=22050;
  const pcm=renderEngineLoop(voice,speed,load,createRng(seed),sr,seconds);
  normalizeSet([pcm],peak);
  const wav=Buffer.alloc(44+2*pcm.length);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(sr,24); wav.writeUInt32LE(sr*2,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34);
  wav.write('data',36); wav.writeUInt32LE(wav.length-44,40);
  let max=0,energy=0;
  for(let i=0;i<pcm.length;i++){
    const v=pcm[i];
    assert.ok(Number.isFinite(v) && Math.abs(v)<1,'Invalid or clipped PCM');
    max=Math.max(max,Math.abs(v)); energy+=v*v;
    wav.writeInt16LE(Math.round(v*32767),44+i*2);
  }
  assert.ok(energy>0,'Silent buffer');
  return {data:wav,ext:'wav',metrics:{peak:max,rms:Math.sqrt(energy/pcm.length),seam:Math.abs(pcm.at(-1)-pcm[0]),seconds:pcm.length/sr}};
}
