// Where the six South Beach jobs are (docs/DESIGN_SB.md "D5"): every place
// is taken from the map's own data (street names, junctions, the named
// fronts of Ocean Drive, curb parking spots), so a road fix moves the jobs
// with it. Pure: no three.js, no DOM. Rules are in src/core/jobs.js.
import { planFronts } from './sbfronts.js';

export const SB_JOBS_MAP = 'south-beach';
export const CHECK_R = 13; // race checkpoint radius, meters
export const CHECK_GAP = 80; // meters between race checkpoints at least
export const FARE_SIDE = 3.6; // meters from the middle of the lane to where the taxi fare waits
export const RIVAL_LEAD = 12; // meters before the start where the rival's line begins (room for a grid place behind the player)
export const RIVAL_CUT = 9; // meters before and after a junction where its line leaves and joins the lane
export const ACROSS = 2.2; // meters past the park-side curb of Ocean Drive: on the park-side sidewalk

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const r1 = (v) => Math.round(v * 10) / 10;

/** The junction node of two named streets nearest (x, z), or -1. */
export function junction(city, a, b, x = null, z = null) {
  let best = -1, bd = Infinity;
  const has = city.nodes.map(() => 0);
  for (const e of city.edges) {
    if (e.ped || e.bridge) continue;
    const bit = e.name === a ? 1 : e.name === b ? 2 : 0;
    if (bit) { has[e.a] |= bit; has[e.b] |= bit; }
  }
  for (let i = 0; i < has.length; i++) {
    if (has[i] !== 3) continue;
    const n = city.nodes[i];
    const d = x === null ? 0 : Math.hypot(n.x - x, n.z - z);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** Shortest legal drive between two nodes as a list of node ids ([] when none). */
export function drivePath(city, from, to) {
  const N = city.nodes.length;
  const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const adj = city.nodes.map(() => []);
  for (const e of city.edges) {
    if (e.ped || e.bridge || !(e.length > 0)) continue;
    adj[e.a].push([e.b, e.length]);
    if (!e.oneway) adj[e.b].push([e.a, e.length]);
  }
  dist[from] = 0;
  for (;;) {
    let u = -1, ud = Infinity;
    for (let i = 0; i < N; i++) if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; }
    if (u < 0 || u === to) break;
    done[u] = 1;
    for (const [v, w] of adj[u]) if (ud + w < dist[v]) { dist[v] = ud + w; prev[v] = u; }
  }
  if (!(dist[to] < Infinity)) return [];
  const out = [];
  for (let n = to; n >= 0; n = prev[n]) out.unshift(n);
  return out;
}

const edgeBetween = (city, a, b) => city.edges.find((e) => !e.ped && ((e.a === a && e.b === b) || (e.a === b && e.b === a && !e.oneway))) || null;

/** The middle of the driving lane `d` meters after node `from` on the way to `to`: { x, z, heading }. */
export function lanePoint(city, from, to, d) {
  const e = edgeBetween(city, from, to);
  const a = city.nodes[from], b = city.nodes[to];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
  let o = 0;
  if (e) {
    // Same lane math as the seen runner's routeAhead (scripts/seen.mjs).
    const lw = e.laneW || 3.3, ctr = e.center || 0, fwd = e.a === from;
    const sdiv = (e.off || 0) - e.width / 2 + 0.3 + (e.parkL || 0) + (e.lanesB || 0) * lw + ctr / 2;
    o = fwd ? sdiv + ctr / 2 + 0.5 * lw : -sdiv + ctr / 2 + 0.5 * lw;
  }
  const t = Math.max(0, Math.min(len, d));
  return { x: r1(a.x + ux * t - uz * o), z: r1(a.z + uz * t + ux * o), heading: Math.atan2(uz, ux) };
}

/** A lane point `d` meters along a node path (negative: from its end). */
export function pathPoint(city, path, d) {
  let total = 0;
  const lens = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = city.nodes[path[i]], b = city.nodes[path[i + 1]];
    lens.push(Math.hypot(b.x - a.x, b.z - a.z));
    total += lens[i];
  }
  let left = d < 0 ? total + d : d;
  left = Math.max(0, Math.min(total, left));
  for (let i = 0; i < lens.length; i++) {
    if (left <= lens[i] || i === lens.length - 1) return lanePoint(city, path[i], path[i + 1], left);
    left -= lens[i];
  }
  const n = city.nodes[path[0]];
  return { x: n.x, z: n.z, heading: 0 };
}

/** The named fronts and map landmarks a photo can be of: { id, name, x, z, nx, nz, w }. */
export function jobLandmarks(city, fronts = city.fronts) {
  const out = [];
  for (const f of fronts || []) {
    if (!f.real || !f.name) continue;
    out.push({ id: slug(f.name), name: titleCase(f.name), x: r1(f.ox + f.tx * f.w / 2), z: r1(f.oz + f.tz * f.w / 2), nx: f.nx, nz: f.nz, w: f.w, gap: f.gap || 6 });
  }
  return out;
}

