// Original body derivatives. The production loft kit generates all three LODs.
import { CLS } from './vehiclemats.js';

const graphite = 0x151521, silver = 0xe4e1dc;

export function specialtyStyles({ sports, muscle, convertible }) {
  return {
    vesper: {
      ...sports, flare: 0.051, q: 2.35, crownDrop: 0.02, hood: 0.24, lip: false, wing: true, sideIntake: true, seams: [0.2, -0.1],
      gh: { ...sports.gh, xC: -0.205, xA: 0.225, xR0: -0.025, xR1: 0.085, base: 0.77, tumble: 0.54 },
      top: [[-0.5, 0.61], [-0.485, 0.758], [-0.44, 0.79], [-0.31, 0.78], [-0.18, 0.73],
        [0, 0.675], [0.18, 0.65], [0.32, 0.625], [0.42, 0.57], [0.48, 0.48], [0.5, 0.42]],
      exhaust: { n: 2, z: 0.11 }, rimSpec: { spokes: 7, kind: 'thin', rim: 0xc8a476 },
      seat: 0x15545b, tire: 0.3,
    },
    outlaw: {
      ...muscle, dome: false, ducktail: true, skirt: true, flare: 0.052, q: 3.7,
      gh: { ...muscle.gh, xC: -0.39, xR0: -0.18, xR1: -0.055, base: 0.88, tumble: 0.46 },
      top: [[-0.5, 0.64], [-0.482, 0.73], [-0.42, 0.75], [-0.31, 0.74], [-0.12, 0.71],
        [0.13, 0.71], [0.32, 0.7], [0.45, 0.68], [0.487, 0.66], [0.5, 0.61]],
      boot: -0.406, rimSpec: { spokes: 6, kind: 'wide', rim: 0x535363 },
      seat: 0x682537, tire: 0.3,
    },
    solstice: {
      ...convertible, chrome: true, flare: 0.044, q: 2.55,
      gh: { ...convertible.gh, xR1: 0.054, base: 0.86, tumble: 0.22 },
      top: [[-0.5, 0.62], [-0.478, 0.706], [-0.41, 0.73], [-0.28, 0.72], [-0.19, 0.7],
        [0.17, 0.68], [0.33, 0.67], [0.43, 0.65], [0.47, 0.61], [0.4838, 0.56]],
      rimSpec: { spokes: 9, kind: 'thin', rim: silver }, seat: 0xffe2b9,
    },
  };
}

export function specialtyFaces({ sports, muscle, convertible }) {
  return {
    vesper: { ...sports,
      head: { ...sports.head, q: [0.39, 0.96], f: [0.6, 0.76], slant: 0.17, taper: 0.58 },
      tail: { ...sports.tail, q: [0.12, 0.9], f: [0.56, 0.79], units: 'bar', slant: 0 },
    },
    outlaw: { ...muscle,
      head: { ...muscle.head, units: false, drl: 'L', f: [0.54, 0.79] },
      grille: { ...muscle.grille, slats: 4 },
      tail: { ...muscle.tail, q: [0.36, 0.94], units: 'ring', e: 3 },
    },
    solstice: { ...convertible,
      head: { ...muscle.head, q: [0.51, 0.93], e: 2, f: [0.44, 0.85] },
      grille: { ...convertible.grille, slats: 6, slatHex: silver },
      tail: { ...convertible.tail, q: [0.62, 0.95], f: [0.43, 0.86], e: 2, bar: false, units: 'ring' },
    },
  };
}

// Follow the deck curvature. Merge accents into the painted body draw.
export function specialtyTrim(acc, sh, ribbon, surfY, deckNormal, box) {
  const { L, S } = sh;
  function band(from, to, z, half, color, cls) {
    const points = [], normals = [];
    for (let i = 0; i <= 12; i++) {
      const x = (from + (to - from) * i / 12) * L;
      points.push([x, surfY(sh, x, z), z]);
      normals.push(deckNormal(sh, x, z));
    }
    ribbon(acc, points, normals, half, 0.006, color, cls);
  }
  for (const side of [-1, 1]) {
    if (S.open) {
      // Chrome spears along the long rear deck and the hood.
      band(-0.46, -0.26, side * 0.59, 0.018, silver, CLS.CHROME);
      band(0.19, 0.45, side * 0.55, 0.017, silver, CLS.CHROME);
    } else if (S.wing) {
      // Paired hood extractors with a champagne edge.
      band(0.305, 0.417, side * 0.38, 0.079, graphite, CLS.TRIM);
      band(0.305, 0.417, side * 0.47, 0.009, 0xe5b36a, CLS.ALLOY);
      for (let i = 0; i < 3; i++) {
        const x = (0.325 + i * 0.034) * L, z = side * 0.38;
        box(acc, 0x38404c, CLS.TRIM, 0.034, 0.017, 0.145, x, surfY(sh, x, z) + 0.009, z);
      }
    } else {
      for (const [a, b] of [[0.136, 0.477], [-0.48, -0.41]]) {
        band(a, b, side * 0.165, 0.126, 0x090a10, CLS.TRIM);
        band(a, b, side * 0.32, 0.01, 0xffc98c, CLS.LIVERY);
      }
    }
  }
}
