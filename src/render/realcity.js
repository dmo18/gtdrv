// The real-map renderer (world/miami.js cities, docs/MAP.md milestone 3).
// The whole data box (about 9 km by 8 km, 34k building boxes) is far too
// much to build in full detail at start: it took over 1.5 GB of memory
// and 15 s on this machine. So it is drawn at two levels of detail:
//
// - far: at start, one coarse mesh per SUPER x SUPER block of tiles for
//   the whole map (land on a 20 m grid, roads as plain strips, every
//   building as a box with a lit-window pattern worked out in the
//   shader). One draw call per block.
// - near: full detail (citymesh's ground, buildings.js, props.js) for
//   each TILE m square close to the camera, built a slice at a time in
//   the render loop (a few ms per frame, never in the fixed step) and
//   thrown away again when the camera has moved far off. Past MID_R the
//   small stuff of a near tile (paint, decals, contact shadows, street
//   props, signs) is hidden: the middle level.
//
// The far mesh leaves the tiles that are shown near out of its index
// buffers (compactFar), so the two never overlap; past FAR_DETAIL a far
// tile also drops its small buildings, parapets and roof plant. Lots
// (docs/REVAMP.md 6.2): their ground and dressing are part of a near
// tile (lotmesh.js); far off the land takes the lots' colors.
// Collision (buildings and every lot's solid features), street lamps and
// traffic-light bulbs are set up once for the whole map at build,
// whatever is drawn: only meshes stream, never collision shapes, so the
// simulation does not depend on when a frame happened.
import * as THREE from 'three';
import { boxCull, sortCells, CellMesh } from './boxcull.js';
import { ChunkedBuilder, MeshBuilder, takeFloats, takeIndices, giveBack, freezeStatic, TIER_PARTS, LOW_ONLY, TIER_ORDER, tierRanges, setTierRange } from './meshbuilder.js';
import { createTextures } from './textures.js';
import { addBuilding, groundPool, shade, towerPlan, towerOutline, TP } from './buildings.js';
import { CAST_REACH } from './castshade.js';
import { landmarkShapesOf } from '../world/landmarkshapes.js';
import { drawLandmark, drawLandmarkFar } from './landmarkmesh.js';
import { homesOf } from '../world/homes.js';
import { drawHome, drawHomeFar } from './homemesh.js';
import { lookOf, CROWN_LIT } from './miamilook.js';
import { addProps, treeSpecies, rectColor } from './props.js';
import { createTreeBatch, TREE_STRIDE } from './treebatch.js';
import { fillCollision, attachLotCollision, LOT_KEEP_SHAPES } from '../world/collision.js';
// The game's lot layer lets go of far lots on a long drive (memory).
const LOT_KEEP = Object.freeze({ keepShapes: LOT_KEEP_SHAPES });
import { makeMaterials, COL, addSurfaces, addBlock, drawnGroundY, realLand, realJunctionJob, realEdgeJob, netRoadsJob, orientedQuad, ROAD_PIECE } from './citymesh.js';
import { groundFn, groundOf } from '../world/ground.js';
import { cityPatch, cityFade, patchCityMaterials, CITY_U } from './citypatch.js';
import { lotGround, lotFringe, lotEdges, lotJob, lotsByTile } from './lotmesh.js';
import { dressLot, lotDressCache } from '../world/lots.js';
import { drawBeachItem, beachByTile, buildHorizon } from './beachmesh.js';
import { horizonLife, beachLife } from '../world/beachlife.js';
import { BEACH_SMASH } from '../world/propsolid.js';

export const TILE = 300; // m, a near-detail tile
export const SUPER = 4; // tiles per far block side (2 until 0.58.118: twice the far draws in a street picture, 11 against 5, for 0.1% fewer triangles)
export const LOD = { near: 340, mid: 170, build: 520, drop: 860, hyst: 40 };
// Near-detail distance by quality tier (Low, Normal, High; m to a tile's
// edge): past it the far level draws the tile. 0.13.8: Normal 340 to 300
// (Downtown street view 210 to 174 draw calls; the far level's boxes and
// window shader carry a block 300 m off in the haze); High keeps LOD.near.
// 0.32 round 7: Low 240 to 200 (scripts/perf-views.mjs, Ocean Drive start
// 117k to 98k triangles of the 120k Low budget).
export const NEAR_BY_TIER = [200, 300, 340];
// Street props and lot dressing (the 'props' quarters, with the building
// trim) are drawn out to this distance (m, by tier) from the camera to a
// quarter's bounds, and never past LOD.mid; hysteresis PROPS_HYST.
// (Low 80 to 60 in round 7: perf-views, Collins Avenue 103k to 98k.)
export const PROPS_R = [60, 110, 150];
// The middle level (a near tile's paint, decals, contact shadows, props
// and glow hidden) from this distance (m to the tile's edge, by tier):
// Low sooner (120k triangles; 120 to 100 m in round 7), Normal and High at LOD.mid.
export const MID_BY_TIER = [100, LOD.mid, LOD.mid];
const PROPS_HYST = 15;
// Margin (m) between the end of the road detail fade and where the middle
// level hides a tile's detail (update's fadeR).
export const DETAIL_FADE_M = 2;
const FAR_LAND_Y = -0.3, FAR_ROAD_Y = -0.1;
const WINDOW_STYLES = new Set(['glass', 'office', 'brick', 'stucco', 'havana']);
// Longest piece of tile work between two yields (ms): a slice ends at
// the first break point past this, so slices stay well under 5 ms, with
// room left for a minor garbage collection landing in one.
// Work per slice (ms). With a young-generation collection landing in a
// slice (2 to 3.5 ms on the test machine) a slice still stays under 5 ms.
// Slices stay under 3 ms (docs/PLAN_V2.md section 4): SLICE_MS plus the
// longest single piece of work (pieces are kept small below).
export const SLICE_MS = 0.9;
const NEVER = () => false;
// The net of narrow road gaps is found and drawn in boxes this wide (m).
export const NET_BOX = 60;
// Lot ground rows per slice (5 m rows).
const LOT_ROWS = 15;
const PROP_PIECE = 6;
// No street tiles are started while the camera is this high (m) or the
// player moves this fast (m/s): a fast or high flight would build tiles
// only to throw them away seconds later (docs/PLAN_V2.md 1.4, hitch 4).
// Tiles already built stay; the far level covers the rest.
// A tile's first draw sends every one of its meshes to the GPU: 55 to 65
// buffers, 1.3 to 1.5 MB in one frame on a 74 mph drive up Collins Avenue
// (the owner's 0.20.0 report: a 250 ms frame at 4815, -1241, a second after
// a tile was built). In play a tile that is shown for the first time shows
// its meshes a few a frame: at most REVEAL.meshes of them and REVEAL.bytes
// of vertex data (one mesh always), and the far level keeps the tile until
// the last one is in, so there is no gap, only a few frames of both.
export const REVEAL = { bytes: 192 * 1024, meshes: 6 };
export const FLY_HOLD = { height: 60, speed: 60 };
// Owner 2026-12-10: "you see a bare version of things, low buildings, and
// then all of a sudden the skin finally loads". A tile whose near detail
// should already show (within the near distance) but is not built yet is
// that bare look: it gets CATCH_MS of building a frame, whatever the
// frame's room, until it is done. A tile the player is heading for (within
// the near distance of the lead point, where the camera will be in a few
// seconds) gets at least SOON_MS, so it is ready before it is near.
export const CATCH_MS = 8, SOON_MS = 3;
// Owner's phone, 2026-12-17: at about 140 mph (63 m/s) street streaming
// averaged 2.9 ms a frame but passed 8 ms in 7 percent of frames: at that
// speed a tile under or ahead of the car is nearly always pending, so the
// CATCH_MS bursts ran back to back (from about 80 mph: scripts/
// stream-drive.mjs --rail --fast 4 --cpu 4). A ground drive faster than
// FAST_DRIVE.speed (m/s, about 67 mph) gets FAST_DRIVE.ms a frame at most,
// bursts included, and starts no slice it could not finish inside that.
// The far level keeps the street drawn meanwhile, and collision does not
// depend on tiles, so the cost is coarser scenery for a moment, not holes.
export const FAST_DRIVE = { speed: 30, ms: 3 };
// (Seconds before the car reaches an unbuilt tile from which the cap above
// no longer applies to it: see `entering` in update.)
export const ENTER_S = 2;
// Palm fronds and tree foliage of a near tile (the 'trees-detail' quarters)
// are drawn out to this distance (m, by quality tier: Low, Normal, High);
// past it the trunks and canopies in 'plain' carry the tree.
export const TREE_DETAIL_R = [70, 110, 200];
// With the tree batch (treebatch.js, the default on the Miami map) every
// tree is drawn as far as its tile is; within this distance (m, by tier)
// in its full shape, past it in its low far shape.
export const TREE_NEAR_R = [28, 45, 75];
// Past this (m, by tier) the far shape gives way to the distant one.
export const TREE_FAR_R = [60, 120, 180];
// The finest tree shape drawn, by tier (2 near, 1 far). The Low tier drew
// only the far shape, so the palms beside the car were a few flat
// triangles (owner: "your graphics are not at high level"); the near shape
// of the trees by the street costs about 5k more triangles at the Ocean
// Drive start (8.5k near for 3.5k far of 182 trees), so Low has it too.
// Tree cells wholly past TREE_HIDE_R are left out on Low (the haze and the
// far level carry the block there).
export const TREE_TOP = [2, 2, 2];
export const TREE_HIDE_R = [160, Infinity, Infinity];
// The near shape's smallest ring (m, by tier): treebatch.js NO_POP_R (64) on
// Normal and High; Low keeps it to the trees beside the street (30), so its
// city share at the Downtown start stays inside the budget.
export const TREE_MIN_NEAR = [30, 64, 64];

// Near-tile mesh arrays come from the builders' pool (views of pooled
// arrays, the pooled array kept on the attribute as rwPool) and go back
// to it once on the GPU (nothing reads tile geometry back; bounds are
// already set), or when the mesh is disposed before it was ever drawn.
function releaseArray() {
  if (this.rwPool) { giveBack(this.rwPool); this.rwPool = null; }
  this.array = null;
}
function pooledAttr(a, n, size) {
  const at = new THREE.BufferAttribute(a.subarray(0, n), size);
  at.rwPool = a;
  at.onUpload(releaseArray);
  return at;
}
function onTileGeoDispose(e) {
  const g = e.target;
  for (const k in g.attributes) {
    const at = g.attributes[k];
    if (at.rwPool) { giveBack(at.rwPool); at.rwPool = null; }
  }
  if (g.index && g.index.rwPool) { giveBack(g.index.rwPool); g.index.rwPool = null; }
}