/** The edge of street `name` beside (x, z) in its legal direction: { from, to, along, len } or null. */
export function edgeBeside(city, name, x, z) {
  let best = null, bd = Infinity;
  for (const e of city.edges) {
    if (e.name !== name || e.ped || e.bridge) continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const t = Math.max(0, Math.min(len, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / len));
    const d = Math.hypot(a.x + (b.x - a.x) * t / len - x, a.z + (b.z - a.z) * t / len - z);
    if (d < bd) { bd = d; best = { from: e.a, to: e.b, along: t, len }; }
  }
  return best;
}

/** The name of another street at node `id` (not `not`), or ''. */
export function crossName(city, id, not) {
  for (const e of city.edges) if ((e.a === id || e.b === id) && e.name && e.name !== not && !e.ped) return e.name;
  return '';
}

// A spot on the sidewalk in front of a landmark that a car in the lane also reaches.
const doorSpot = (m, out = 0.7) => ({ x: r1(m.x + m.nx * Math.min(m.gap, 8) * out), z: r1(m.z + m.nz * Math.min(m.gap, 8) * out) });

/**
 * The six jobs of the South Beach map, or [] on any other map or when a
 * street they need is missing. `fronts` are the planned street fronts
 * (world/sbfronts.js planFronts).
 */
