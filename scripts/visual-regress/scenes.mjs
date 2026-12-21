// Visual regression scenes, tolerances and the changed-path rules (pure: no
// DOM, no three.js; node tests import it). docs/VISUAL_REGRESSION.md.
//
// Every scene is drawn by scripts/visual-regress/capture.mjs on the built game
// in headless Chromium (software GL) at 915x412, deviceScaleFactor 1, with
// the loop stopped and a fixed number of 1/60 s steps, a fixed clock, weather
// and hour, the automatic quality governor off, once per quality tier.

export const W = 915, H = 412;

// game.quality per tier (src/core/tiers.js: below 1 Low, 1 Normal, above 1 High).
export const TIERS = Object.freeze({ low: 0.75, normal: 1, high: 1.25 });
export const TIER_NAMES = Object.keys(TIERS);

// Components a scene covers (item 3 of the 15A spec).
export const COMPONENTS = ['vehicles', 'characters', 'environment', 'lighting', 'textures', 'shadows', 'effects', 'cockpit', 'menus', 'interface'];

// world: the real game at its start spot (window.__vr.world).
// vehicle: a parked vehicle through window.__lab and window.__review, framed
// with scripts/vehicle-review/frame.mjs (`shot` names a frame.mjs scene).
// levels: a scene of the levels group, drawn at a forced detail level with the
// same camera, compared with its own group (distance-level discontinuities).
export const SCENES = [
  // --- The world at the start spot ---
  { id: 'street-day', kind: 'world', hour: 14, view: 'Chase', components: ['environment', 'textures', 'vehicles'], area: 'world' },
  { id: 'street-sunset', kind: 'world', hour: 19.2, view: 'Chase', components: ['lighting', 'environment'], area: 'lighting' },
  { id: 'street-night', kind: 'world', hour: 22, view: 'Chase', components: ['lighting', 'effects', 'environment'], area: 'lighting' },
  { id: 'overhead-shadows', kind: 'world', hour: 10.5, view: 'Overhead', components: ['shadows', 'textures', 'environment'], area: 'world' },
  { id: 'cockpit', kind: 'world', hour: 14, view: 'Cockpit', components: ['cockpit', 'characters'], area: 'cockpit' },
  { id: 'on-foot', kind: 'world', hour: 14, foot: true, view: 'Close', components: ['characters', 'environment'], area: 'characters' },
  { id: 'hud-drive', kind: 'world', hour: 14, view: 'Chase', hud: true, components: ['interface'], area: 'ui' },
  { id: 'menu-pause', kind: 'world', hour: 14, view: 'Chase', menu: 'hub', components: ['menus'], area: 'ui' },
  // --- Vehicles (the starter car is the reference for quality) ---
  { id: 'starter-studio-fq', kind: 'vehicle', spec: 'baywood-grand', shot: 'studio-fq', components: ['vehicles'], area: 'vehicles' },
  { id: 'starter-studio-rq', kind: 'vehicle', spec: 'baywood-grand', shot: 'studio-rq', components: ['vehicles'], area: 'vehicles' },
  { id: 'starter-studio-side', kind: 'vehicle', spec: 'baywood-grand', shot: 'studio-side', components: ['vehicles'], area: 'vehicles' },
  { id: 'starter-day-fq', kind: 'vehicle', spec: 'baywood-grand', shot: 'day-fq', components: ['vehicles', 'environment'], area: 'vehicles' },
  { id: 'starter-night-rq', kind: 'vehicle', spec: 'baywood-grand', shot: 'night-rq', components: ['vehicles', 'lighting', 'effects'], area: 'vehicles' },
  { id: 'sports-studio-fq', kind: 'vehicle', spec: 'sports', shot: 'studio-fq', components: ['vehicles'], area: 'vehicles' },
  { id: 'pickup-studio-fq', kind: 'vehicle', spec: 'pickup', shot: 'studio-fq', components: ['vehicles'], area: 'vehicles' },
  { id: 'police-night-fq', kind: 'vehicle', spec: 'police', shot: 'night-fq', siren: true, components: ['vehicles', 'effects', 'lighting'], area: 'vehicles' },
  // --- Distance levels of the starter car (same camera, forced level) ---
  { id: 'starter-level-near', kind: 'vehicle', spec: 'baywood-grand', shot: 'day-medium', level: 'near', group: 'starter-levels', components: ['vehicles'], area: 'vehicles' },
  { id: 'starter-level-medium', kind: 'vehicle', spec: 'baywood-grand', shot: 'day-medium', level: 'medium', group: 'starter-levels', components: ['vehicles'], area: 'vehicles' },
  { id: 'starter-level-distant', kind: 'vehicle', spec: 'baywood-grand', shot: 'day-medium', level: 'distant', group: 'starter-levels', components: ['vehicles'], area: 'vehicles' },
];

