// Studio page for the panel kit (scripts/panel-kit/studio.mjs): one model
// under soft boxes, several cameras in one picture. Lab only.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

window.__studio = (model, layout, views, W, H, cols, paint) => {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  const rows = Math.ceil(views.length / cols);
  r.setSize(W * cols, H * rows);
  document.body.appendChild(r.domElement);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb9c4cc);
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.02).texture;
  scene.environmentIntensity = 0.7;
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
  sun.position.set(5, 9, 6); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005;
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x6d7174, roughness: 0.9 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const P = new THREE.Color(paint);
  const MAT = { 0: [0.35, 0.1, 1], 1: [0.3, 0, 1], 2: [0.55, 0, 0.1], 3: [0.14, 1, 0], 4: [0.05, 0, 0], 5: [0.88, 0, 0], 6: [0.3, 0.85, 0], 7: [0.5, 0, 0], 8: [0.4, 0, 0] };
  const geo = (p, k) => {
    const pos = [], nor = [], col = [];
    for (let i = 0; i < p.cls.length; i++) if (p.cls[i] === k) for (let j = 0; j < 3; j++) { pos.push(p.position[i * 3 + j]); nor.push(p.normal[i * 3 + j]); col.push(p.color[i * 3 + j] * (k === 0 ? [P.r, P.g, P.b][j] : 1)); }
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    for (const [n, a] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
    return g;
  };
  for (const part of ['body', 'glass', 'lamps', 'wheel']) for (const k in MAT) {
    const g = geo(model[part], Number(k));
    if (!g) continue;
    const [rough, metal, coat] = MAT[k];
    const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: rough, metalness: metal, clearcoat: coat, clearcoatRoughness: 0.03 });
    if (part === 'glass') { m.transparent = true; m.opacity = 0.7; }
    if (part === 'lamps') { m.emissive = new THREE.Color(1, 1, 1); m.emissiveIntensity = 0.55; m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;'); }; }
    if (part === 'wheel') {
      for (const x of [layout.ax, -layout.ax]) for (const s of [1, -1]) {
        const o = new THREE.Mesh(g, m); o.position.set(x, layout.wr, s * layout.az); if (s < 0) o.rotation.y = Math.PI; o.castShadow = true; scene.add(o);
      }
    } else { const o = new THREE.Mesh(g, m); o.castShadow = part === 'body'; o.receiveShadow = true; scene.add(o); }
  }
  r.setScissorTest(true); r.autoClear = true;
  views.forEach((v, i) => {
    const c = new THREE.PerspectiveCamera(v.fov, W / H, 0.05, 100);
    c.position.set(...v.p); c.lookAt(...v.t);
    const x = (i % cols) * W, y = (rows - 1 - Math.floor(i / cols)) * H;
    r.setViewport(x, y, W, H); r.setScissor(x, y, W, H);
    r.render(scene, c);
  });
};
