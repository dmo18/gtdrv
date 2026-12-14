import {paintCode} from '../../src/core/custom.js';
import * as original from 'lab-base';
import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createVehicleMesh,updateVehicleMesh} from '../../src/render/vehiclemesh.js';
import {setVehicleEnvMap,setPaintQuality,setCarGloss} from '../../src/render/vehiclemats.js';
import {createVehicle} from '../../src/entities/vehicle.js';
import {decodeModel,withShadow} from '../../src/render/authored.js';

import * as next from 'lab-model';
import config from 'lab-config';

const {referenceWidth:W,referenceHeight:H}=config;
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setSize(W,H,false);
renderer.toneMapping=T.ACESFilmicToneMapping;
const scene=new T.Scene(),cam=new T.PerspectiveCamera(360/Math.PI*Math.atan(H/(2*config.views[1][3])),W/H,.1,80);
const room=new RoomEnvironment(),gen=new T.PMREMGenerator(renderer);
setPaintQuality(true);
setCarGloss(2);
setVehicleEnvMap(gen.fromScene(room,.022).texture,.42);
scene.background=new T.Color(0xa3b6c5);
const floor=new T.Mesh(new T.PlaneGeometry(130,130),new T.MeshStandardMaterial({color:0xaebbc7}));
floor.rotation.x=-Math.PI/2;floor.position.y=-.003;
scene.add(floor,new T.HemisphereLight(0xffffff,0x9ab5bb,.95));
for(const [x,y,z,c,i] of [[4,5,-3,0xfff9ec,1.87],[-3,2,4,0xcdeaff,2.4]]){
  const l=new T.DirectionalLight(c,i);l.position.set(x,y,z);scene.add(l);
}
const canvas=renderer.domElement;
document.querySelector('main').append(canvas);
const controls=new OrbitControls(cam,canvas);
controls.target.set(0,.59,0);controls.enablePan=false;controls.maxPolarAngle=Math.PI/2-.01;
controls.minDistance=4;controls.maxDistance=18;
const cars=(config.family?[next,original]:[next]).map(({HEAD,DATA},index)=>{
  const v=createVehicle(config.chassis,0,0);
  const model=decodeModel(HEAD,DATA);
  const prior=index && config.priorPaint;
  const color=parseInt(prior || config.paint,16);
  const mesh=createVehicleMesh(v.spec,paintCode(color,prior?config.priorFinish:config.factoryFinish));
  updateVehicleMesh(mesh,v);
  const u=mesh.userData;
  u.body.geometry=model.body;
  u.glassLevels[0].geometry=withShadow(model.glass,u.glassLevels[0].geometry);
  u.lampLevels[0].geometry=model.lamps;
  u.wheelLevels[0].geometry=model.wheel;
  scene.add(mesh);
  return mesh;
});
function draw(){renderer.render(scene,cam);}
function show(i){
  cars.forEach((mesh,k)=>{mesh.visible=k===(i===4?1:0);});
  const [angle,el,dist,focal,cx,cy]=config.views[i===4?1:i];
  cam.position.set(Math.cos(angle)*Math.cos(el),Math.sin(el),-Math.sin(angle)*Math.cos(el)).multiplyScalar(dist).add(controls.target);
  cam.fov=360/Math.PI*Math.atan(H/(2*focal));
  cam.setViewOffset(W,H,W/2-cx,H/2-cy,W,H);
  controls.update();draw();
}
controls.addEventListener('change',draw);
const views=config.views.map((_,i)=>[i]);
for(const [i,b] of [...document.querySelectorAll('button')].entries()){
  b.onclick=()=>show(...views[i]);
}
window.captureLab=()=>(config.family?[...views,[4]]:views).map(v=>{
  show(...v);
  return {image:canvas.toDataURL('image/jpeg',.94),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
});
show(1);