// ---------------------------------------------------------------------------
// Tolerances. fuzz: per-pixel color distance (percent of full range) under
// which a pixel counts as unchanged (ImageMagick -fuzz). A scene fails when
// the share of changed pixels passes `share`, or one connected changed region
// is larger than `region` pixels, or (vehicles) the paint of a vehicle zone
// moves more than `paint` (0..255 RGB distance of the zone's mean color).
// Between `share * AMBIGUOUS` and `share` a difference is reported as
// ambiguous: it is listed for Claude or Codex to look at, but does not fail.
// Evidence for the numbers: docs/VISUAL_REGRESSION.md "Tolerances".
export const TOLERANCE = Object.freeze({
  default: { fuzz: 4, share: 0.002, region: 600, paint: 12 },
  world: { fuzz: 5, share: 0.004, region: 900, paint: 14 },
  lighting: { fuzz: 5, share: 0.004, region: 900, paint: 14 },
  characters: { fuzz: 5, share: 0.003, region: 700, paint: 14 },
  cockpit: { fuzz: 4, share: 0.003, region: 700, paint: 12 },
  vehicles: { fuzz: 4, share: 0.0015, region: 400, paint: 10 },
  ui: { fuzz: 3, share: 0.001, region: 250, paint: 10 },
});
export const AMBIGUOUS = 0.5;
// Detail levels of one vehicle, same camera: the mean color of the vehicle
// zone may move at most LEVEL_PAINT between neighboring levels and its
// changed share at most LEVEL_SHARE of the zone (a level must look like the
// one before it, no shade, skin or shape jump).
export const LEVEL_PAINT = 16, LEVEL_SHARE = 0.35;

export function toleranceFor(scene) {
  return { ...TOLERANCE.default, ...(TOLERANCE[scene.area] || {}), ...(scene.tolerance || {}) };
}

// ---------------------------------------------------------------------------
// Changed paths to areas (targeted runs). First rule that matches a file
// adds its areas; `all` selects every scene. A file matching no rule adds
// nothing (docs, tests, audio, economy...).
export const PATH_RULES = [
  { re: /^scripts\/visual-regress\//, areas: ['all'] },
  { re: /^\.github\/workflows\/visual-regress\.yml$/, areas: ['all'] },
  { re: /^package(-lock)?\.json$/, areas: ['all'] },
  { re: /^src\/render\/(vehiclemesh|carbody|authored|labmodels|craftmodels|labcraft|paint|wheels?)[^/]*\.js$/, areas: ['vehicles', 'world'] },
  { re: /^src\/render\/models\//, areas: ['vehicles'] },
  { re: /^src\/entities\/(vehicle|labfleet)\.js$/, areas: ['vehicles'] },
  { re: /^scripts\/vehicle-(review|lab)\//, areas: ['vehicles'] },
  { re: /^src\/render\/(chasecam|cockpit|driver|hands)[^/]*\.js$/, areas: ['cockpit', 'world', 'characters'] },
  { re: /^src\/(render\/(people|peds?|character|skin|head)[^/]*|systems\/peds)\.js$/, areas: ['characters', 'cockpit'] },
  { re: /^src\/systems\/daynight\.js$|^src\/render\/(sky|light|tone|post|bloom|shadow)[^/]*\.js$/, areas: ['all'] },
  { re: /^src\/render\/graphics\.js$|^src\/core\/tiers\.js$/, areas: ['all'] },
  { re: /^src\/(render|world)\//, areas: ['world', 'lighting', 'characters'] },
  { re: /^src\/ui\/|^public\/|^src\/[^/]*\.css$|^index\.html$/, areas: ['ui'] },
  { re: /^src\/(game|main)\.js$/, areas: ['all'] },
  { re: /^assets\//, areas: ['all'] },
];

// Tiers a run captures. Every run captures every scene (pictures depend on
// the scenes drawn before them on the tier's page, so a subset would not
// match its baseline); a targeted run saves its cost on tiers: Low (the
// owner's phone) and Normal (the default). Full runs add High.
export function tiersFor(scope) {
  return scope === 'none' ? [] : scope === 'full' ? [...TIER_NAMES] : ['low', 'normal'];
}

// Scenes a change can affect (its areas and 'all'): the run's scope, and
// the scenes a failure is expected in (failures elsewhere are side effects).
export function selectScenes(files, scenes = SCENES) {
  const areas = new Set(), why = [];
  for (const f of files) {
    const r = PATH_RULES.find((x) => x.re.test(f));
    if (!r) continue;
    for (const a of r.areas) areas.add(a);
    if (why.length < 12) why.push(`${f} -> ${r.areas.join(', ')}`);
  }
  const all = areas.has('all');
  let picked = scenes.filter((s) => all || areas.has(s.area));
  // A level scene brings its whole group (it is compared with the group).
  const groups = new Set(picked.filter((s) => s.group).map((s) => s.group));
  picked = scenes.filter((s) => picked.includes(s) || (s.group && groups.has(s.group)));
  const scope = all ? 'full' : picked.length ? 'targeted' : 'none';
  return { scope, scenes: picked.map((s) => s.id), tiers: tiersFor(scope), why };
}

export function sceneById(id) {
  return SCENES.find((s) => s.id === id) || null;
}
