// The photographed skies: which picture shows at which hour, how two blend
// around a change, and how each is turned so its own sun stands where the
// game's sun is. Pure numbers (no three.js, no DOM). The pictures and their
// measured sun positions come from scripts/cc0/sky.py (public/sky/manifest.json);
// test/skyphotos.test.js checks this table against that manifest.
//
// from..to: the hours a picture shows alone; between one picture's `to` and
// the next one's `from` the two cross-fade. sunTurn: where the sun is across
// the picture (0..1), null when it has none to line up. hour: the hour the
// picture was taken for (the turn is exact then). tint: brightness per color (the
// night picture is a long exposure, far brighter and grayer than a night looks).
// horizon: the picture's color just above the horizon (sRGB bytes), which
// the distance haze takes so the far city sinks into the photographed sky.
export const SKY_PHOTOS = [
  { name: 'dawn', from: 5.9, to: 6.5, hour: 6.2, sunTurn: 0.5215, tint: [1, 1, 1], horizon: [156, 139, 136] },
  { name: 'morning', from: 7.2, to: 8.8, hour: 7.8, sunTurn: 0.502, tint: [1, 1, 1], horizon: [183, 184, 180] },
  { name: 'noon', from: 10, to: 14, hour: 12, sunTurn: 0.498, tint: [1, 1, 1], horizon: [153, 166, 173] },
  { name: 'afternoon', from: 15, to: 17.2, hour: 16.5, sunTurn: 0.5254, tint: [1, 1, 1], horizon: [186, 193, 202] },
  { name: 'sunset', from: 18.2, to: 18.9, hour: 18.6, sunTurn: 0.5254, tint: [1, 1, 1], horizon: [133, 124, 125] },
  { name: 'dusk', from: 19.4, to: 19.9, hour: 19.6, sunTurn: 0.4902, tint: [0.62, 0.68, 0.8], horizon: [129, 131, 129] },
  // The night runs past midnight: to 5.3 the next morning.
  { name: 'night', from: 20.9, to: 29.3, hour: 24, sunTurn: null, tint: [0.2, 0.25, 0.38], horizon: [154, 157, 159] },
];
// Weather pictures, laid over the hour's picture by how overcast or rainy it is.
export const SKY_WEATHER = {
  overcast: { name: 'overcast', horizon: [142, 147, 148] },
  rain: { name: 'storm', horizon: [180, 183, 181], gain: 0.8 },
};
// Degrees of slow turn per game hour on top of the sun's own travel, so the
// sky never stands still while the clock runs, and never strays far from the sun.
export const SKY_DRIFT_DEG = 8;

const N = SKY_PHOTOS.length;
const smooth = (t) => t * t * (3 - 2 * t);

// The two pictures at an hour (0..24) and the share of the second.
// Fills out = { a, b, t }: indexes into SKY_PHOTOS; t is 0 while `a` shows alone.
export function skyPhotoMix(hour, out = { a: 0, b: 0, t: 0 }) {
  let h = ((hour % 24) + 24) % 24;
  if (h < SKY_PHOTOS[0].from) h += 24; // the small hours belong to last night
  for (let i = 0; i < N; i++) {
    const cur = SKY_PHOTOS[i], last = i === N - 1;
    const nextFrom = last ? SKY_PHOTOS[0].from + 24 : SKY_PHOTOS[i + 1].from;
    if (h >= cur.from && h < nextFrom) {
      out.a = i;
      out.b = last ? 0 : i + 1;
      out.t = h <= cur.to ? 0 : smooth((h - cur.to) / (nextFrom - cur.to));
      return out;
    }
  }
  out.a = N - 1; out.b = 0; out.t = 0;
  return out;
}

// How far to turn picture i (in turns, added to the picture's across
// coordinate) so its sun stands at the game sun's azimuth (radians), plus
// the slow drift away from the picture's own hour.
export function skyPhotoTurn(i, hour, sunAzimuth) {
  const p = SKY_PHOTOS[i];
  const dh = ((hour - p.hour) % 24 + 36) % 24 - 12;
  const drift = (dh * SKY_DRIFT_DEG) / 360;
  if (p.sunTurn === null) return drift;
  return p.sunTurn - sunAzimuth / (Math.PI * 2) + drift;
}
