// Generated boats, aircraft and bikes (scripts/craft-lab). Empty until a
// person approves a promotion; the live preview build fills a copy.
// id -> { kind: 'car' | 'boat' | 'plane' | 'heli' | 'bike', label, spec, load: () => import(model) }
export const LAB_CRAFT = {
  "speedboat-surf": { kind: "boat", label: "Surfline 24", spec: "speedboat", load: () => import('./models/craft-speedboat-surf.gen.js') },
  "fisher-keys": { kind: "boat", label: "Keys Angler", spec: "fisher", load: () => import('./models/craft-fisher-keys.gen.js') },
  "yacht-biscayne": { kind: "boat", label: "Biscayne 60", spec: "yacht", load: () => import('./models/craft-yacht-biscayne.gen.js') },
  "jetski-wake": { kind: "boat", label: "Wake Dart", spec: "jetski", load: () => import('./models/craft-jetski-wake.gen.js') },
  "dinghy-tender": { kind: "boat", label: "Bay Tender", spec: "dinghy", load: () => import('./models/craft-dinghy-tender.gen.js') },
  "prop-skylark": { kind: "plane", label: "Skylark 2", spec: "prop", load: () => import('./models/craft-prop-skylark.gen.js') },
  "jet-palmetto": { kind: "plane", label: "Palmetto Jet", spec: "jet", load: () => import('./models/craft-jet-palmetto.gen.js') },
  "heli-gator": { kind: "heli", label: "Gator Copter", spec: "heli", load: () => import('./models/craft-heli-gator.gen.js') },
  "moto-tamiami": { kind: "bike", label: "Tamiami Twin", spec: "streetbike", load: () => import('./models/craft-moto-tamiami.gen.js') },
};
