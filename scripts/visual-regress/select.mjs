// Which scenes a change needs (docs/VISUAL_REGRESSION.md, targeted runs).
// usage: node scripts/visual-regress/select.mjs [--full] < changed-files.txt
// Prints JSON { scope, scenes, tiers, why }; with GITHUB_OUTPUT set, also
// writes scope=, scenes= (the expected scenes) and tiers= for the workflow.
import { appendFileSync, readFileSync } from 'node:fs';
import { selectScenes, tiersFor, SCENES } from './scenes.mjs';

const files = readFileSync(0, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const r = process.argv.includes('--full') ? { scope: 'full', scenes: SCENES.map((s) => s.id), tiers: tiersFor('full'), why: ['full run asked for'] } : selectScenes(files);
console.log(JSON.stringify(r, null, 1));
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `scope=${r.scope}\nscenes=${r.scenes.join(',')}\ntiers=${JSON.stringify(r.tiers)}\n`);