// A tile builder (one ChunkedBuilder cell, up to three quality tiers)
// turned into one mesh a slice at a time: the builders' typed scratch
// arrays are copied into arrays of the exact size in pieces, so a big
// tile never costs one long frame, and the scratch arrays go back to the
// pool. The mesh (or nothing) is left in out[0]. Same result as
// buildInto.
const COPY = 32768; // numbers per piece
function* copyInto(dst, src, n, at, over, add = 0) {
  for (let i = 0; i < n; i += COPY) {
    const e = Math.min(n, i + COPY);
    if (add) for (let k = i; k < e; k++) dst[at + k] = src[k] + add;
    else dst.set(src.subarray(i, e), at + i);
    if (over()) yield 'mesh';
  }
}
// The bounds of a mesh's positions (the first n numbers of pos), in
// pieces: bb gets min x y z, max x y z and the bounding sphere radius,
// worked out as three's computeBoundingBox and computeBoundingSphere do
// (same numbers), but a slice at a time. The loops are plain functions:
// numbers kept in a generator across a yield are boxed on every write.
function boxPiece(pos, i, e, bb) {
  let x0 = bb[0], y0 = bb[1], z0 = bb[2], x1 = bb[3], y1 = bb[4], z1 = bb[5];
  for (let k = i; k < e; k += 3) {
    const x = pos[k], y = pos[k + 1], z = pos[k + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  bb[0] = x0; bb[1] = y0; bb[2] = z0; bb[3] = x1; bb[4] = y1; bb[5] = z1;
}
function radiusPiece(pos, i, e, bb) {
  const cx = (bb[0] + bb[3]) * 0.5, cy = (bb[1] + bb[4]) * 0.5, cz = (bb[2] + bb[5]) * 0.5;
  let r2 = bb[6];
  for (let k = i; k < e; k += 3) {
    const dx = pos[k] - cx, dy = pos[k + 1] - cy, dz = pos[k + 2] - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > r2) r2 = d2;
  }
  bb[6] = r2;
}
// Numbers per piece of the bounds work: whole points (a multiple of 3).
// With COPY (32768) the second piece began on a y, so a mesh of more than
// 10,922 points got a box that mixed the axes (props quarters "5 km wide",
// never culled by distance or by the view).
export const BOUND_PIECE = COPY - (COPY % 3);
export function* boundsOf(pos, n, bb, over) {
  bb[0] = bb[1] = bb[2] = Infinity;
  bb[3] = bb[4] = bb[5] = -Infinity;
  bb[6] = 0;
  for (let i = 0; i < n; i += BOUND_PIECE) {
    boxPiece(pos, i, Math.min(n, i + BOUND_PIECE), bb);
    if (over()) yield 'mesh';
  }
  for (let i = 0; i < n; i += BOUND_PIECE) {
    radiusPiece(pos, i, Math.min(n, i + BOUND_PIECE), bb);
    if (over()) yield 'mesh';
  }
  bb[6] = Math.sqrt(bb[6]);
}
// The parts of builder cb for the given quarters (subs), by quality part
// (meshbuilder.js TIER_PARTS): [[part 0 builders], [1], [2], [Low only]].
function partsOf(cb, subs) {
  const out = [[], [], [], []];
  for (let t = 0; t < TIER_PARTS; t++) for (const sub of subs) { const p = cb.map.get(sub * TIER_PARTS + t); if (p && p.count) out[t].push(p); }
  return out;
}
// A mesh this wide (m) with this many indices has its triangles sorted by
// cell, so a camera draws little more than the cells it sees (boxcull.js CellMesh).
const CELL_WIDE = 100, CELL_MIN = 60;
// One mesh from tier lists of builders. posOnly: positions and indices
// only, and the builders are kept (a shadow proxy, made from builders
// that a drawn mesh takes next); else every builder used is released.
function* packParts(tiers, withUv, over, out, posOnly) {
  let nv = 0, ni = 0;
  for (const list of tiers) for (const p of list) { nv += p.count; ni += p.ni; }
  if (!nv) return;
  const uv = withUv && !posOnly;
  // Big new arrays are zero-filled when taken: a break after each.
  const pos = takeFloats(nv * 3);
  if (over()) yield 'mesh';
  const col = posOnly ? null : takeFloats(nv * 3);
  if (over()) yield 'mesh';
  const nor = posOnly ? null : takeFloats(nv * 3);
  if (over()) yield 'mesh';
  const uvs = uv ? takeFloats(nv * 2) : null;
  if (over()) yield 'mesh';
  const idx = takeIndices(ni, nv > 65535);
  if (over()) yield 'mesh';
  const tiered = tiers[1].length > 0 || tiers[2].length > 0 || tiers[3].length > 0;
  const counts = [0, 0, 0, 0];
  let v = 0, k = 0;
  for (const q of TIER_ORDER) {
    const list = tiers[q], k0 = k;
    for (const p of list) {
      yield* copyInto(pos, p.P, p.count * 3, v * 3, over);
      if (!posOnly) {
        yield* copyInto(col, p.C, p.count * 3, v * 3, over);
        yield* copyInto(nor, p.N, p.count * 3, v * 3, over);
      }
      if (uvs) {
        if (p.U) yield* copyInto(uvs, p.U, p.count * 2, v * 2, over);
        else uvs.fill(0, v * 2, (v + p.count) * 2);
      }
      yield* copyInto(idx, p.I, p.ni, k, over, v);
      v += p.count;
      k += p.ni;
      if (!posOnly) p.release();
    }
    counts[q] = k - k0;
  }
  if (over()) yield 'mesh';
  const bb = new Float64Array(7);
  yield* boundsOf(pos, nv * 3, bb, over);
  let cells = null, drawn = idx;
  if (ni >= CELL_MIN && bb[3] - bb[0] > CELL_WIDE && bb[5] - bb[2] > CELL_WIDE) {
    if (over()) yield 'mesh';
    drawn = takeIndices(ni, nv > 65535);
    if (over()) yield 'mesh';
    cells = yield* sortCells(pos, idx, drawn, TIER_ORDER.map((q) => counts[q]), bb, over);
    giveBack(idx);
  }
  out[0] = { pos, col, nor, uvs, idx: drawn, nv, ni, counts: tiered ? counts : null, bb, cells };
}
// The mesh of a pack (packParts): the arrays go on the GPU as they are.
function meshOfPack(pk, material, o) {
  const { pos, col, nor, uvs, idx, nv, ni, bb } = pk;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', pooledAttr(pos, nv * 3, 3));
  if (col) {
    geo.setAttribute('color', pooledAttr(col, nv * 3, 3));
    geo.setAttribute('normal', pooledAttr(nor, nv * 3, 3));
  }
  if (uvs) geo.setAttribute('uv', pooledAttr(uvs, nv * 2, 2));
  geo.setIndex(pooledAttr(idx, ni, 1));
  geo.addEventListener('dispose', onTileGeoDispose);
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(bb[0], bb[1], bb[2]), new THREE.Vector3(bb[3], bb[4], bb[5]));
  geo.boundingSphere = new THREE.Sphere(geo.boundingBox.getCenter(new THREE.Vector3()), bb[6]);
  const m = pk.cells ? new CellMesh(geo, material, pk.cells) : new THREE.Mesh(geo, material);
  m.matrixAutoUpdate = false;
  if (pk.counts) {
    m.userData.tierRanges = tierRanges(pk.counts);
    setTierRange(m, 1);
  }
  m.renderOrder = o.order || 0;
  m.castShadow = !!o.cast;
  m.receiveShadow = !!o.receive;
  if (o.name) m.name = o.name;
  return m;
}

// A tile builder split in 2 by 2 quarters (150 m): the heavy meshes of a
// tile (trees, lot dressing, props) so the camera and the shadow map
// each draw only the quarters they see. Same interface as a one-cell
// ChunkedBuilder; map keys are quarter * 3 + tier.
class QuarterBuilder {
  constructor(t, withUv, uvScale) {
    this.cx = (t.x0 + t.x1) / 2;
    this.cz = (t.z0 + t.z1) / 2;
    this.withUv = withUv;
    this.uvScale = uvScale;
    this.subs = 4;
    this.map = new Map();
  }
  at(x, z, q = 0) {
    const k = ((z < this.cz ? 0 : 2) + (x < this.cx ? 0 : 1)) * TIER_PARTS + q;
    let b = this.map.get(k);
    if (!b) this.map.set(k, (b = new MeshBuilder(this.withUv, this.uvScale)));
    return b;
  }
}
const FACADES = ['glass', 'brick', 'office', 'stucco', 'siding', 'corrugated', 'roofing', 'shopfront', 'havana'];
const QUARTERED = new Set(['plain', 'treeDetail', 'props', 'ao', 'aoCast', 'lotSolid', 'trim', ...FACADES]);
// Quartered builders drawn as one mesh per tile (fewer draws; the
// quarters only split the shadow proxies, or cull too little to pay).
// The props (with the trim merged in) are drawn by quarter (0.13.8), so
// a quarter past PROPS_R is left out: they were 50k of the 290k
// triangles of the Downtown street view, most of them far off.
const ONE_MESH = new Set(['ao', 'aoCast', 'lotSolid', 'trim', ...FACADES]);
// Drawn as one mesh per tile for what Low shows and by quarter for the rest:
// Low is short of draws, Normal of triangles.
const SPLIT = new Set(['plain']);

// The shadow casters of a tile (the solid, opaque ones) cast through
// one position-only proxy mesh per quarter on SHADOW_LAYER (the sun's
// shadow camera sees that layer, the view camera does not, graphics.js),
// so the shadow pass costs a draw per quarter, not one per material.
const CAST_KEYS = ['plain', ...FACADES];
// Builders drawn inside another key's mesh (same material and options
// once the proxies cast): lot solids with the plain quarters, building
// trim with the street props, the props' cut-out detail with the
// buildings' (all three pairs gone at the middle level, or neither).
const MERGE_INTO = { plain: ['lotSolid'], props: ['trim'], detail: ['propsDetail'] };
const MERGED = new Set(['lotSolid', 'trim', 'propsDetail']);
export const SHADOW_LAYER = 2;
const proxyMat = new THREE.MeshBasicMaterial();
proxyMat.name = 'shadow-proxy';

// Builders that draw nothing (the one-off pass that only wants the side
// effects: collision circles, lamp and glow lists).
const NOOP = () => undefined;
const NULL_MB = new Proxy({}, { get: () => NOOP });
const NULL_B = { at: () => NULL_MB };

// The trees' material: the detail one (atlas, cut-out leaves), with the
// batch's normals turned but not scaled, as the tile builders stamped
// them (MeshBuilder.add): a canopy wider than tall keeps its soft,
// rounded light instead of a darker rim.
function treeMaterial(detail) {
  const m = detail.clone();
  m.name = 'trees';
  m.emissiveIntensity = 0;
  // Wind (the sea's clock, citypatch.js CITY_U): the crown sways a
  // little, more the higher it is, and the frond tips flutter, each tree
  // in its own phase (its place). In the template's own units (a tree
  // one unit tall), so a tall palm sways further than a shrubby tree.
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRwTime = CITY_U.uRwTime;
    shader.uniforms.uRwWind = CITY_U.uRwWind;
    shader.vertexShader = 'uniform float uRwTime;\nuniform vec4 uRwWind;\n' + shader.vertexShader.replace('#include <defaultnormal_vertex>', THREE.ShaderChunk.defaultnormal_vertex.replace(
      'transformedNormal /= vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) );',
      'transformedNormal /= sqrt( vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) ) );')).replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_BATCHING
	{
		vec3 rwO = batchingMatrix[ 3 ].xyz;
		float rwPh = uRwTime * 1.1 + rwO.x * 0.13 + rwO.z * 0.09;
		float rwH = max( transformed.y - 0.4, 0.0 );
		float rwK = rwH * rwH * 0.05 * ( 0.75 + 0.25 * sin( uRwTime * 0.23 + rwO.x * 0.01 ) );
		float rwR = length( transformed.xz );
		transformed.x += ( sin( rwPh ) + 0.35 * sin( rwPh * 2.1 + 1.7 ) ) * rwK;
		transformed.z += sin( rwPh * 0.83 + 2.1 ) * rwK * 0.6;
		float rwFl = 0.07;
		// Storm wind: the crown leans downwind and pumps in the gusts, the
		// fronds stream and thrash (the wind turned into the tree's frame).
		float rwS = uRwWind.x;
		if ( rwS > 0.01 ) {
			vec3 rwWd = vec3( uRwWind.y, 0.0, uRwWind.z );
			vec2 rwL = normalize( vec2( dot( batchingMatrix[ 0 ].xyz, rwWd ), dot( batchingMatrix[ 2 ].xyz, rwWd ) ) + 1e-4 );
			float rwGu = 0.7 + 0.3 * sin( uRwTime * 1.7 + rwO.x * 0.05 ) + 0.18 * sin( uRwTime * 4.3 + rwO.z * 0.07 );
			float rwB = rwH * rwH * rwS * 0.16 * rwGu;
			transformed.xz += rwL * rwB + rwL * rwR * rwR * rwS * 0.5 * step( 0.4, transformed.y );
			transformed.y -= rwB * 0.3;
			transformed.x += sin( rwPh * 3.0 ) * rwK * rwS * 1.5;
			rwFl += 0.12 * rwS;
			rwPh *= 1.0 + 1.5 * rwS;
		}
		transformed.y += sin( rwPh * 2.9 + rwR * 24.0 + transformed.x * 9.0 ) * rwR * rwR * rwFl * step( 0.4, transformed.y );
	}
#endif`);
  };
  m.customProgramCacheKey = () => 'rw-trees';
  return m;
}

// Material for the far blocks: vertex colors, windows (darker glass by day, some lit at night)
// from the world position in the fragment shader. emissiveIntensity is
// driven by the day/night system like the facade materials.
// aWin: 0 no windows, 1 a tower or block grid (3.1 by 3.4 m), 2 small
// house and shop windows (4 by 3 m, sparser, fewer lit). The near tiles
// are left out of the index buffers (FarChunks.compact), not masked.
function makeFarMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, emissive: 0xffd2a0, emissiveIntensity: 0 });
  mat.name = 'far';
  // The windows are the city patch's far feature (one program with the
  // plain street solids).
  return cityPatch(mat, { far: true });
}

// Grows typed arrays for one far block. Packed to keep memory down
// (docs/PLAN_V2.md 1.2): normals as signed bytes, colors as bytes, the
// window kind as a byte; the vertex arrays are dropped from the CPU once
// on the GPU (nothing reads them back: bounds are worked out first). The
// index stays: compactFar rewrites it.
function packNormals(src, n) {
  const out = new Int8Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(Math.max(-1, Math.min(1, src[i])) * 127);
  return out;
}
function packColors(src, n) {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(Math.max(0, Math.min(1, src[i])) * 255);
  return out;
}
function dropArray() {
  this.array = null;
}
class FarChunks {
  constructor() {
    this.parts = [];
    this.verts = 0;
    this.idx = 0;
  }
  // lvl 0: always drawn; 1: only while the block is near (FAR_DETAIL);
  // 2: as 1, and never on the Low tier (parapets and roof plant).
  push(mb, tile, win, lvl = 0) {
    if (!mb.count) return;
    const n3 = mb.count * 3;
    this.parts.push({ pos: new Float32Array(mb.pos), nor: packNormals(mb.nor, n3), col: packColors(mb.col, n3), idx: Uint32Array.from(mb.idx), tile, win, lvl, n: mb.count });
    this.verts += mb.count;
    this.idx += mb.idx.length;
  }
  build(material) {
    if (!this.verts) return null;
    const N = this.verts;
    const pos = new Float32Array(N * 3), nor = new Int8Array(N * 3), col = new Uint8Array(N * 3);
    const win = new Uint8Array(N);
    const idx = N > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx);
    // Index ranges per tile (parts of one tile are pushed together).
    const ranges = [];
    let v = 0, k = 0;
    for (const p of this.parts) {
      pos.set(p.pos, v * 3);
      nor.set(p.nor, v * 3);
      col.set(p.col, v * 3);
      win.fill(p.win, v, v + p.n);
      for (let i = 0; i < p.idx.length; i++) idx[k + i] = p.idx[i] + v;
      const last = ranges.length ? ranges[ranges.length - 1] : null, box = new THREE.Box3().setFromArray(p.pos);
      if (last && last.tile === p.tile && last.lvl === p.lvl && last.start + last.count === k) { last.count += p.idx.length; last.box.union(box); } else ranges.push({ tile: p.tile, lvl: p.lvl, start: k, count: p.idx.length, box });
      v += p.n;
      k += p.idx.length;
    }
    this.parts = null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    g.setAttribute('aWin', new THREE.BufferAttribute(win, 1));
    // The drawn index is a copy with the near tiles' ranges left out.
    g.setIndex(new THREE.BufferAttribute(idx.slice(), 1));
    g.index.setUsage(THREE.DynamicDrawUsage);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    for (const k2 of ['position', 'normal', 'color', 'aWin']) g.attributes[k2].onUpload(dropArray);
    const m = new CellMesh(g, material, []);
    m.matrixAutoUpdate = false;
    m.name = 'far';
    boxCull(m);
    m.userData.far = { full: idx, ranges, state: new Uint8Array(ranges.length).fill(2) };
    return m;
  }
}

