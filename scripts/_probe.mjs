const { chromium } = await import('playwright');
const { serve } = await import('./build.mjs');
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
page.on('console', (m) => { const t = m.text(); if (!/GL Driver|KHR_/.test(t)) console.log('console', m.type(), t.slice(0, 300)); });
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
await page.evaluate(() => { const g = window.__rw; g.graphics.adaptive = false; g.quality = 0.75; g.daynight.setHour(16.8); });
await page.waitForTimeout(4000);
const r = await page.evaluate(() => {
  const g = window.__rw; let C = null;
  g.scene.traverse((o) => { if (!C && o.isMesh && o.material && o.material.uniforms && o.material.uniforms.uCast) C = o.material.uniforms.uCast.value; });

  g.loop.stop(); const v = g.player.vehicle, h = v.heading;
  g.camera.position.set(v.x - Math.cos(h) * 10, 70, v.z - Math.sin(h) * 10); g.camera.lookAt(v.x + Math.cos(h) * 45, 0, v.z + Math.sin(h) * 45); g.camera.updateMatrixWorld();
  const st = g.cityMesh.userData.stream; for (let i = 0; i < 40; i++) st.flush(g.camera);
  g.renderFrame(1 / 60);
  return JSON.stringify(C);
});
await page.evaluate(() => window.__rw.renderer.domElement.setAttribute('data-main', '1'));
await page.addStyleTag({ content: '* { visibility: hidden !important; } canvas[data-main] { visibility: visible !important; }' });
await page.screenshot({ path: '/tmp/top2.jpg', type: 'jpeg', quality: 80 });
console.log(JSON.stringify(r));
await browser.close(); server.close();
