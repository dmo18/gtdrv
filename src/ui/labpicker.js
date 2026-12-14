// Web preview only (built with __PREVIEW__, scripts/asset-lab/live.mjs): a
// small "Lab" button that lists the generated vehicles and puts the player in
// the chosen one next to where they stand (boats on the nearest water).
// Never part of the production bundle (main.js imports it behind the flag).
import { LAB_FLEET } from '../entities/labfleet.js';
import { LAB_CRAFT } from '../render/labcraft.js';
import { createVehicle } from '../entities/vehicle.js';
import { createBoat } from '../entities/boat.js';
import { createAircraft } from '../entities/aircraft.js';
import { findRespawnSpot } from '../core/respawn.js';
import { loadCrafts } from '../render/craftmodels.js';

const spot = { ok: false, x: 0, z: 0, heading: 0 };

export function labEntries() {
  const cars = Object.entries(LAB_FLEET).map(([id, c]) => ({ id, label: c.label, kind: 'car' }));
  const crafts = Object.values(LAB_CRAFT).map((c) => ({ id: c.spec, label: c.label, kind: c.kind }));
  return [...cars, ...crafts];
}

function spawn(game, e) {
  const p = game.player, w = p.walker || p;
  if (p.vehicle && game.exitVehicle) game.exitVehicle();
  const mode = e.kind === 'boat' ? 'boat' : 'car';
  findRespawnSpot(game.city, game.world.collision, w.x, w.z, mode, spot, 600);
  const x = spot.ok ? spot.x : w.x + 6, z = spot.ok ? spot.z : w.z, h = spot.ok ? spot.heading || 0 : 0;
  const v = e.kind === 'car' || e.kind === 'bike' ? createVehicle(e.id, x, z, h) : e.kind === 'boat' ? createBoat(e.id, x, z, h) : createAircraft(e.id, x, z, h);
  v.home = { craft: v };
  game.addVehicle(v);
  game.enterVehicle(v);
  return v;
}

export function mountLabPicker(game) {
  if (typeof document === 'undefined') return null;
  const entries = labEntries();
  if (!entries.length) return null;
  const btn = document.createElement('button');
  btn.textContent = 'LAB';
  btn.setAttribute('aria-label', 'Generated vehicles (preview build)');
  btn.style.cssText = 'position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:60;padding:6px 14px;border:0;border-radius:14px;background:#5b2a86;color:#ffd23f;font:700 14px system-ui;touch-action:manipulation';
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:50%;top:44px;transform:translateX(-50%);z-index:60;display:none;max-height:70vh;overflow:auto;background:rgba(22,16,44,.94);border-radius:12px;padding:8px;display:none;grid-template-columns:repeat(3,auto);gap:6px';
  for (const e of entries) {
    const b = document.createElement('button');
    b.textContent = e.label;
    b.style.cssText = 'padding:8px 10px;border:0;border-radius:10px;background:#19c3c0;color:#16142b;font:600 13px system-ui;touch-action:manipulation';
    b.onclick = () => { panel.style.display = 'none'; spawn(game, e); };
    panel.appendChild(b);
  }
  btn.onclick = () => { panel.style.display = panel.style.display === 'none' ? 'grid' : 'none'; };
  document.body.append(btn, panel);
  return { btn, panel, ready: loadCrafts(), spawn: (id) => spawn(game, entries.find((e) => e.id === id)) };
}