// Rebuilds a far block's drawn index without the tiles shown near
// (near[k] 1), without the detail level (small buildings, parapets,
// roof plant) of tiles far off (detail[k] 0), and without the tiles
// wholly inside the fog (detail[k] 2). Returns true when something
// changed.
// low: the Low tier, which also leaves out the parapets and roof plant
// (level 2) everywhere (120k triangles).
export function compactFar(mesh, near, detail, low = false) {
  const F = mesh.userData.far;
  let dirty = false;
  const on = (R) => (near[R.tile] || detail[R.tile] === 2 || (R.lvl && !detail[R.tile]) || (low && R.lvl === 2) ? 0 : 1);
  for (let r = 0; r < F.ranges.length; r++) if (F.state[r] !== on(F.ranges[r])) { dirty = true; break; }
  if (!dirty) return false;
  const out = mesh.geometry.index.array, full = F.full, runs = mesh.isCellMesh ? mesh.runs : null;
  let n = 0;
  if (runs) runs.length = 0;
  for (let r = 0; r < F.ranges.length; r++) {
    const R = F.ranges[r];
    F.state[r] = on(R);
    if (!F.state[r]) continue;
    out.set(full.subarray(R.start, R.start + R.count), n);
    // (Drawn from the first to the last tile in the picture: boxcull.js.)
    if (runs) runs.push(n, R.count, R.box.min.x, R.box.min.y, R.box.min.z, R.box.max.x, R.box.max.y, R.box.max.z);
    n += R.count;
  }
  mesh.geometry.setDrawRange(0, n);
  if (runs) mesh.share(0, n);
  mesh.geometry.index.needsUpdate = true;
  mesh.visible = n > 0;
  return true;
}

// One building of the far level: walls (with the window pattern when
// its builder is the window one), and a roof that reads at a distance:
// a hipped roof on houses, a parapet and roof plant on flat roofs.
const FAR_PARAPET = 0.8;
// Small buildings (lower than this) are far detail: off past FAR_DETAIL.
export const FAR_SMALL_H = 9;
export const FAR_DETAIL = 750; // m from the camera to a tile's edge
// By quality tier (Low, Normal, High): Low drops the far detail sooner
// (A2: 120k triangles), where the haze already carries the block.
export const FAR_DETAIL_BY_TIER = [200, FAR_DETAIL, FAR_DETAIL];
// walls, plain: the always-drawn level; detail: parapets and roof plant.
// The caller passes detail-level builders as walls and plain for a
// small building.
export function farBuilding(walls, plain, b, wall, roof, y0, house, detail = plain) {
  const { x0, z0, x1, z1, h } = b;
  const dx = x1 - x0, dz = z1 - z0;
  if (house) {
    walls.walls(x0, z0, x1, z1, y0, h, wall, 1, 1, 0.75, 1);
    const along = dx >= dz, rh = Math.min(3.2, 0.32 * Math.min(dx, dz));
    const e = 0.35;
    if (along) {
      const mz = (z0 + z1) / 2, ia = x0 + dz / 2, ib = x1 - dz / 2;
      const ra = Math.min(ia, (x0 + x1) / 2), rb = Math.max(ib, (x0 + x1) / 2);
      plain.quad(x0 - e, h, z1 + e, x1 + e, h, z1 + e, rb, h + rh, mz, ra, h + rh, mz, roof, 0, 0.8, 0.6);
      plain.quad(x1 + e, h, z0 - e, x0 - e, h, z0 - e, ra, h + rh, mz, rb, h + rh, mz, roof, 0, 0.8, -0.6, 0, 0, 1, 1, 0.82);
      plain.tri(x1 + e, h, z1 + e, x1 + e, h, z0 - e, rb, h + rh, mz, roof, 0.6, 0.8, 0, 0, 0, 0, 0, 0, 0, 0.9);
      plain.tri(x0 - e, h, z0 - e, x0 - e, h, z1 + e, ra, h + rh, mz, roof, -0.6, 0.8, 0, 0, 0, 0, 0, 0, 0, 0.9);
    } else {
      const mx = (x0 + x1) / 2, ia = z0 + dx / 2, ib = z1 - dx / 2;
      const ra = Math.min(ia, (z0 + z1) / 2), rb = Math.max(ib, (z0 + z1) / 2);
      plain.quad(x1 + e, h, z1 + e, x1 + e, h, z0 - e, mx, h + rh, ra, mx, h + rh, rb, roof, 0.6, 0.8, 0);
      plain.quad(x0 - e, h, z0 - e, x0 - e, h, z1 + e, mx, h + rh, rb, mx, h + rh, ra, roof, -0.6, 0.8, 0, 0, 0, 1, 1, 0.82);
      plain.tri(x0 - e, h, z1 + e, x1 + e, h, z1 + e, mx, h + rh, rb, roof, 0, 0.8, 0.6, 0, 0, 0, 0, 0, 0, 0.9);
      plain.tri(x1 + e, h, z0 - e, x0 - e, h, z0 - e, mx, h + rh, ra, roof, 0, 0.8, -0.6, 0, 0, 0, 0, 0, 0, 0.9);
    }
    return;
  }
  if (h < 9 || dx < 6 || dz < 6) {
    walls.walls(x0, z0, x1, z1, y0, h, wall, 1, 1, 0.75, 1);
    plain.flat(x0, z0, x1, z1, h, roof);
    return;
  }
  // Parapet: the walls go on up past the roof, a lighter cap on top.
  const top = h + FAR_PARAPET, inset = 0.45;
  walls.walls(x0, z0, x1, z1, y0, h, wall, 1, 1, 0.75, 1);
  plain.flat(x0, z0, x1, z1, h, roof);
  detail.walls(x0, z0, x1, z1, h, top, wall, 1, 1, 1, 1.04);
  detail.ring(x0, z0, x1, z1, inset, top, shadeHexF(wall, 1.12));
  detail.innerWalls(x0 + inset, z0 + inset, x1 - inset, z1 - inset, h, top, shadeHexF(roof, 0.8), 0.7, 0.9);
  // Roof plant on bigger roofs: a lift room or cooling units.
  if (h >= 20 && dx * dz >= 400) {
    const u = ((b.vseed | 0) >>> 3) % 7;
    const w = Math.min(dx, dz) * (0.22 + u * 0.02);
    const cx = (x0 + x1) / 2 + (u - 3) * dx * 0.04, cz = (z0 + z1) / 2 - (u - 3) * dz * 0.03;
    detail.box(cx - w, cz - w * 0.7, cx + w, cz + w * 0.7, h, h + 2.6 + (u % 3), 0xb8b6b0, 0x8e8c88, 0.75, 1);
  }
}
// A downtown tower of the far level (L.tower): the near level's tiers,
// corners and crown (buildings.js towerPlan) as plain boxes. glassW:
// the tower's walls (curtain-wall glass, window kind 3, or the window
// grid), winW the podium's, plain roofs and spire, detail roof plant.
const FAR_PODIUM = [0xd8d4cc, 0xcfd2d4, 0xe2ddd2, 0xbfc4c8];
function outlineFar(B, n, y0, y1, color) {
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    B.wall(TP[2 * i], TP[2 * i + 1], TP[2 * j], TP[2 * j + 1], y0, y1, color, 0, 0, 1, 1, 0.75, 1);
  }
}
function outlineFarRoof(B, n, y, color) {
  let mx = 0, mz = 0;
  for (let i = 0; i < n; i++) { mx += TP[2 * i]; mz += TP[2 * i + 1]; }
  mx /= n; mz /= n;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    B.tri(mx, y, mz, TP[2 * i], y, TP[2 * i + 1], TP[2 * j], y, TP[2 * j + 1], color, 0, 1, 0);
  }
}
// A crown's band of light (window kind 4: lit at night in its color).
function farBand(B, n, y0, y1, k) {
  const col = CROWN_LIT[k];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = TP[2 * i], az = TP[2 * i + 1], bx = TP[2 * j], bz = TP[2 * j + 1];
    const L = Math.hypot(bx - ax, bz - az) || 1, ox = (-(bz - az) / L) * 0.15, oz = ((bx - ax) / L) * 0.15;
    B.wall(ax + ox, az + oz, bx + ox, bz + oz, y0, y1, col);
  }
}
export function farTower(glassW, winW, plain, detail, b, L, wall, roof, y0, litW = null) {
  const P = towerPlan(b, L), last = P.tiers.length - 1, c = P.crown, h = b.h;
  const lit = litW && L.lit >= 0 ? L.lit : -1;
  for (let k = 0; k <= last; k++) {
    const t = P.tiers[k];
    const x0 = b.x0 + t.i, z0 = b.z0 + t.i, x1 = b.x1 - t.i, z1 = b.z1 - t.i;
    const ya = k === 0 ? (b.foot > 0 ? Math.min(b.foot, t.y1) : y0) : t.y0;
    if (t.pod) {
      winW.walls(x0, z0, x1, z1, ya, t.y1, FAR_PODIUM[(b.vseed >>> 4) & 3], 1, 1, 0.75, 1);
      plain.flat(x0, z0, x1, z1, t.y1, 0xcfcac0);
      continue;
    }
    const n = towerOutline(x0, z0, x1, z1, k === last ? P.rc : 0, P.nseg);
    const yt = t.y1 + (k === last && c.kind === 3 ? c.h1 : 0);
    outlineFar(glassW, n, ya, yt, wall);
    outlineFarRoof(plain, n, k === last && c.kind === 3 ? t.y1 - 0.7 : t.y1, roof);
    if (lit >= 0 && k === last && (c.kind === 0 || c.kind === 3)) farBand(litW, n, yt - 3.2, yt - 0.2, lit);
  }
  const t = P.tiers[last];
  const x0 = b.x0 + t.i, z0 = b.z0 + t.i, x1 = b.x1 - t.i, z1 = b.z1 - t.i;
  if (c.kind === 1 || c.kind === 2 || c.kind === 4) {
    let kx = c.kx1, kz = c.kz1, y = h, top = h + c.h1;
    for (let s = 0; s < (c.kind === 2 ? 2 : 1); s++) {
      glassW.walls(x0 + kx, z0 + kz, x1 - kx, z1 - kz, y, top, wall, 1, 1, 0.8, 1.05);
      plain.flat(x0 + kx, z0 + kz, x1 - kx, z1 - kz, top + 0.3, roof);
      if (lit >= 0) farBand(litW, towerOutline(x0 + kx, z0 + kz, x1 - kx, z1 - kz, 0, 1), top - 3, top - 0.1, lit);
      y = top; kx = c.kx2; kz = c.kz2; top = y + c.h2;
    }
    if (c.kind === 4 && c.spire > 0) {
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, sy = h + c.h1;
      plain.box(cx - 0.6, cz - 0.6, cx + 0.6, cz + 0.6, sy, sy + 3 + c.spire, 0xe4e6e8);
    }
  } else if (c.kind === 0 && h >= 20 && P.rc === 0 && !(b.part && !L.main)) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.min(x1 - x0, z1 - z0) * 0.24;
    detail.box(cx - w, cz - w * 0.7, cx + w, cz + w * 0.7, h, h + 3.4, 0xb8b6b0, 0x8e8c88, 0.75, 1);
  }
}
function shadeHexF(hex, f) {
  const r = Math.min(255, ((hex >> 16) & 255) * f) | 0;
  const g = Math.min(255, ((hex >> 8) & 255) * f) | 0;
  const c = Math.min(255, (hex & 255) * f) | 0;
  return (r << 16) | (g << 8) | c;
}

// One tile's builders, the same set citymesh uses for the whole map,
// plus street props on their own (hidden at the middle level).
const TILE_KEYS = [
  ['asphalt', true, 8], ['ground', true, 6], ['land', true, 10], ['sidewalk', true, 4.8], ['grass', true, 10], ['wood', true, 2],
  ['paint', true, 2], ['decal', true, 1], ['ao', false, 1], ['aoCast', false, 1], ['plain', false, 1], ['detail', true, 1], ['glow', false, 1],
  ['glass', true, 1], ['brick', true, 1], ['office', true, 1], ['stucco', true, 1], ['siding', true, 1], ['corrugated', true, 1],
  ['roofing', true, 1], ['shopfront', true, 1], ['props', false, 1], ['propsDetail', true, 1], ['havana', true, 1], ['treeDetail', true, 1],
  ['sand', true, 6], ['cover', true, 4.8], ['lotSolid', false, 1], ['trim', false, 1],
];
// key: material, draw options, hidden at the middle level
function tileMeshPlan(M) {
  const ground = { receive: true }, solid = { cast: true, receive: true };
  return [
    ['asphalt', M.asphaltMat, ground], ['ground', M.groundMat, ground], ['land', M.landMat, ground], ['sidewalk', M.sidewalkMat, ground],
    ['grass', M.grassMat, ground], ['wood', M.woodMat, ground],
    ['paint', M.paintMat, { order: 1, receive: true }, true], ['decal', M.decalMat, { order: 2, receive: true }, true], ['ao', M.aoMat, { order: 3 }, true], ['aoCast', M.aoCastMat, { order: 3 }, true],
    ['plain', M.plainMat, solid], ['detail', M.detailMat, solid, true], ['glow', M.glowMat, {}, true],
    ['glass', M.glass, { ...solid, name: 'facade-glass' }], ['brick', M.brick, { ...solid, name: 'facade-brick' }],
    ['office', M.office, { ...solid, name: 'facade-office' }], ['stucco', M.stucco, { ...solid, name: 'facade-stucco' }],
    ['siding', M.siding, { ...solid, name: 'facade-siding' }], ['corrugated', M.corrugated, { ...solid, name: 'facade-corrugated' }],
    ['roofing', M.roofing, { ...solid, name: 'facade-roofing' }], ['shopfront', M.shopfront, { ...solid, name: 'facade-shopfront' }],
    // Street props cast no shadow: small, many, and gone past 170 m
    // anyway (contact shadows under the bigger ones).
    ['props', M.plainMat, { receive: true, name: 'props' }, true], ['propsDetail', M.detailMat, { receive: true, name: 'props-detail' }, true],
    ['havana', M.havana, { ...solid, name: 'facade-havana' }],
    // Trees and palms stay drawn at the middle level (no pop-in): trunks
    // and canopies go in 'plain', palm fronds here.
    ['treeDetail', M.detailMat, { ...solid, name: 'trees-detail' }],
    // Lot ground in sand and dirt (beaches, building sites).
    ['sand', M.lotSandMat, ground],
    // The land of a city with its real cover (world/cover.js): every kind of ground in one surface.
    ['cover', M.coverMat, ground],
    // Lot hedges, walls, parked cars, stacks: drawn at the middle level, no cast shadow (contact shadows under
    // them instead): the shadow map pass is the dearest part of a dense
    // street.
    ['lotSolid', M.plainMat, { receive: true, name: 'lot-solid' }],
    // Building trim (string courses, pilasters, eyebrows, plinths): no
    // cast shadow, and gone at the middle level with the props.
    ['trim', M.plainMat, { receive: true, name: 'trim' }, true],
  ];
}

