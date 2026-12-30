// The game's own ad board over Coral Motors (core/housead.js): one quad with
// a small canvas picture, redrawn only when its words change. Unlit, so it
// reads as a lit sign by day and by night. One draw call, four triangles.
import * as THREE from 'three';

const W = 512, H = 216;

/** plan: core/housead.js boardPlan. Null without a scene, a plan or a canvas. */
export function createHouseSign(scene, plan) {
  if (!scene || !plan || typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  if (!g) return null;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.anisotropy = 2;
  const geo = new THREE.BufferGeometry();
  // Two faces, each readable from its own side (the back is seen from the street behind).
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    plan.ax, plan.y0, plan.az, plan.bx, plan.y0, plan.bz, plan.bx, plan.y1, plan.bz, plan.ax, plan.y1, plan.az,
    plan.bx, plan.y0, plan.bz, plan.ax, plan.y0, plan.az, plan.ax, plan.y1, plan.az, plan.bx, plan.y1, plan.bz,
  ]), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]), 2));
  geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  geo.computeBoundingSphere();
  const mat = new THREE.MeshBasicMaterial({ map: tex, fog: true });
  mat.name = 'house-sign';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'house-sign';
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);

  const fit = (text, px, max, weight = '800') => {
    let s = px;
    g.font = weight + ' ' + s + 'px system-ui, "Segoe UI", Roboto, Arial, sans-serif';
    while (s > 12 && g.measureText(text).width > max) {
      s -= 2;
      g.font = weight + ' ' + s + 'px system-ui, "Segoe UI", Roboto, Arial, sans-serif';
    }
  };
  function draw(ad) {
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#2a1454');
    bg.addColorStop(1, '#4a1a5e');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#ff6a4a';
    g.lineWidth = 8;
    g.strokeRect(4, 4, W - 8, H - 8);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#5ee6e0';
    fit(ad.tag, 26, W - 48, '700');
    g.fillText(ad.tag, W / 2, 34);
    g.fillStyle = '#ffd34d';
    fit(ad.big, 64, W - 40);
    g.fillText(ad.big, W / 2, 90);
    g.fillStyle = '#ffffff';
    fit(ad.line, 38, W - 48);
    g.fillText(ad.line, W / 2, 146);
    g.fillStyle = '#ff9a7a';
    fit(ad.foot, 24, W - 48, '700');
    g.fillText(ad.foot, W / 2, 188);
    tex.needsUpdate = true;
  }
  return { mesh, draw, dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); tex.dispose(); } };
}
