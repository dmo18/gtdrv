// Keep evidence only for this game instance. Never serialize game objects,
// save data, or WebGL buffers. The rolling frame history stays fixed size.
import { summarize, tagNames } from './flightrec.js';

const round = n => Math.round((Number(n) || 0) * 10) / 10;
const mph = v => round(Math.abs(v.speed || 0) * 2.23694);
export const flagName = id => 'flag-' + String(id).padStart(3, '0') + '.jpg';

export function vehicleSnapshot(v) {
  const u = v.mesh?.userData;
  return {
    id: v.id, model: v.spec?.id || v.kind, color: v.color, mph: mph(v),
    x: round(v.x), z: round(v.z), heading: round(v.heading), health: round(v.health),
    // Height evidence (phone flag 2, 0.58.32: "about 2 m of air" was read off
    // the camera's height alone): the body's height, the drawn mesh's, and
    // whether a ramp or a flight holds it up.
    y: round(v.y), meshY: round(v.mesh?.position?.y), ramp: !!v.stuntRamp, air: !!(v.air && v.air.on),
    visible: v.mesh?.visible, level: u?.level, hero: u?.heroOn,
    family: u?.modelFamily ? 'authored' : u?.fallbackShown ? 'fallback' : undefined,
    paint: [u?.body, u?.bodyMid, u?.far].map(m => m?.material?.color?.getHex?.()),
    body: [u?.body, u?.bodyMid, u?.far].map(m => !!m?.visible),
  };
}

function drawnOffsets(game, v) {
  const m = v.mesh?.position, b = game.effects?.playerBlob?.();
  return { mesh: m ? [round(m.x - v.x), round(m.z - v.z)] : null, blob: b ? [round(b[0] - v.x), round(b[1] - v.z)] : null };
}

function street(game, at) {
  const stream = game.cityMesh?.userData?.stream;
  if (!stream?.tileOf) return null;
  const k = stream.tileOf(at.x, at.z), tile = stream.tiles[k], s = stream.stats;
  return { tile: k, built: !!tile?.group, shown: !!tile?.shown, revealed: !!stream.nearMask?.[k],
    hold: s.hold, roadPending: s.roadPending, behind: s.behind, near: s.near,
    tilesBuilt: s.built, dropped: s.dropped, buildMs: round(s.buildMs), busy: !!s.busy, slice: s.frameSlice, sliceMs: round(s.frameSliceMs) };
}

export function flagSnapshot(game, rec, id) {
  const player = game.player || {}, own = player.vehicle, at = own || player;
  const s = summarize(rec, 4);
  const distance = v => Math.hypot(v.x - at.x, v.z - at.z);
  const tier = game.graphics?.tierNow?.();
  const cam = game.camera?.position;
  const field = game.parkedCars?.carField, parked = [];
  for (let i = 0; i < (field?.n || 0); i++) {
    const x = field.x[i], z = field.z[i];
    if (Math.hypot(x - at.x, z - at.z) <= 35) {
      parked.push({ x: round(x), z: round(z), color: field.color[i], model: game.parkedCars.carSpecs?.[field.spec[i]] });
    }
  }
  return {
    startInput: game.startInput && { ...game.startInput },
    id, playedMs: Math.round(rec.total.ms), mode: player.mode, map: game.city?.mapId || game.city?.map || 'island',
    x: round(at.x), z: round(at.z), mph: mph(at), tier: tier?.name, quality: game.quality,
    pixelRatio: game.renderer?.getPixelRatio?.(), shed: tier?.shed,
    camera: cam && [round(cam.x), round(cam.y), round(cam.z)],
    vehicle: own && vehicleSnapshot(own),
    // Drawn against simulated (phone flag 2, 0.58.32: a dark blob a few meters
    // behind the car): the mesh's and its ground blob's offsets from the body (m).
    drawn: own && drawnOffsets(game, own), boost: !!own?.boostOn, brake: round(own?.brake), steer: round(own?.steer),
    nearby: (game.vehicles || []).filter(v => v !== own && distance(v) < 125)
      .sort((a, b) => distance(a) - distance(b)).slice(0, 8).map(vehicleSnapshot),
    parked: parked.sort((a, b) => distance(a) - distance(b)).slice(0, 6),
    street: street(game, at),
    before: {
      seconds: round(s.seconds), frames: s.frames, fps: s.avgMs ? round(1000 / s.avgMs) : 0,
      p95Ms: round(s.p95Ms), worstMs: round(s.worstMs), slow: s.slow, maxCalls: s.calls.max,
      maxTriangles: s.tris.max, jumps: s.jumps, worst: s.worst.slice(0, 3).map(w => ({ ...w, tags: tagNames(w.tags) })),
      events: s.events.map(e => ({ ago: round(e.ago), tags: tagNames(e.tags), x: round(e.x), z: round(e.z) })),
    },
    image: 'pending', note: '',
  };
}

export function flagText(flags) {
  const lines = ['Run flags: ' + flags.length + ' (time played, map coordinates in map units)'];
  for (const f of flags) {
    const s = f.before;
    lines.push('#' + f.id + ' at ' + (f.playedMs / 1000).toFixed(1) + 's ' + f.map +
      ' (' + f.x + ', ' + f.z + ') ' + (f.vehicle?.model || f.mode || 'on foot') + ' ' + f.mph + ' mph, ' +
      s.fps + ' fps, worst ' + s.worstMs + ' ms, ' + f.image + (f.note ? ' | ' + f.note : ''));
    if (f.street) lines.push(' street ' + JSON.stringify(f.street));
    if (s.events.length) lines.push(' events before flag: ' + s.events.map(e => e.tags + ' -' + e.ago + 's').join(', '));
  }
  return lines.join('\n');
}