export function buildJobs(city, fronts = city ? city.fronts : null) {
  if (!city || city.mapId !== SB_JOBS_MAP || !Array.isArray(city.nodes)) return [];
  // The valet, delivery and photo jobs stand at named fronts. A city built
  // without its planned fronts (a node model, a script) plans them here, the
  // same seeded plan the game makes (game.js), so all six jobs always build.
  if (!Array.isArray(fronts) || !fronts.length) fronts = planFronts(city);
  const marks = jobLandmarks(city, fronts);
  const mark = (name) => marks.find((m) => m.id === slug(name)) || null;
  const J = (a, b) => junction(city, a, b);
  const jobs = [];
  const OCEAN = 'Ocean Drive', COLLINS = 'Collins Avenue', WASH = 'Washington Avenue';

  // --- Valet: the guest's car from the Coral Crown's door to a curb bay on 8th Street. ---
  const colony = mark('CORAL CROWN HOTEL') || marks[0];
  const beside = colony ? edgeBeside(city, OCEAN, colony.x, colony.z) : null;
  // The bay: on the first cross street down Ocean Drive (one way south) that may be
  // entered toward Collins, at a curb spot between the two avenues.
  let street = '', bays = [];
  for (let node = beside ? beside.to : -1, tries = 0; node >= 0 && tries < 8 && !bays.length; tries++) {
    const cross = crossName(city, node, OCEAN), k = cross ? J(COLLINS, cross) : -1;
    if (k >= 0) {
      const A = city.nodes[node], B = city.nodes[k];
      const way = drivePath(city, node, k);
      let len = 0;
      for (let i = 0; i + 1 < way.length; i++) len += Math.hypot(city.nodes[way[i + 1]].x - city.nodes[way[i]].x, city.nodes[way[i + 1]].z - city.nodes[way[i]].z);
      if (way.length > 1 && len < Math.hypot(B.x - A.x, B.z - A.z) * 1.3) {
        const x0 = Math.min(A.x, B.x) + 14, x1 = Math.max(A.x, B.x) - 14, zm = (A.z + B.z) / 2;
        const found = (city.parkingSpots || []).filter((sp) => !sp.lot && sp.x > x0 && sp.x < x1 && Math.abs(sp.z - zm) < 25)
          .sort((p, q) => Math.hypot(p.x - A.x, p.z - A.z) - Math.hypot(q.x - A.x, q.z - A.z)).slice(0, 8);
        if (found.length >= 3) { street = cross; bays = found.map((sp) => ({ x: r1(sp.x), z: r1(sp.z), heading: sp.heading })); }
      }
    }
    const next = city.edges.find((e) => e.name === OCEAN && e.a === node && !e.ped);
    node = next ? next.b : -1;
  }
  if (colony && beside && bays.length) {
    // The lane of Ocean Drive beside the door: the guest's car waits there, the start is just behind it.
    const along = Math.max(12, Math.min(beside.len - 12, beside.along));
    const car = lanePoint(city, beside.from, beside.to, along), start = lanePoint(city, beside.from, beside.to, along - 10);
    if (bays.length) {
      jobs.push({
        id: 'valet', type: 'valet', name: 'Coral Crown Valet', needs: 'any', limit: 150, par: 60, maxHits: 2, hitFail: 'The guest\'s car is too damaged',
        blurb: 'Take the guest\'s car from the Coral Crown Hotel to the marked bay on ' + street + '. No dents.',
        start: { x: start.x, z: start.z, heading: start.heading }, startR: 9,
        car: { spec: 'convertible', x: car.x, z: car.z, heading: car.heading }, bays,
        stages: [
          { kind: 'board', text: 'Get in the guest\'s convertible', x: car.x, z: car.z, r: 4 },
          { kind: 'park', text: 'Park in the marked bay on ' + street, x: bays[0].x, z: bays[0].z, r: 3, heading: bays[0].heading },
        ],
      });
    }
  }

  // --- Delivery: a package from the Sunrise Cafe to the Hotel Seabreak, by car or on foot. ---
  const cafe = mark('SUNRISE CAFE'), seabreak = mark('HOTEL SEABREAK');
  if (cafe && seabreak) {
    const s = doorSpot(cafe), d = doorSpot(seabreak);
    jobs.push({
      id: 'delivery', type: 'delivery', name: 'Beach Parcel', needs: 'any', limit: 150, par: 45, maxHits: -1,
      blurb: 'Carry a package from the Sunrise Cafe to the Hotel Seabreak, by car or on foot.',
      start: { x: s.x, z: s.z, heading: -Math.PI / 2 }, startR: 8,
      stages: [{ kind: 'goto', text: 'Carry the package to the Hotel Seabreak', x: d.x, z: d.z, r: 7 }],
    });
  }

  // --- Taxi: pick up on Collins at 12th Street, drop at 16th Street. ---
  const c10 = J(COLLINS, '10th Street'), c12 = J(COLLINS, '12th Street'), cLin = J(COLLINS, '16th Street');
  if (c10 >= 0 && c12 >= 0 && cLin >= 0) {
    const p1 = drivePath(city, c10, c12), p2 = drivePath(city, c12, cLin);
    if (p1.length > 1 && p2.length > 1) {
      const s = pathPoint(city, p1, 30), pick = pathPoint(city, p1, -25), drop = pathPoint(city, p2, -30);
      jobs.push({
        id: 'taxi', type: 'taxi', name: 'Collins Fare', needs: 'car', limit: 170, par: 85, maxHits: -1,
        blurb: 'Pick up a fare on Collins Avenue at 12th Street and drive them to 16th Street. A smooth ride pays more.',
        start: { x: s.x, z: s.z, heading: s.heading }, startR: 8,
        // The fare waits at the curb: to the right of the lane (FARE_SIDE m from its middle).
        fare: { x: r1(pick.x - Math.sin(pick.heading) * FARE_SIDE), z: r1(pick.z + Math.cos(pick.heading) * FARE_SIDE), heading: pick.heading - Math.PI / 2 },
        stages: [
          { kind: 'goto', stop: true, text: 'Pick up the fare at 12th Street: stop in the ring', x: pick.x, z: pick.z, r: 8 },
          { kind: 'goto', stop: true, text: 'Drive the fare to 16th Street: stop in the ring', x: drop.x, z: drop.z, r: 8 },
        ],
      });
    }
  }

  // --- Race: down Ocean Drive from 14th to 10th, across, back up Collins to 14th. ---
  const o14 = J(OCEAN, '14th Street'), o15 = J(OCEAN, '15th Street'), o10 = J(OCEAN, '10th Street'), c14 = J(COLLINS, '14th Street');
  if (o14 >= 0 && o15 >= 0 && o10 >= 0 && c10 >= 0 && c14 >= 0) {
    const lead = drivePath(city, o15, o14);
    const legs = [drivePath(city, o14, o10), drivePath(city, o10, c10), drivePath(city, c10, c14)];
    if (lead.length > 1 && legs.every((l) => l.length > 1)) {
      const s = pathPoint(city, lead, -45);
      const nodes = [o14];
      for (const l of legs) for (let i = 1; i < l.length; i++) nodes.push(l[i]);
      const must = new Set([o10, c10, c14]);
      const stages = [];
      let last = city.nodes[o14], meters = 45;
      for (let i = 0; i < nodes.length; i++) {
        const n = city.nodes[nodes[i]];
        if (i > 0) meters += Math.hypot(n.x - city.nodes[nodes[i - 1]].x, n.z - city.nodes[nodes[i - 1]].z);
        const gap = Math.hypot(n.x - last.x, n.z - last.z);
        if (i === 0 || must.has(nodes[i]) || (gap >= CHECK_GAP && !nodes.slice(i + 1, i + 2).some((k) => must.has(k) && Math.hypot(city.nodes[k].x - n.x, city.nodes[k].z - n.z) < CHECK_GAP / 2))) {
          stages.push({ kind: 'goto', text: '', x: r1(n.x), z: r1(n.z), r: CHECK_R });
          last = n;
        }
      }
      stages.forEach((st, i) => { st.text = i === stages.length - 1 ? 'Finish on Collins at 14th Street' : 'Checkpoint ' + (i + 1) + ' of ' + stages.length; });
      const gold = Math.round(meters / 15.5 + 6);
      // The rival's line: from RIVAL_LEAD m before the start, down the middle of the lane, corners cut.
      // On the grid it stands beside the player's car, off this line (systems/jobs.js).
      const rival = [{ x: r1(s.x - Math.cos(s.heading) * RIVAL_LEAD), z: r1(s.z - Math.sin(s.heading) * RIVAL_LEAD) }];
      const all = [lead[lead.length - 2]].concat(nodes);
      for (let i = 0; i + 1 < all.length; i++) {
        const a = city.nodes[all[i]], b = city.nodes[all[i + 1]], len = Math.hypot(b.x - a.x, b.z - a.z), cut = Math.min(RIVAL_CUT, len / 3);
        if (i > 0) { const p = lanePoint(city, all[i], all[i + 1], cut); rival.push({ x: p.x, z: p.z }); }
        const q = lanePoint(city, all[i], all[i + 1], len - (i + 2 < all.length ? cut : 0));
        rival.push({ x: q.x, z: q.z });
      }
      jobs.push({
        id: 'race', type: 'race', name: 'Ocean Collins Sprint', needs: 'car', countdown: true, limit: Math.min(175, Math.round(gold * 2)), par: gold, maxHits: -1,
        blurb: 'Against the clock: down Ocean Drive from 14th to 10th Street, across and back up Collins Avenue.',
        start: { x: s.x, z: s.z, heading: s.heading }, startR: 8, meters: Math.round(meters),
        medalTimes: { gold, silver: Math.round(gold * 1.22), bronze: Math.round(gold * 1.5) },
        rival, rivalTime: Math.round(gold * 1.22), // the rival drives the silver time
        stages,
      });
    }
  }

  // --- Photo hunt: three named hotels of Ocean Drive, any order, in photo mode. ---
  const wanted = ['PARKSIDE HOTEL', 'SEASHELL HOTEL', 'CORAL CROWN HOTEL'].map(mark).filter(Boolean);
  const from = mark('BEACHFRONT ARMS') || wanted[0];
  if (wanted.length === 3 && from) {
    // The start and the rings stand across Ocean Drive, on the park side: the whole front fits
    // the frame from there and nobody has to stand in or cross the lane for a picture.
    const across = (m) => {
      const b = edgeBeside(city, OCEAN, m.x, m.z), e = b && edgeBetween(city, b.from, b.to);
      const out = m.gap + (e ? e.width : 7.3) + ACROSS;
      return { x: r1(m.x + m.nx * out), z: r1(m.z + m.nz * out) };
    };
    const s = across(from);
    jobs.push({
      id: 'photo', type: 'photo', name: 'Deco Snapshots', needs: 'any', limit: 175, par: 70, maxHits: -1,
      blurb: 'From the park side of Ocean Drive, photograph the Parkside, the Seashell and the Coral Crown in photo mode (the camera button).',
      start: { x: s.x, z: s.z, heading: -Math.PI / 2 }, startR: 8,
      marks: wanted.map((m) => ({ ...m, view: across(m) })),
      stages: [{ kind: 'photo', text: 'Photograph the three hotels (camera button, SNAP):', targets: wanted.map((m) => m.id) }],
    });
  }

  // --- Getaway: two stars on Washington at 12th, lose them, reach the safe house on Euclid. ---
  const w12 = J(WASH, '12th Street'), w13 = J(WASH, '13th Street'), e7 = J('Euclid Avenue', '7th Street'), e8 = J('Euclid Avenue', '8th Street');
  if (w12 >= 0 && w13 >= 0 && e7 >= 0 && e8 >= 0) {
    let lead = drivePath(city, w13, w12);
    if (lead.length < 2) lead = drivePath(city, w12, w13);
    const home = drivePath(city, e8, e7);
    if (lead.length > 1 && home.length > 1) {
      const s = pathPoint(city, lead, -30), safe = pathPoint(city, home, -30);
      jobs.push({
        id: 'getaway', type: 'getaway', name: 'Hot Exit', needs: 'car', heat: 2, limit: 175, par: 90, maxHits: -1,
        blurb: 'The police are on you with two stars. Lose them and reach the safe house on Euclid Avenue.',
        start: { x: s.x, z: s.z, heading: s.heading }, startR: 8,
        stages: [{ kind: 'safe', text: 'Reach the safe house on Euclid Avenue', hot: 'Lose the police, then reach the safe house', x: safe.x, z: safe.z, r: 10 }],
      });
    }
  }
  return jobs;
}