export function buildRealCity(city, collision, opts = {}) {
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  // The clock the draw-time slices are budgeted by (game.js workNow); `now` stays the page's, for the stats.
  const pageWork = typeof opts.now === 'function' ? opts.now : now;
  // A test may swap in a work counter for a while (stream.setWorkClock: the smoke's 80 m/s probe measures
  // which tile is ready when, not the runner's speed; D 2026-12-22). null gives back the page's clock.
  let workNow = pageWork;
  const tStart = now();
  const group = new THREE.Group();
  group.name = 'city';
  const S = city.size;
  // Sign plates: the short forms of the street names (city.streetNames.plates).
  const sn = city.streetNames;
  const names = sn ? sn.plates || [...sn.x.slice(0, 16), ...sn.z.slice(0, 16)] : [];
  // opts.textures: a stand-in set (node timing runs have no canvas).
  // opts.fillOnly (render/tileworker.js): only the tiles' vertex arrays are
  // wanted, in a worker with no canvas and no collision world. The atlas
  // rectangles come copied from the page (opts.rects); nothing is drawn.
  const fillOnly = opts.fillOnly === true;
  const T = fillOnly ? null : opts.textures || createTextures(city.seed + 7, names);
  const M = fillOnly ? null : makeMaterials(T);
  if (M) {
    // Sand and dirt lots sit over the land: no push back (sandMat has one).
    M.lotSandMat = M.sandMat.clone();
    M.lotSandMat.polygonOffset = false;
    // One program for the lit surfaces that share their maps (citypatch.js).
    patchCityMaterials(M);
  }
  const DR = fillOnly ? opts.rects.DR : T.decals.rects, R = fillOnly ? opts.rects.R : T.details.rects;
  const timings = {};
  let tm = tStart;
  const lap = (k) => { const t = now(); timings[k] = Math.round(t - tm); tm = t; };

  // Sea placeholder (the game swaps in the animated sea).
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(9000, S * 5), Math.max(9000, S * 5)).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: new THREE.Color().setHex(COL.water, THREE.SRGBColorSpace) }),
  );
  water.position.y = -0.5;
  water.name = 'water';
  group.add(water);

  // ---- The tile grid over the city's raster bounds. ----
  const bx0 = city.bounds.x0, bz0 = city.bounds.z0;
  const NX = Math.ceil((city.bounds.x1 - bx0) / TILE), NZ = Math.ceil((city.bounds.z1 - bz0) / TILE);
  const NT = NX * NZ;
  const tileOf = (x, z) => {
    const i = Math.max(0, Math.min(NX - 1, Math.floor((x - bx0) / TILE)));
    const j = Math.max(0, Math.min(NZ - 1, Math.floor((z - bz0) / TILE)));
    return j * NX + i;
  };
  const tiles = [];
  for (let k = 0; k < NT; k++) {
    const i = k % NX, j = (k - i) / NX;
    tiles.push({
      k, x0: bx0 + i * TILE, z0: bz0 + j * TILE, x1: bx0 + (i + 1) * TILE, z1: bz0 + (j + 1) * TILE,
      buildings: [], blocks: [], nodes: [], edges: [], bulbs: [],
      group: null, small: null, shown: false, mid: false, meshes: null, sent: false, heldLeft: 0, oldGroup: null, oldMeshes: null,
    });
  }
  // Landmark buildings (world/landmarkshapes.js): each is drawn with the
  // tile its anchor is in, in place of the boxes of its footprints.
  const LM = landmarkShapesOf(city);
  // Houses (world/homes.js): the real wings, in place of their boxes.
  const HM = homesOf(city);
  for (const b of city.buildings) if (!LM.skip.has(b) && !HM.skip.has(b)) tiles[tileOf((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)].buildings.push(b);
  for (const L of LM.list) { const t = tiles[tileOf(L.x, L.z)]; (t.landmarks || (t.landmarks = [])).push(L); }
  for (const H of HM.list) { const t = tiles[tileOf(H.cx, H.cz)]; (t.homes || (t.homes = [])).push(H); }
  for (const b of city.blocks) tiles[tileOf((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)].blocks.push(b);
  for (const n of city.nodes) tiles[tileOf(n.x, n.z)].nodes.push(n);
  {
    // An edge goes to every tile one of its road pieces (or its middle) is in.
    const mark = new Int32Array(NT).fill(-1);
    for (const e of city.edges) {
      const a = city.nodes[e.a], b = city.nodes[e.b];
      const add = (x, z) => {
        const k = tileOf(x, z);
        if (mark[k] !== e.id) { mark[k] = e.id; tiles[k].edges.push(e); }
      };
      add((a.x + b.x) / 2, (a.z + b.z) / 2);
      const n = Math.max(1, Math.ceil(e.length / (ROAD_PIECE / 3)));
      for (let s = 0; s <= n; s++) add(a.x + ((b.x - a.x) * s) / n, a.z + ((b.z - a.z) * s) / n);
    }
  }
  lap('index');

  // dressLot (src/world/lots.js), or another one with the same contract
  // passed in by the caller (tests, fixtures).
  const dress = opts.dressLot || dressLot;

  // ---- Whole map, once: collision, lamps, bulbs, glows. ----
  if (collision) {
    fillCollision(city, collision);
    if (collision.landmarkLayer) collision.landmarkLayer.warm();
  }
  lap('collision');
  // The lots' solid features (fences, walls, bins, cabins, parked cars):
  // a lazy layer of the collision world, filled cell by cell by the
  // simulation's own queries as a pure function of the city, so a run is
  // the same however the tiles stream. reset() swaps it when the lot list
  // is replaced. The tiles draw from the same dressing cache.
  let lotLayer = collision ? attachLotCollision(city, collision, dress, LOT_KEEP) : null;
  lap('lotCollision');
  const glows = [];
  const groundY = makeGroundY(city);
  const Cnull = { city, collision, R, DR, glows, groundY };
  for (const k of TILE_KEYS) Cnull[k[0]] = NULL_B;
  // Mast lights on the tall towers (buildings.js adds them as it draws).
  for (const b of city.buildings) if ((b.h > 72 || (b.h >= 60 && (lookOf(city, b) || {}).lit >= 0)) && b.style !== 'house' && b.style !== 'container' && b.kind !== 'warehouse' && !LM.skip.has(b)) addBuilding(Cnull, b);
  // The landmarks' own warning lights.
  for (const L of LM.list) for (const part of L.parts) if (part.t === 'light') glows.push({ x: part.x, y: part.y, z: part.z, r: 1, g: 0.12, b: 0.08, size: 2.6 });
  // This whole-map pass keeps only the lamps, the signal bulbs and the palm
  // spots: its geometry goes nowhere (NULL_B), so the ground is asked for
  // the bulbs alone (0.41.1: the ground queries for every tree, palm and
  // lamp were about 40% of this stage once the map reached the bay).
  const { lamps, bulbs: allBulbs, palms } = addProps({ ...Cnull, groundY: () => 0, signalGroundY: groundY }, null, true);
  for (const b of allBulbs) tiles[tileOf(b.x, b.z)].bulbs.push(b);
  // Street items by tile, so a tile's prop pass looks only at its own.
  for (const t of tiles) t.lists = { props: [], furniture: [], signals: [], palms: [] };
  for (const p of city.props) tiles[tileOf(p.x, p.z)].lists.props.push(p);
  for (const f of city.furniture || []) tiles[tileOf(f.x, f.z)].lists.furniture.push(f);
  for (const sg of city.signals || []) tiles[tileOf(sg.x, sg.z)].lists.signals.push(sg);
  for (let i = 0; i < palms.length; i += 3) tiles[tileOf(palms[i], palms[i + 1])].lists.palms.push(palms[i], palms[i + 1], palms[i + 2]);
  lap('global');

  // Lots by tile (docs/REVAMP.md 6.2), worked out the first time a tile
  // needs them and again if the city's lot list is replaced.
  let lotTiles = null, lotSrc = null;
  const lotStats = { lots: 0, features: 0, tris: {} };
  function lotsOf(t) {
    if (!city.lots) return [];
    if (lotSrc !== city.lots) { lotSrc = city.lots; lotTiles = lotsByTile(city, tileOf, NT); }
    return lotTiles[t.k];
  }
  // The shared dressing cache (lots.js lotDressCache): the collision
  // layer and the tiles dress a lot once between them.
  const dressCache = lotDressCache(city, dress);
  // The beach strip's life (world/beachlife.js) by tile, worked out the first time a tile needs it.
  let beachTiles = null;
  const beachOf = (t) => {
    if (!city.beachStrip) return [];
    if (!beachTiles) beachTiles = beachByTile(city, tileOf, NT);
    return beachTiles[t.k];
  };
  const cachedDress = (c, lot) => dressCache.get(lot);
  const dressOf = () => cachedDress;

  // The narrow-gap net quads of every box drawn so far (citymesh.js
  // netRoads); the same answers as asking the ground again.
  const netCache = new Map();
  // Shadow proxies (see CAST_KEYS): on unless opts.shadowProxy is false.
  const proxies = opts.shadowProxy !== false;
  // (A worker has no materials: the plan's keys and options are all it reads.)
  const plan = tileMeshPlan(M || {});
  if (fillOnly) return { tiles, tileOf, fillTile, packTile, lotsOf, dressCache, NX, NZ };

  // ---- Far blocks: the whole map, coarse. ----
  // 1 where a tile is shown near (its far copy is left out).
  const nearMask = new Uint8Array(NT);
  // 1 where a tile's far copy shows its detail level (FAR_DETAIL).
  const farDetail = new Uint8Array(NT);
  let farChanged = false, farLow = false;
  const farMeshes = [];
  const farMat = makeFarMaterial();
  M.farMat = farMat;
  const farRoot = new THREE.Group();
  farRoot.name = 'far';
  group.add(farRoot);
  // Built at start, and again when the city's lots change (dev scripts).
  function buildFar() {
    for (const m of farMeshes) { farRoot.remove(m); m.geometry.dispose(); }
    farMeshes.length = 0;
    const G = city.landGrid, s = 4;
    const SX = Math.ceil(NX / SUPER), SZ = Math.ceil(NZ / SUPER);
    const supers = [];
    for (let k = 0; k < SX * SZ; k++) supers.push(new FarChunks());
    const plain = new MeshBuilder(false), win = new MeshBuilder(false), small = new MeshBuilder(false);
    const plainD = new MeshBuilder(false), winD = new MeshBuilder(false), smallD = new MeshBuilder(false);
    const plainP = new MeshBuilder(false), curt = new MeshBuilder(false), lit = new MeshBuilder(false);
    const all = [plain, win, small, plainD, winD, smallD, plainP, curt, lit];
    const one = { at: () => plain };
    const LB = { land: one, ground: one, sidewalk: one };
    const nI = Math.floor((G.w - 1) / s), nJ = Math.floor((G.h - 1) / s);
    const coarse = (v, o) => Math.ceil(((v - o) / G.cell - 0.5) / s);
    for (const t of tiles) {
      for (const mb of all) mb.reset();
      // Land, one coarse cell over each side (the near tiles cover it).
      const i0 = Math.max(0, coarse(t.x0, G.x0) - 1), i1 = Math.min(nI, coarse(t.x1, G.x0) + 1);
      const j0 = Math.max(0, coarse(t.z0, G.z0) - 1), j1 = Math.min(nJ, coarse(t.z1, G.z0) + 1);
      if (i1 > i0 && j1 > j0) realLand(city, LB, i0, i1, j0, j1, s, FAR_LAND_Y, false);
      // Roads: one strip per piece.
      for (const e of t.edges) {
        const a = city.nodes[e.a], b = city.nodes[e.b];
        const n = Math.max(1, Math.round(e.length / ROAD_PIECE));
        const half = e.width / 2, rx = -e.uz * half, rz = e.ux * half;
        // The strip's middle `off` right of the node line (docs/MAP.md).
        const ox = -e.uz * (e.off || 0), oz = e.ux * (e.off || 0);
        for (let q = 0; q < n; q++) {
          const x0 = a.x + ox + ((b.x - a.x) * q) / n, z0 = a.z + oz + ((b.z - a.z) * q) / n;
          const x1 = a.x + ox + ((b.x - a.x) * (q + 1)) / n, z1 = a.z + oz + ((b.z - a.z) * (q + 1)) / n;
          if (tileOf((x0 + x1) / 2, (z0 + z1) / 2) !== t.k) continue;
          orientedQuad(plain, x0 + rx, z0 + rz, x1 + rx, z1 + rz, x1 - rx, z1 - rz, x0 - rx, z0 - rz, FAR_ROAD_Y, 0x55585d);
        }
      }
      // Runway, aprons and piers.
      for (const r of city.surfaces || []) {
        if (tileOf((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2) === t.k) plain.flat(r.x0, r.z0, r.x1, r.z1, FAR_ROAD_Y, r.type === 'runway' ? COL.runway : COL.apron);
      }
      for (const r of city.piers || []) {
        if (tileOf((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2) === t.k) plain.box(r.x0, r.z0, r.x1, r.z1, -0.25, 0.1, 0x8a6b48, 0xb89a72);
      }
      // Buildings: one box each.
      for (const b of t.buildings) {
        const L = lookOf(city, b);
        const st = L ? L.style : b.style;
        const FR = city.frontBoxes ? city.frontBoxes.get(b) : null; // behind a street front: its colors
        const wall = FR && FR.recipe ? shade(FR.recipe.body, 0.9) : L ? (st === 'glass' ? shade(L.tint, 0.9) : shade(L.wall, 0.9)) : b.style === 'glass' ? shade(b.tint, 0.95) : b.style === 'container' ? b.color : shade(b.color, 0.92);
        const roof = L ? (st === 'house' || L.tile ? L.roof : shade(L.roof, 0.85)) : b.style === 'house' ? 0x9a6a58 : shade(b.color, 0.78);
        const house = st === 'house';
        const lo = b.h < FAR_SMALL_H;
        const smallW = WINDOW_STYLES.has(st) ? b.h <= 12 && st !== 'glass' && st !== 'office' : house;
        if (L && L.tower && !FR) {
          farTower(st === 'glass' ? curt : win, win, plain, plainP, b, L, wall, roof, FAR_LAND_Y, lit);
          continue;
        }
        const walls = WINDOW_STYLES.has(st) || house ? (smallW ? (lo ? smallD : small) : lo ? winD : win) : lo ? plainD : plain;
        farBuilding(walls, lo ? plainD : plain, b, wall, roof, FAR_LAND_Y, house, plainP);
      }
      if (t.landmarks) for (const L of t.landmarks) drawLandmarkFar(plain, win, L, FAR_LAND_Y);
      if (t.homes) for (const H of t.homes) drawHomeFar(smallD, plainD, city, H, FAR_LAND_Y);
      const sk = Math.floor((t.k % NX) / SUPER) + Math.floor(Math.floor(t.k / NX) / SUPER) * SX;
      supers[sk].push(plain, t.k, 0);
      supers[sk].push(win, t.k, 1);
      supers[sk].push(small, t.k, 2);
      supers[sk].push(plainD, t.k, 0, 1);
      supers[sk].push(winD, t.k, 1, 1);
      supers[sk].push(smallD, t.k, 2, 1);
      supers[sk].push(plainP, t.k, 0, 2);
      supers[sk].push(curt, t.k, 3);
      supers[sk].push(lit, t.k, 4);
    }
    for (const mb of all) mb.release();
    for (const sc of supers) {
      const m = sc.build(farMat);
      if (m) { farRoot.add(m); farMeshes.push(m); }
    }
    for (const m of farMeshes) compactFar(m, nearMask, farDetail, farLow);
  }
  buildFar();
  lap('far');

  // ---- Traffic-light lamps: one instanced mesh holding the bulbs of the
  // near tiles only (graphics.js colors them; `version` tells it the
  // list changed). ----
  const CAP = 4096;
  const sigGeo = new THREE.CircleGeometry(0.115, 6).rotateY(Math.PI / 2);
  const signalMesh = new THREE.InstancedMesh(sigGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), CAP);
  signalMesh.count = 0;
  signalMesh.matrixAutoUpdate = false;
  signalMesh.name = 'signal-lamps';
  {
    const dark = new THREE.Color(0.02, 0.02, 0.02);
    for (let i = 0; i < CAP; i++) signalMesh.setColorAt(i, dark);
    signalMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    signalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  group.add(signalMesh);
  const signals = { mesh: signalMesh, bulbs: [], cap: CAP, version: 0 };
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), p4 = new THREE.Vector3(), s4 = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  function refillBulbs() {
    const list = signals.bulbs;
    list.length = 0;
    for (const t of tiles) {
      // (Not the middle level: a 23 cm lamp past 170 m is under a pixel.)
      if (!t.shown || t.mid) continue;
      for (const b of t.bulbs) {
        if (list.length >= CAP) break;
        p4.set(b.x, b.y, b.z);
        q4.setFromAxisAngle(up, -b.face);
        m4.compose(p4, q4, s4);
        signalMesh.setMatrixAt(list.length, m4);
        list.push(b);
      }
    }
    signalMesh.count = list.length;
    // (Only the slots in use go to the GPU, not all CAP of them.)
    signalMesh.instanceMatrix.clearUpdateRanges();
    signalMesh.instanceMatrix.addUpdateRange(0, Math.max(1, list.length) * 16);
    signalMesh.instanceMatrix.needsUpdate = true;
    signalMesh.computeBoundingSphere();
    signals.version++;
  }

  // ---- Windsock: its own mesh so it can swing with the wind. ----
  let windsock = null;
  const ws = city.landmarks && city.landmarks.windsock;
  if (ws) {
    // In the detail material (two-sided; the atlas's white cell, its color
    // in the vertices): no program of its own.
    const g = new THREE.CylinderGeometry(0.42, 0.14, 3.2, 8, 1, true).rotateZ(Math.PI / 2).translate(1.7, 0, 0);
    const n = g.attributes.position.count, W = R.white || { u0: 0, u1: 0, v0: 0, v1: 0 };
    const col = new THREE.Color().setHex(0xf06a20, THREE.SRGBColorSpace);
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => col.toArray()[i % 3]), 3));
    for (let i = 0; i < n; i++) g.attributes.uv.setXY(i, (W.u0 + W.u1) / 2, (W.v0 + W.v1) / 2);
    windsock = new THREE.Mesh(g, M.detailMat);
    windsock.position.set(ws.x, 5.9, ws.z);
    windsock.castShadow = true;
    windsock.name = 'windsock';
    group.add(windsock);
  }

  // ---- The horizon off the beach strip (render/beachmesh.js): sailboats
  // and cruise ships far out, one mesh in the plain material. ----
  if (city.beachStrip) {
    const hz = buildHorizon(horizonLife(city), M.plainMat);
    if (hz) group.add(hz);
  }

  // ---- Trees: one batch for every near tile (treebatch.js). A renderer
  // without multi-draw gets them stamped into the tiles instead
  // (setTreeBatch(false), graphics.js). ----
  let trees = null;
  if (city.map === 'miami' && R && R.frond && R.white && opts.treeBatch !== false) {
    trees = createTreeBatch(treeSpecies(city, R, rectColor(T.details && T.details.map, R.frond)), treeMaterial(M.detailMat));
    group.add(trees.mesh);
  }

  // ---- Near tiles. ----
  const tiered = [];
  const ud = {
    water, materials: M,
    glowMats: [M.glass, M.brick, M.office, M.stucco, M.havana, M.shopfront, M.detailMat, farMat],
    wet: M.wet, lamps, glows, signals, windsock, tiered, textures: T, buildMs: 0, timings,
  };

  // One tile, built a slice at a time: yields between pieces of work,
  // at the first break point after SLICE_MS of work.
  // sliced false (a flush: the start's tiles, built whole in a stage of
  // their own): no clock at all, the ground asked straight (0.13.9: the
  // clock reads of the slices were a tenth of the start tiles' cost).
  // The first half of a tile: its builders filled from the map (nothing
  // of three.js; a worker runs it too, render/tileworker.js). batch: trees
  // go to the tree batch's numbers; late(): see netLate, asked as the work
  // goes on. Returns the
  // builders, the trees' numbers and the triangle counts.
  function* fillTile(t, sliced, batch, late) {
    let ts = workNow();
    const over = sliced ? () => workNow() - ts > SLICE_MS : NEVER;
    const sub = sliced ? over : null;
    const B = {};
    for (const [key, uv, scale] of TILE_KEYS) B[key] = QUARTERED.has(key) ? new QuarterBuilder(t, uv, scale) : new ChunkedBuilder(1e7, 1, uv, scale);
    const own = (x, z) => tileOf(x, z) === t.k;
    const C = { city, collision: null, ...B, R, DR, glows: [], groundY };
    // Trees go to the batch (TREE_STRIDE numbers each) when there is one.
    const treeData = [];
    const treeSink = batch ? (sp, x, y, z, rot, sx, sy, sz, sh) => { treeData.push(sp, x, y, z, rot, sx, sy, sz, sh); } : null;
    const G = city.landGrid;
    const di = (v, o) => Math.max(0, Math.min(G.w - 1, Math.ceil((v - o) / G.cell - 0.5)));
    const dj = (v, o) => Math.max(0, Math.min(G.h - 1, Math.ceil((v - o) / G.cell - 0.5)));
    const i0 = di(t.x0, G.x0), i1 = di(t.x1, G.x0), j0 = dj(t.z0, G.z0), j1 = dj(t.z1, G.z0);
    // Lot cells of this tile (the lot grid shares the land raster).
    const ci = (v, o, n) => Math.max(0, Math.min(n, Math.round((v - o) / G.cell)));
    const li0 = ci(t.x0, G.x0, G.w), li1 = ci(t.x1, G.x0, G.w), lj0 = ci(t.z0, G.z0, G.h), lj1 = ci(t.z1, G.z0, G.h);
    for (let j = j0; j < j1; j += 2) {
      realLand(city, B, i0, i1, j, Math.min(j1, j + 2));
      if (over()) { yield 'land'; ts = workNow(); }
    }
    // (Ground in bands of LOT_ROWS rows, so its quads merge down z too;
    // cheap: no queries, a few hundred cells a band.)
    for (let j = lj0; j < lj1; j += LOT_ROWS) {
      lotGround(city, B, li0, li1, j, Math.min(lj1, j + LOT_ROWS));
      lotFringe(city, B, li0, li1, j, Math.min(lj1, j + LOT_ROWS));
      if (over()) { yield 'lotGround'; ts = workNow(); }
    }
    for (let j = lj0; j < lj1; j += 3) {
      lotEdges(city, B, li0, li1, j, Math.min(lj1, j + 3));
      if (over()) { yield 'lotGround'; ts = workNow(); }
    }
    // One junction a piece (a fan or mall junction alone was up to 20 ms
    // at 1x; three of them in one piece made the worst tile slice).
    // (A junction stops inside itself too: a corner's ground ask where
    // the narrow-gap net is not known yet was up to 100 ms at 4x.)
    for (let a = 0; a < t.nodes.length; a++) {
      for (const step of realJunctionJob(city, B, t.nodes[a], own, sub)) { yield step; ts = workNow(); }
      if (over()) { yield 'junction'; ts = workNow(); }
    }
    for (let a = 0; a < t.edges.length; a++) {
      for (const step of realEdgeJob(city, B, t.edges[a], own, sub, DR)) { yield step; ts = workNow(); }
      if (over()) { yield 'edge'; ts = workNow(); }
    }
    // The narrow-gap net as asphalt, in boxes of NET_BOX m (a slice each).
    // Its flood is most of a tile's time on a slow phone (Android matrix
    // 0.58.14: about 90% of a tile ahead at 80 m/s, which arrived after the
    // car). While the road under or just ahead of the car is not built
    // (netLate), the tile goes without it and is drawn again, with it, once
    // the streamer has nothing new to build: slivers of lot ground for a
    // while instead of a hole in the street.
    if (city.roadGeo) {
      nets: for (let z = t.z0; z < t.z1; z += NET_BOX) {
        for (let x = t.x0; x < t.x1; x += NET_BOX) {
          if (sliced && late() && !netCache.has(x + ',' + z + ',' + Math.min(t.x1, x + NET_BOX) + ',' + Math.min(t.z1, z + NET_BOX) + ',2')) { t.netLater = true; break nets; }
          // The flat and the raised net in slices of their own; the quads
          // are kept (netCache), so a tile drawn again does not flood again.
          for (let kind = 1; kind <= 2; kind++) {
            // (The flood itself stops and goes on inside a box: a dense
            // box was 30 to 50 ms at 4x in one piece.)
            for (const _ of netRoadsJob(city, B, x, z, Math.min(t.x1, x + NET_BOX), Math.min(t.z1, z + NET_BOX), kind, netCache, sub)) { yield 'net'; ts = workNow(); }
            if (over()) { yield 'net'; ts = workNow(); }
          }
        }
      }
    }
    // Block middles only where there is no lot ground (the island): on the real map the lots draw the
    // ground, and a second layer hid bay lines and fought with lot features.
    if (!city.lots) for (const b of t.blocks) addBlock(B, b, DR, groundY, false);
    if (over()) { yield 'roads'; ts = workNow(); }
    addSurfaces(city, B, DR, own);
    // Pools on the ground, from the map (city.pools).
    if (city.pools) {
      for (let k = 0; k < city.pools.length; k++) {
        const q = city.pools[k];
        if (!q.roof && own((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2)) groundPool(C, q);
      }
    }
    if (over()) { yield 'roads'; ts = workNow(); }
    for (let n = 0; n < t.buildings.length; n++) {
      addBuilding(C, t.buildings[n]);
      if (over()) { yield 'buildings'; ts = workNow(); }
    }
    if (t.landmarks) {
      for (const L of t.landmarks) {
        drawLandmark(C, L);
        if (over()) { yield 'buildings'; ts = workNow(); }
      }
    }
    if (t.homes) {
      for (const H of t.homes) {
        drawHome(C, H);
        if (over()) { yield 'buildings'; ts = workNow(); }
      }
    }
    yield 'buildings';
    ts = workNow();
    // Street props: the one-off pieces first, then the tile's items in
    // pieces of PROP_PIECE.
    const PC = { ...C, plain: B.props, detail: B.propsDetail, trees: B.plain, treesDetail: B.treeDetail, treeSink };
    const TL = t.lists;
    addProps(PC, own, false, { props: [], furniture: [], signals: [], palms: [] });
    if (over()) { yield 'props'; ts = workNow(); }
    const nItems = Math.max(TL.props.length, TL.furniture.length, TL.signals.length, TL.palms.length / 3);
    for (let a = 0; a < nItems; a += PROP_PIECE) {
      const e = a + PROP_PIECE;
      addProps(PC, own, false, { props: TL.props.slice(a, e), furniture: TL.furniture.slice(a, e), signals: TL.signals.slice(a, e), palms: TL.palms.slice(a * 3, e * 3), extras: false });
      if (over()) { yield 'props'; ts = workNow(); }
    }
    // Lot dressing: solids and trees stay drawn at the middle level,
    // small things (bins, paint, fences, towels) hide with the props.
    // Meshes only: the collision shapes are the lazy lot layer's.
    const LC = {
      city, R, DR, groundY, lotStats,
      props: B.props, solid: B.lotSolid, detail: B.propsDetail, paint: B.paint, sidewalk: B.sidewalk, ao: B.ao, glow: B.glow,
      plain: B.props, trees: B.plain, treesDetail: B.treeDetail, treeSink,
    };
    const idxOf = (k) => { let n = 0; for (const mb of B[k].map.values()) n += mb.ni; return n; };
    const before = {};
    for (const [k] of TILE_KEYS) before[k] = idxOf(k);
    for (const step of lotJob(LC, lotsOf(t), dressOf(), over)) { yield step; ts = workNow(); }
    // The open sand's life (dune line, umbrella rows, courts, kites, buoys): drawing only, no shapes.
    const bt = beachOf(t);
    for (let i = 0; i < bt.length; i++) {
      drawBeachItem(LC, bt[i]);
      if ((i & 31) === 31 && over()) { yield 'lots'; ts = workNow(); }
    }
    // Warm-up: the lazy lot collision cells under this tile's lots, filled
    // now from the features just dressed (cached), so a step seldom has to.
    // The simulation answers the same with or without it.
    // (In pieces: one lot's shapes at a time, a big lot whole was a long slice.)
    if (lotLayer) {
      for (const lot of lotsOf(t)) {
        if (lotLayer.prepareJob) for (const _ of lotLayer.prepareJob(lot.x0, lot.z0, lot.x1, lot.z1, over)) { yield 'lots'; ts = workNow(); }
        else lotLayer.prepare(lot.x0, lot.z0, lot.x1, lot.z1);
        if (over()) { yield 'lots'; ts = workNow(); }
      }
    }
    // Triangles the lots added, by builder (perf.mjs reports them).
    for (const [k] of TILE_KEYS) {
      const d = (idxOf(k) - before[k]) / 3;
      if (d) lotStats.tris[k] = (lotStats.tris[k] || 0) + d;
    }
    const tileTris = {};
    for (const [k] of TILE_KEYS) tileTris[k] = idxOf(k) / 3;
    t.tris = tileTris;
    return { B, treeData, tris: tileTris };
  }
  // The second half: the builders copied into arrays of the exact size, one
  // pack a mesh (packParts), each handed to emit as it is ready:
  // { pack, plan (the plan row; -1: a shadow proxy), key, small }.
  // Still nothing of three.js.
  function* packTile(B, sliced, emit) {
    let ts = workNow();
    const over = sliced ? () => workNow() - ts > SLICE_MS : NEVER;
    // Shadow proxies first (they read the casters' builders, which the
    // drawn meshes then take and release).
    if (proxies) {
      for (let q = 0; q < 4; q++) {
        const tiersQ = [[], [], [], []];
        for (const key of CAST_KEYS) {
          const pq = partsOf(B[key], [q]);
          for (let k = 0; k < TIER_PARTS; k++) tiersQ[k].push(...pq[k]);
        }
        const holder = [];
        for (const step of packParts(tiersQ, false, over, holder, true)) { yield step; ts = workNow(); }
        if (holder[0]) emit({ pack: holder[0], plan: -1, key: 'shadow-proxy', small: false });
      }
    }
    for (let ix = 0; ix < plan.length; ix++) {
      const key = plan[ix][0], isSmall = plan[ix][3];
      if (proxies && MERGED.has(key)) continue;
      const one = ONE_MESH.has(key);
      const extra = proxies ? MERGE_INTO[key] || [] : [];
      const split = SPLIT.has(key) && B[key].subs ? 1 : 0; // (sub -1: every quarter's share on Low, in one mesh)
      for (let sub = -split; sub < (one ? 1 : B[key].subs || 1); sub++) {
        const holder = [];
        const subs = one || sub < 0 ? [0, 1, 2, 3] : [sub];
        const parts = partsOf(B[key], subs);
        for (const e of extra) {
          const pe = partsOf(B[e], B[e].subs ? subs : [0]);
          // Building trim (cornices, sills, roof edges) is Normal detail:
          // the Low tier's draw range ends before it (A2: 120k triangles).
          const up = e === 'trim' ? 1 : 0;
          for (let k = 0; k < TIER_PARTS; k++) parts[k === 3 ? k : Math.max(k, up)].push(...pe[k]);
        }
        if (split) for (let k = 0; k < TIER_PARTS; k++) if ((k === 0 || k === LOW_ONLY) !== sub < 0) parts[k] = [];
        for (const step of packParts(parts, B[key].withUv, over, holder, false)) { yield step; ts = workNow(); }
        if (holder[0]) emit({ pack: holder[0], plan: ix, key, small: !!isSmall });
      }
      for (const k of [key, ...extra]) {
        for (const p of B[k].map.values()) if (!p.count) p.release();
        B[k] = null;
      }
      if (over()) { yield 'mesh'; ts = workNow(); }
    }
  }
  // The mesh of one pack (the page only).
  function meshOf(d) {
    if (d.plan < 0) {
      const m = meshOfPack(d.pack, proxyMat, { cast: true, name: 'shadow-proxy' });
      m.layers.set(SHADOW_LAYER);
      return m;
    }
    const row = plan[d.plan], key = row[0];
    const m = meshOfPack(d.pack, row[1], proxies && CAST_KEYS.includes(key) ? { ...row[2], cast: false } : row[2]);
    m.userData.key = key; // (scripts/perf-views.mjs --breakdown)
    // Low tier building shadows reach past the tile's own buildings (castshade.js).
    if (key === 'aoCast' && m.geometry.boundingSphere) m.geometry.boundingSphere.radius += CAST_REACH;
    if (key === 'aoCast' && m.isCellMesh) m.grow(CAST_REACH);
    return boxCull(m, key === 'aoCast' ? CAST_REACH : 0);
  }
  // One tile, built a slice at a time (see above). A tile a worker has
  // filled and packed already (prefilled, tilefetch below) only has its
  // meshes made here.
  function* tileJob(t, sliced = true) {
    let ts = workNow();
    const over = sliced ? () => workNow() - ts > SLICE_MS : NEVER;
    const batch = trees;
    const g = new THREE.Group();
    g.name = 'tile';
    const small = [], meshes = [];
    const put = (m, isSmall) => {
      g.add(m);
      meshes.push(m);
      if (isSmall) small.push(m);
      if (m.userData.tierRanges) {
        setTierRange(m, ud.tier ?? 1);
        tiered.push(m);
      }
    };
    const pre = takePrefill(t, !!batch);
    let treeData;
    if (pre) {
      t.tris = pre.tris;
      treeData = pre.trees;
      // The lots the worker dressed for this tile: the collision warm-up
      // below (and the lot layer later) reads them from the shared cache.
      if (pre.lots) for (let i = 0; i < pre.lots.length; i += 2) dressCache.adopt(pre.lots[i], pre.lots[i + 1]);
      for (let i = 0; i < pre.packs.length; i++) {
        put(meshOf(pre.packs[i]), pre.packs[i].small);
        if (over()) { yield 'mesh'; ts = workNow(); }
      }
      // (The lot collision warm-up of fillTile, which the worker cannot do,
      // comes after the tile is in, a slice a frame: warmStep.)
      if (lotLayer && sliced) warmQueue.push(t.k);
      else if (lotLayer) for (const _ of warmLots(t, NEVER)) { /* whole */ }
    } else {
      const filled = yield* fillTile(t, sliced, !!batch, isNetLate);
      treeData = Float32Array.from(filled.treeData);
      yield* packTile(filled.B, sliced, (d) => put(meshOf(d), d.small));
      ts = workNow();
    }
    // A rebuild (a prop broke or stood again): the old meshes go only now,
    // so the tile never shows a gap while the new one is made.
    // A shown tile's old meshes stay until the new ones have had their
    // staged first draw (REVEAL; dropOld): all at once they were 2.3 to
    // 3.6 MB in 80 to 120 buffers in one frame, right where the player is.
    const was = t.group ? t.shown : false;
    dropOld(t);
    if (t.group) {
      if (was && sliced) { t.oldGroup = t.group; t.oldMeshes = t.meshes; } else {
        t.oldGroup = t.group; t.oldMeshes = t.meshes;
        dropOld(t);
      }
    }
    if (batch && batch === trees) batch.addTile(t.k, treeData, treeData.length / TREE_STRIDE, t.x0, t.z0, TILE, was);
    else if (trees) trees.removeTile(t.k);
    t.group = g;
    t.small = small;
    t.meshes = meshes;
    t.sent = false;
    t.trees = meshes.filter((m) => m.name === 'trees-detail');
    t.treeOn = null;
    t.props = meshes.filter((m) => m.name === 'props');
    t.propsOn = null;
    t.mid = false;
    g.visible = was;
    // Static: world matrices worked out once here, never per frame (the
    // city group is left out of the scene's matrix walk, see freezeStatic).
    g.matrixAutoUpdate = false;
    group.add(g);
    g.updateMatrixWorld(true);
  }

  // The meshes a rebuilt tile had before go (the new ones are in).
  function dropOld(t) {
    if (!t.oldGroup) return;
    group.remove(t.oldGroup);
    for (const m of t.oldMeshes) {
      m.geometry.dispose();
      const i = tiered.indexOf(m);
      if (i >= 0) tiered.splice(i, 1);
    }
    t.oldGroup = t.oldMeshes = null;
  }
  function dropTile(t) {
    if (!t.group) return;
    dropOld(t);
    group.remove(t.group);
    for (const m of t.meshes) {
      m.geometry.dispose();
      const i = tiered.indexOf(m);
      if (i >= 0) tiered.splice(i, 1);
    }
    t.group = t.small = t.meshes = t.trees = t.props = null;
    t.sent = false;
    if (trees) trees.removeTile(t.k);
    if (t.shown) {
      t.shown = false;
      nearMask[t.k] = 0;
      for (const m of farMeshes) compactFar(m, nearMask, farDetail, farLow);
    }
  }

  // ---- The streamer: called every drawn frame with the camera. ----
  let job = null, jobTile = null, jobUrgent = false;
  // ---- Tiles filled ahead by a worker (opts.tileFetch, render/tilefetch.js).
  // The worker has the same map and runs fillTile and packTile for a tile
  // that will be wanted soon; tileJob then only makes its meshes. The page
  // builds a tile itself, as ever, when it is wanted before the worker has
  // it, when a prop on it ever broke (the worker's map knows nothing of
  // that: touched), for a tile drawn again, in a flush, and wherever there
  // is no worker (node tests, fixed-work runs, small phones). Same arrays
  // either way (test/tilefill.test.js). ----
  let fetcher = opts.tileFetch || null;
  if (fetcher) fetcher.rects(R, DR, { shadowProxy: proxies });
  const prefilled = new Map(), asked = new Map();
  const touched = new Uint8Array(NT);
  // Tiles kept ready, asked for at once, and updates a wanted tile waits for the worker.
  const PREFILL_KEEP = 4, ASK_MAX = 2, ASK_WAIT = 240;
  let askTick = 0;
  function takePrefill(t, batch) {
    if (t.group) return null;
    const p = prefilled.get(t.k);
    if (!p) return null;
    prefilled.delete(t.k);
    if (p.batch !== batch || touched[t.k]) return null;
    stats.workerUsed++;
    return p;
  }
  function askTile(t) {
    if (!t || !fetcher || asked.size >= ASK_MAX || touched[t.k] || t.group || asked.has(t.k) || prefilled.has(t.k) || stale[t.k] || t === jobTile || t === parkedTile || !fetcher.ready()) return;
    const k = t.k;
    asked.set(k, askTick);
    stats.workerAsked++;
    fetcher.ask(k, !!trees, (res) => {
      asked.delete(k);
      if (!res || !fetcher || touched[k] || tiles[k].group || tiles[k] === jobTile || tiles[k] === parkedTile) return;
      prefilled.set(k, res);
      if (prefilled.size > PREFILL_KEEP) prefilled.delete(prefilled.keys().next().value);
    });
  }
  // The lot collision warm-up of the tiles the worker filled (see tileJob):
  // WARM_MS of it in an update that built nothing else, nearest asked first.
  const warmQueue = [];
  const WARM_MS = 0.9;
  let warming = null;
  function* warmLots(t, over) {
    for (const lot of lotsOf(t)) {
      if (lotLayer.prepareJob) yield* lotLayer.prepareJob(lot.x0, lot.z0, lot.x1, lot.z1, over);
      else lotLayer.prepare(lot.x0, lot.z0, lot.x1, lot.z1);
      if (over()) yield 'lots';
    }
  }
  function warmStep(all) {
    const t0 = workNow();
    const over = all ? NEVER : () => workNow() - t0 > WARM_MS;
    while (warming || warmQueue.length) {
      if (!warming) {
        const t = tiles[warmQueue.shift()];
        if (!t.group || !lotLayer) continue;
        warming = warmLots(t, over);
      }
      if (warming.next().done) warming = null;
      if (over()) return;
    }
  }
  function touchTile(k) {
    touched[k] = 1;
    prefilled.delete(k);
  }
  // A new tile half built that is set aside while the street under or just
  // ahead of the car is built first (update): its work is kept and goes on
  // when the tile is chosen again.
  let parked = null, parkedTile = null;
  // Tiles to draw again (a street or lot prop broke or stood again; props.js
  // and lotmesh.js leave a broken one out), and the breaks not yet back.
  const stale = new Uint8Array(NT);
  // The road under or just ahead of the car is not built yet (see tileJob).
  let netLate = false;
  const isNetLate = () => netLate;
  const brokenAt = [];
  // A shown tile stale from a break goes before every new tile (QA report
  // 0.48.2, PJ-REG-03): new tiles kept coming first while the street
  // streamed in, so a sheared lamp stood drawn for seconds while the car
  // drove through it. stale 2: such a tile.
  const URGENT = 2;
  const LOT_SLACK = 2;
  // The staged first draw (REVEAL). `held` lists the meshes of shown tiles
  // that have not been drawn yet. One that should be drawn now and does
  // not fit the frame's allowance waits on no layer (so neither the view
  // nor the sun's shadow pass draws it), its own mask kept in
  // userData.heldMask (-1: not waiting); `revealing` lists the tiles that
  // are shown but still on the far level.
  const held = [], revealing = [];
  function meshBytes(m) {
    const g = m.geometry;
    let n = g.index && g.index.array ? g.index.array.byteLength : 0;
    for (const k in g.attributes) { const a = g.attributes[k].array; if (a) n += a.byteLength; }
    return n;
  }
  // The tile is shown from now on: the first time, its meshes go on the
  // list (the small parts and props quarters stay on it until the camera
  // is near enough for them to be drawn).
  function showTile(t) {
    if (!t.sent) {
      t.sent = true;
      for (let i = 0; i < t.meshes.length; i++) {
        const m = t.meshes[i];
        m.userData.heldMask = -1;
        m.userData.heldBytes = meshBytes(m);
        m.userData.heldIn = t;
        m.userData.heldOf = t.meshes;
        held.push(m);
      }
    }
    if (revealing.indexOf(t) < 0) revealing.push(t);
  }
  // Lets the listed meshes that should be drawn now be drawn, within the
  // frame's allowance (all: every one). Returns true when a tile left the
  // far level.
  function revealStep(all) {
    if (!revealing.length && !held.length) return false;
    for (let i = 0; i < revealing.length; i++) revealing[i].heldLeft = 0;
    let bytes = 0, n = 0;
    for (let i = 0; i < held.length;) {
      const m = held[i], t = m.userData.heldIn, u = m.userData;
      let out = t.meshes !== u.heldOf; // the tile was dropped or built again
      if (!out && t.shown && m.visible) {
        if (all || n === 0 || (n < REVEAL.meshes && bytes + u.heldBytes <= REVEAL.bytes)) {
          bytes += u.heldBytes;
          n++;
          out = true;
        } else {
          if (u.heldMask === -1) { u.heldMask = m.layers.mask; m.layers.mask = 0; }
          t.heldLeft++;
        }
      }
      if (out) {
        if (u.heldMask !== -1) { m.layers.mask = u.heldMask; u.heldMask = -1; }
        u.heldIn = u.heldOf = null;
        held[i] = held[held.length - 1];
        held.pop();
      } else i++;
    }
    stats.revealBytes = bytes;
    if (!all && bytes > stats.revealMaxBytes) stats.revealMaxBytes = bytes;
    if (!all && n > stats.revealMaxMeshes) stats.revealMaxMeshes = n;
    let done = false;
    for (let i = revealing.length - 1; i >= 0; i--) {
      const t = revealing[i];
      if (t.group && t.shown && t.heldLeft > 0) continue;
      dropOld(t);
      if (t.group && t.shown && !nearMask[t.k]) { nearMask[t.k] = 1; done = true; }
      revealing[i] = revealing[revealing.length - 1];
      revealing.pop();
    }
    return done;
  }
  // A smashed beach item is drawn by the tile of its anchor on land (beachByTile), which can be
  // another tile than the one it stands on: that one is drawn again too.
  let beachAnchor = null;
  function beachTileAt(x, z) {
    if (!city.beachStrip) return -1;
    if (!beachAnchor) {
      beachAnchor = new Map();
      for (const it of beachLife(city)) if (BEACH_SMASH[it.k]) beachAnchor.set(Math.round(it.x) * 100003 + Math.round(it.z), tileOf(it.ax, it.az));
    }
    const rx = Math.round(x), rz = Math.round(z);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const k = beachAnchor.get((rx + dx) * 100003 + rz + dz);
      if (k !== undefined) return k;
    }
    return -1;
  }
  // Marks tile kb to be drawn again now (once per break), unless it is k.
  function breakTile(x, z, k, kb) {
    if (kb < 0 || kb >= NT || kb === k) return;
    touchTile(kb);
    for (let i = brokenAt.length - 1; i >= 0 && brokenAt[i].x === x && brokenAt[i].z === z; i--) if (brokenAt[i].k === kb) return;
    if (tiles[kb].group) stale[kb] = URGENT;
    brokenAt.push({ x, z, k: kb });
  }
  function propBreak(x, z) {
    const k = tileOf(x, z);
    if (k < 0 || k >= NT) return;
    touchTile(k);
    if (tiles[k].group) stale[k] = URGENT;
    brokenAt.push({ x, z, k });
    parked = parkedTile = null; // (half built with the prop standing)
    breakTile(x, z, k, beachTileAt(x, z));
    // A lot's features are drawn by the tile of the lot's middle
    // (lotsByTile), which for a big lot (the beach park along Ocean Drive)
    // is often another tile than the one the lamp stands on: that tile is
    // drawn again too, or the hit lamp stood there until the tile streamed
    // out (owner, 2026-12-13). A few meters of slack: features on the edge.
    const lots = city.lots || [];
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (!L || L.type === 'verge' || L.type === 'airfield') continue;
      if (x < L.x0 - LOT_SLACK || x > L.x1 + LOT_SLACK || z < L.z0 - LOT_SLACK || z > L.z1 + LOT_SLACK) continue;
      breakTile(x, z, k, tileOf((L.x0 + L.x1) / 2, (L.z0 + L.z1) / 2));
    }
  }
  // speed: the player's speed (m/s), set by the caller (graphics.js)
  // before each update; hold: new tiles are held back this frame.
  // frameSliceMs, frameSlice: the longest slice of the last update and its
  // kind (perf-phonecheck.mjs names the slow frames' tile work with it).
  const stats = { workerAsked: 0, workerUsed: 0, workerWaits: 0, built: 0, dropped: 0, buildMs: 0, worstSliceMs: 0, near: 0, worst: {}, speed: 0, hold: false, revealBytes: 0, revealMaxBytes: 0, revealMaxMeshes: 0, frameSliceMs: 0, frameSlice: '', lastOne: -1, netLater: 0, netRedone: 0 };
  // Tree detail by distance: each quarter mesh on within r of the camera
  // (ground distance to its bounds, with a little hysteresis).
  // hy: the camera's height over the detail, so detail seen from the air
  // goes as it would that far off on the ground.
  function inDetailRange(bb, x, z, r, hy = 0) {
    const dx = Math.max(0, bb.min.x - x, x - bb.max.x);
    const dz = Math.max(0, bb.min.z - z, z - bb.max.z);
    return dx * dx + dz * dz + hy * hy < r * r;
  }
  function treeDetail(t, x, z, r, fx, fz) {
    const list = t.trees;
    if (!list || !list.length) return;
    if (!t.treeOn) t.treeOn = new Uint8Array(list.length).fill(2);
    for (let i = 0; i < list.length; i++) {
      const bb = list[i].geometry.boundingBox;
      const rr = t.treeOn[i] === 1 ? r + 15 : r;
      const on = inDetailRange(bb, x, z, rr) || inDetailRange(bb, fx, fz, rr) ? 1 : 0;
      if (on !== t.treeOn[i]) {
        t.treeOn[i] = on;
        list[i].visible = on === 1;
      }
    }
  }
  // Props quarters by distance (PROPS_R): on within r of the camera, never
  // at the middle level. propsOn: 1 on, 0 off, 2 not set yet. hy: the
  // camera's height (m; props stand on the ground, so from a helicopter
  // 60 m up the Low tier's 60 m range holds none of them).
  function propsDetail(t, x, z, r, fx, fz, hy) {
    const list = t.props;
    if (!list || !list.length) return;
    if (!t.propsOn) t.propsOn = new Uint8Array(list.length).fill(2);
    for (let i = 0; i < list.length; i++) {
      let on = 0;
      if (!t.mid) {
        const bb = list[i].geometry.boundingBox;
        const rr = t.propsOn[i] === 1 ? r + PROPS_HYST : r;
        on = inDetailRange(bb, x, z, rr, hy) || inDetailRange(bb, fx, fz, rr, hy) ? 1 : 0;
      }
      if (on !== t.propsOn[i]) {
        t.propsOn[i] = on;
        list[i].visible = on === 1;
      }
    }
  }
  // The near distance of the tier drawn now (graphics.js sets ud.tier).
  const nearOf = () => NEAR_BY_TIER[ud.tier ?? 1] ?? LOD.near;
  let fadeNow = -1;
  let bulbsStale = false;
  let fogTick = 0;
  const lastCam = { x: city.spawn.x, y: 2, z: city.spawn.z };
  const fwd = new THREE.Vector3();
  function dist(t, x, z, hy) {
    const dx = x < t.x0 ? t.x0 - x : x > t.x1 ? x - t.x1 : 0;
    const dz = z < t.z0 ? t.z0 - z : z > t.z1 ? z - t.z1 : 0;
    return Math.sqrt(dx * dx + dz * dz + hy * hy);
  }
  // budgetMs: time for tile building this frame (Infinity: finish every
  // tile within `reach` of the camera now, e.g. at start or for a
  // screenshot; with `one`, stop after the first tile built).
  // lead: where the camera is heading (x, z; null: the camera itself). New
  // tiles go by distance to the camera or to it, whichever is nearer, so
  // the street ahead is built first, and a tile within the near distance
  // of it is built even past LOD.build (the start spot behind the title).
  function update(camera, budgetMs = 3, reach = nearOf(), one = false, lead = null) {
    const x = camera.position.x, z = camera.position.z, hy = Math.max(0, camera.position.y) * 0.6;
    const lx = lead ? lead.x : x, lz = lead ? lead.z : z;
    let behind = false, soon = false; // an unbuilt tile shows bare now; one is needed soon
    const nearR = nearOf();
    const propsR = PROPS_R[ud.tier ?? 1] ?? PROPS_R[1];
    const midR = MID_BY_TIER[ud.tier ?? 1] ?? LOD.mid;
    // Road paint, decals and contact (on Low also building) shadows are
    // gone by DETAIL_FADE_M short of where a tile's middle level shows them
    // again (midR less the hysteresis), so they never pop in a tile at a
    // time (owner 2026-12-20: "you see the streets changing in front of you").
    const fadeR = midR - LOD.hyst / 2 - DETAIL_FADE_M;
    if (fadeR !== fadeNow) {
      fadeNow = fadeR;
      cityFade(M.paintMat, fadeR);
      cityFade(M.decalMat, fadeR);
      if (M.aoMat.uniforms && M.aoMat.uniforms.uFadeFar) M.aoMat.uniforms.uFadeFar.value = fadeR;
    }
    // The far level's Low cut (compactFar) follows the tier.
    if ((ud.tier === 0) !== farLow) { farLow = ud.tier === 0; farChanged = true; }
    lastCam.x = x;
    lastCam.y = camera.position.y;
    lastCam.z = z;
    let changed = false, best = null, bd = Infinity, near = 0, redo = null, urgent = null, owed = null;
    let best2 = null, bd2 = Infinity; // the next tile after best (asked of the worker too)
    askTick++;
    if (parked && dist(parkedTile, x, z, hy) > LOD.drop) parked = parkedTile = null;
    // Broken props standing again: their tiles are drawn again with them.
    for (let i = brokenAt.length - 1; i >= 0; i--) {
      const p = brokenAt[i];
      if (city.propBroken && city.propBroken(p.x, p.z)) continue;
      if (tiles[p.k].group) stale[p.k] = 1;
      brokenAt.splice(i, 1);
      parked = parkedTile = null; // (half built without the prop)
    }
    // Fast ground vehicles still need solid scenery. A low flight and
    // a road run can have the same speed, so use the player's mode.
    const hold = budgetMs !== Infinity && (camera.position.y > FLY_HOLD.height || (!stats.groundDrive && stats.speed > FLY_HOLD.speed));
    stats.hold = hold;
    // The title lead is a separate destination, not a road between the
    // camera and a saved game. Retain its tiles until the camera arrives.
    const destination = lead?.destination === true;
    const driving = !destination && stats.groundDrive && lead && budgetMs !== Infinity;
    // Look 0.6 seconds along the four-second lead. Keep the current
    // camera footprint too, including on turns and when braking.
    const forward = driving && stats.speed > 1;
    const fx = forward ? x + (lx - x) * 0.15 : x;
    const fz = forward ? z + (lz - z) * 0.15 : z;
    const here = driving ? tileOf(x, z) : -1;
    const next = driving ? tileOf((x + lx) / 2, (z + lz) / 2) : -1;
    const ahead = driving ? tileOf(lx, lz) : -1;
    // Prefetch the next stretch before it enters the four-second route.
    // Spend less on speculative work to the sides on constrained devices.
    const look = forward ? Math.min(2, 400 / Math.max(1, Math.hypot(lx - x, lz - z))) : 1;
    const routeX = x + (lx - x) * look, routeZ = z + (lz - z) * look;
    const buildR = ud.tier === 0 && budgetMs !== Infinity ? nearR + 120 : LOD.build;
    const treeR = TREE_DETAIL_R[ud.tier ?? 1] ?? TREE_DETAIL_R[1];
    const farDetailR = FAR_DETAIL_BY_TIER[ud.tier ?? 1] ?? FAR_DETAIL;
    // Fog (ud.fogFar, set by graphics.js): a far tile whose nearest
    // corner lies deeper in the view than the fog's far end is all haze;
    // it is left out (checked every 4th update).
    const fogFar = ud.fogFar || Infinity;
    const fogCheck = fogFar < Infinity && camera.isCamera && (fogTick++ & 3) === 0;
    if (fogCheck) camera.getWorldDirection(fwd);
    const margin = Math.abs(fwd.y) * 320;
    for (let k = 0; k < NT; k++) {
      const t = tiles[k];
      const d = dist(t, x, z, hy);
      const approach = forward && d < nearR + 60 ? Math.min(d, dist(t, fx, fz, hy)) : d;
      // The far copy's detail level (small buildings, roofs) near by.
      let fd = d < (farDetail[k] === 1 ? farDetailR + LOD.hyst : farDetailR) ? 1 : 0;
      if (fogFar === Infinity) {
        // no fog: nothing hidden
      } else if (!fogCheck) {
        if (farDetail[k] === 2) fd = 2;
      } else if (d > fogFar * 0.5) {
        const ox = t.x0 - x, oz = t.z0 - z, oy = -camera.position.y;
        const ax = TILE * fwd.x, az = TILE * fwd.z, b0 = ox * fwd.x + oz * fwd.z + oy * fwd.y;
        const depth = b0 + Math.min(0, ax) + Math.min(0, az) - margin;
        if (depth > fogFar + (farDetail[k] === 2 ? 10 : 40)) fd = 2;
      }
      if (fd !== farDetail[k]) { farDetail[k] = fd; farChanged = true; }
      if (t.group) {
        const show = approach < (t.shown ? nearR + LOD.hyst : nearR);
        if (show !== t.shown) {
          t.shown = show;
          t.group.visible = show;
          if (trees) trees.setShown(k, show);
          if (show) showTile(t);
          else { dropOld(t); nearMask[k] = 0; changed = true; }
        }
        if (show) {
          near++;
          if (stale[k] && !redo && t !== jobTile) redo = t;
          if (stale[k] && t.netOwed && !owed && t !== jobTile) owed = t;
          if (stale[k] === URGENT && !urgent && t !== jobTile) urgent = t;
          const mid = approach > (t.mid ? midR - LOD.hyst / 2 : midR);
          if (mid !== t.mid) {
            t.mid = mid;
            for (const m of t.small) m.visible = !mid;
            t.propsOn = null;
            bulbsStale = true;
          }
          treeDetail(t, x, z, treeR, fx, fz);
          propsDetail(t, x, z, propsR, fx, fz, Math.max(0, camera.position.y));
        } else if (d > LOD.drop && t !== jobTile && (!lead || dist(t, lx, lz, 0) >= nearR + LOD.hyst)) {
          dropTile(t);
          stats.dropped++;
        }
      } else if (t !== jobTile) {
        const dl = lead ? dist(t, lx, lz, 0) : d;
        if (approach < nearR) behind = true;
        else if (dl < nearR) soon = true;
        // Ties at zero used to select by array order, sometimes building
        // the end of the lead segment before the street under the car.
        if (hold) continue;
        const route = forward && d < LOD.build ? dist(t, routeX, routeZ, 0) : Infinity;
        const sc = k === here ? -3 : k === next ? -2 : k === ahead ? -1 :
          Math.min(dl, approach, route + 60);
        if (d < buildR || dl < nearR || route < 100) {
          if (sc < bd) {
            bd2 = bd;
            best2 = best;
            bd = sc;
            best = t;
          } else if (sc < bd2) {
            bd2 = sc;
            best2 = t;
          }
        }
      }
    }
    if (jobTile) {
      const dj = Math.min(dist(jobTile, x, z, hy), dist(jobTile, fx, fz, hy));
      if (dj < nearR) behind = true;
      else if (dist(jobTile, lx, lz, 0) < nearR) soon = true;
    }
    stats.near = near;
    stats.roadPending = !!driving && (!tiles[here].group || !tiles[next].group || !tiles[ahead].group);
    netLate = !!driving && (!tiles[here].group || !tiles[next].group);
    if (farChanged) {
      farChanged = false;
      if (!changed) for (const m of farMeshes) compactFar(m, nearMask, farDetail, farLow);
    }
    // A tile in view without its detail gets more time (CATCH_MS), one
    // just ahead at least SOON_MS.
    stats.behind = behind;
    // Reserve catch-up bursts for the actual route and broken props on
    // overloaded phones. Peripheral tiles can use the normal slice.
    const rush = urgent || (jobTile && jobUrgent) || (!hold && (stats.roadPending || (behind && !stats.busy)));
    const fast = driving && stats.speed > FAST_DRIVE.speed;
    stats.fast = fast;
    let budget = rush ? Math.max(budgetMs, CATCH_MS)
      : !hold && (soon || behind) ? Math.max(budgetMs, SOON_MS) : budgetMs;
    // Ordinary driving (below FAST_DRIVE.speed) is capped the same way
    // unless the street under the car itself is unbuilt or a broken prop's
    // tile waits: a tile only on the lead (next, ahead) or to the side was
    // an 8 ms burst a frame on a 40 mph drive (stream-drive --rail --fast 1.8
    // --cpu 4, Low: 67 of 3600 frames over 8 ms), with seconds still in hand.
    const hereBare = driving && !tiles[here].group;
    // At speed the cap holds except for the tile the car is on or will be on
    // within ENTER_S seconds while it is still unbuilt: that one takes the
    // CATCH_MS burst, a short one, instead of the car driving onto ground
    // without its detail (Android Play Lab, 0.58.115 candidate, 80 m/s run,
    // an emulator that builds a tile in about 85 ms: the tile entered at
    // x 3797 came 6 to 9 pictures late three runs in a row; 2.1 ms a picture
    // over the 2.75 s lead cannot build it beside the others).
    const entering = fast && (hereBare || (next >= 0 && next !== here && !tiles[next].group && dist(tiles[next], x, z, 0) < stats.speed * ENTER_S));
    stats.entering = entering;
    const capped = (fast && !entering) || (driving && !hereBare && !urgent && !(jobTile && jobUrgent) && !entering);
    stats.capped = capped;
    stats.why = capped ? '' : entering ? 'entering' : urgent ? 'urgent' : jobTile && jobUrgent ? 'jobUrgent' : hereBare ? 'here' : !driving ? 'notDriving' : '?';
    // (Capped: no slice starts within SLICE_MS of the cap.)
    if (capped) budget = Math.min(budget, FAST_DRIVE.ms) - SLICE_MS;
    // The worker fills the next tiles; one it is filling waits for it
    // unless it should be showing already or is the street under the car.
    let waitK = -1;
    if (fetcher && budgetMs !== Infinity && !hold) {
      askTile(best);
      askTile(best2);
      if (best && asked.has(best.k) && best.k !== here && askTick - asked.get(best.k) < ASK_WAIT && Math.min(dist(best, x, z, hy), dist(best, fx, fz, hy)) >= nearR) waitK = best.k;
    }
    const t0 = workNow(), real0 = now();
    stats.frameSliceMs = 0;
    stats.frameSlice = '';
    while (workNow() - t0 < budget) {
      if (urgent && job && !jobUrgent) {
        // A new tile half built waits: the sheared prop's tile goes now
        // (owner, 2026-12-13: on a phone a hit lamp stood drawn for a second
        // or more while a new tile ahead finished first). The half-built
        // tile starts over later; a rebuild stays marked to be done.
        if (jobTile.group && !stale[jobTile.k]) stale[jobTile.k] = 1;
        job = jobTile = null;
      }
      if (job && !jobUrgent && driving && (!tiles[here].group || !tiles[next].group || !tiles[ahead].group) && jobTile.k !== here && jobTile.k !== next && jobTile.k !== ahead) {
        // The street under or just ahead of the car is not built, and the
        // tile half built is not one of them (it was started while the car
        // stood or drove another way): it waits. Until 0.58.72 it was
        // finished first; a tile not drawn before is some hundreds of ms of
        // this work at a fast drive's 2 ms a frame, and the street ahead,
        // begun after it, was still coming in when the car reached it
        // (smoke's 80 m/s check failed one run in three, by how far along
        // that tile was; test/streamroad.test.js). A rebuild starts over later.
        if (jobTile.group) { if (!stale[jobTile.k]) stale[jobTile.k] = 1; }
        else { parked = job; parkedTile = jobTile; }
        job = jobTile = null;
      }
      if (!job && urgent) {
        // A sheared prop's tile first (its broken lamp leaves the street now).
        stale[urgent.k] = 0;
        jobTile = urgent;
        jobUrgent = true;
        job = tileJob(urgent, budgetMs !== Infinity);
        urgent = null;
      }
      if (!job) {
        jobUrgent = false;
        if (best && best.k === waitK) { best = null; stats.workerWaits++; }
        // A shown tile still owed its net (netLate) goes first once the road
        // under the car is built.
        if (owed && !netLate) { best = owed; owed = null; }
        if (!best || (budgetMs === Infinity && bd >= reach)) {
          // Nothing new to build: a shown tile whose props changed.
          if (!redo) break;
          best = redo;
          redo = null;
        }
        // The tile set aside goes on before another one off the car's road is begun (one is kept: a second
        // set aside would throw its work away), while it is still within building distance.
        if (parked && best.k !== here && best.k !== next && best.k !== ahead && !best.group && dist(parkedTile, x, z, hy) < buildR) best = parkedTile;
        stale[best.k] = 0;
        jobTile = best;
        if (best === parkedTile) { job = parked; parked = parkedTile = null; }
        else job = tileJob(best, budgetMs !== Infinity);
        best = null;
      }
      const s0 = now();
      const r = job.next();
      const ds = now() - s0;
      if (ds > stats.worstSliceMs) stats.worstSliceMs = ds;
      if (ds > stats.frameSliceMs) { stats.frameSliceMs = ds; stats.frameSlice = r.value || 'end'; }
      if (r.value && !(stats.worst[r.value] >= ds)) stats.worst[r.value] = Math.round(ds * 10) / 10;
      if (r.done) {
        stats.built++;
        const t = jobTile;
        job = jobTile = null;
        if (t.netLater) { t.netLater = false; t.netOwed = true; stale[t.k] = 1; stats.netLater++; }
        else if (t.netOwed) { t.netOwed = false; stats.netRedone++; }
        const d = Math.min(dist(t, x, z, hy), dist(t, fx, fz, hy));
        if (d < nearR) {
          t.shown = true;
          t.group.visible = true;
          if (trees) trees.setShown(t.k, true);
          showTile(t);
          t.mid = d > midR;
          for (const m of t.small) m.visible = !t.mid;
          t.treeOn = null;
          treeDetail(t, x, z, treeR, fx, fz);
          t.propsOn = null;
          propsDetail(t, x, z, propsR, fx, fz, Math.max(0, camera.position.y));
        } else dropOld(t);
        if (budgetMs === Infinity) {
          if (one) { stats.lastOne = t.k; break; }
          // Look for the next one that should be near.
          best = null;
          bd = Infinity;
          for (const u of tiles) {
            if (u.group) continue;
            const du = dist(u, x, z, hy);
            if (du < reach && du < bd) { bd = du; best = u; }
          }
        }
      }
    }
    // (The warm-up only in an update with time left that built nothing.)
    if ((warming || warmQueue.length) && !job && (budgetMs === Infinity || workNow() - t0 < WARM_MS)) warmStep(budgetMs === Infinity);
    stats.buildMs += now() - real0;
    if (revealStep(budgetMs === Infinity)) changed = true;
    if (trees) {
      const tier = TREE_NEAR_R[ud.tier] ? ud.tier : 1;
      trees.update(camera, TREE_NEAR_R[tier], TREE_FAR_R[tier], TREE_TOP[tier], TREE_HIDE_R[tier], TREE_MIN_NEAR[tier]);
    }
    if (changed) for (const m of farMeshes) compactFar(m, nearMask, farDetail, farLow);
    if (changed || bulbsStale) {
      bulbsStale = false;
      refillBulbs();
    }
  }
  // Startup only. Build one tile without moving the visible camera,
  // compacting the far city or evicting the other startup viewpoints.
  function prime(camera, reach) {
    const { x, y, z } = camera.position;
    let best = null, bd = reach;
    for (const t of tiles) {
      if (t.group) continue;
      const d = dist(t, x, z, Math.max(0, y) * 0.6);
      if (d < bd) { best = t; bd = d; }
    }
    if (!best) return false;
    const start = now();
    const build = tileJob(best, false);
    while (!build.next().done) { /* finish this loading step */ }
    stats.built++;
    stats.buildMs += now() - start;
    return true;
  }
  // Every tile near the point, now (start, screenshots, tests); within
  // `reach` only, or (one) a single tile: true when one was built.
  function flush(camera, reach = nearOf(), one = false) {
    stats.lastOne = -1;
    update(camera, Infinity, reach, one);
    return stats.lastOne >= 0;
  }
  // Throws every near tile away (they build again as needed): after the
  // city's lots were replaced, for the stand-in lots of the dev scripts.
  function reset() {
    if (job) { job = null; jobTile = null; }
    parked = parkedTile = null;
    for (const t of tiles) {
      if (t.group) dropTile(t);
    }
    // (The worker's map still has the old lots: the page builds from here on.)
    fetcher = null;
    prefilled.clear();
    warmQueue.length = 0;
    warming = null;
    lotSrc = null;
    // The old lots' layer goes, the new lots' layer comes in.
    lotLayer = attachLotCollision(city, collision, dress, LOT_KEEP);
    applyCacheLimits();
    buildFar();
  }
  // A cold streamer, for a test that measures from a defined start (the
  // smoke's 80 m/s probe): reset(), and with the tiles goes everything a
  // drawn tile leaves behind that makes the next draw of it cheaper (the
  // net quads, the dressed lots, the ground's remembered answers; reset()
  // already swaps the lot layer and its shapes) and the half-done marks of the tiles that were there. What
  // streamed before, at the machine's own speed, then decides nothing.
  function cold() {
    netCache.clear();
    if (dressCache.clear) dressCache.clear();
    const G = groundOf(city);
    if (G && G.forget) G.forget();
    stale.fill(0);
    netLate = false;
    for (const t of tiles) t.netLater = t.netOwed = false;
    reset();
  }
  // Trees back in the tiles' own meshes (a renderer without multi-draw):
  // every tile is built again.
  function setTreeBatch(on) {
    if (on || !trees) return;
    group.remove(trees.mesh);
    trees.mesh.dispose();
    trees = null;
    ud.trees = null;
    if (job) { job = null; jobTile = null; }
    parked = parkedTile = null;
    for (const t of tiles) if (t.group) dropTile(t);
    flush({ position: lastCam });
  }
  ud.trees = trees;
  // The lot caches' limits by graphics tier (graphics.js applyQuality,
  // core/tiers.js lotDress and lotShapes; 0 = the defaults).
  const cacheLimits = { dress: 0, shapes: 0, keepR: 0 };
  function applyCacheLimits() {
    if (lotLayer.cache && lotLayer.cache.setMax) lotLayer.cache.setMax(cacheLimits.dress);
    if (lotLayer.setKeep) lotLayer.setKeep(cacheLimits.shapes || LOT_KEEP_SHAPES, cacheLimits.keepR);
  }
  function setCacheLimits(o) {
    cacheLimits.dress = o && o.dress > 0 ? o.dress : 0;
    cacheLimits.shapes = o && o.shapes > 0 ? o.shapes : 0;
    cacheLimits.keepR = o && o.keepR > 0 ? o.keepR : 0;
    applyCacheLimits();
  }
  ud.stream = { setWorkClock: (fn) => { workNow = typeof fn === 'function' ? fn : pageWork; }, update, prime, flush, reset, cold, setCacheLimits, cacheLimits: () => cacheLimits, propBreak, setTreeBatch, nearMask, heldCount: () => held.length, trees: () => trees, tileJob, stats, lotStats, tiles, tileOf, NX, NZ, LOD, lotShapes: () => lotLayer.count(), lotLayer: () => lotLayer };

  // Start: the tiles round the spawn point. opts.startNear: only those
  // within this distance (m; a negative one: none, the caller builds
  // them in its own stages with flush(camera, reach, true)); the rest
  // stream in round the camera (0.13.8: the start built every tile
  // within LOD.near, 12 of them in Downtown, over half the start).
  const startNear = opts.startNear === undefined ? nearOf() : opts.startNear;
  if (startNear >= 0) flush({ position: { x: city.spawn.x, y: 2, z: city.spawn.z } }, startNear);
  lap('near');
  ud.buildMs = now() - tStart;
  group.userData = ud;
  freezeStatic(group, windsock ? [windsock] : []);
  return group;
}


// Height of the ground something stands on (as citymesh): the physics
// ground where it is raised (sidewalks, medians) and on a block, which is
// drawn on it (citymesh.js addBlock), else the drawn open land.
function makeGroundY(city) {
  const onExtra = (x, z) => (city.extraLand || []).some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
  return drawnGroundY(city, groundFn(city), city.blockAt, onExtra);
}
