// Generated boats, aircraft and bikes (scripts/craft-lab). Empty until a
// person approves a promotion; the live preview build fills a copy.
// id -> { kind: 'car' | 'boat' | 'plane' | 'heli' | 'bike', label, spec, load: () => import(model) }
export const LAB_CRAFT = {
  "streetbike-tern": { kind: "bike", label: "Tern Roadster", spec: "streetbike", load: () => import('./models/craft-streetbike-tern.gen.js') }, // approved: docs/approvals/streetbike-tern-bc48d70.jpg
  "sportbike-merlin": { kind: "bike", label: "Merlin RS", spec: "sportbike", load: () => import('./models/craft-sportbike-merlin.gen.js') }, // approved: docs/approvals/sportbike-merlin-bc48d70.jpg
};
