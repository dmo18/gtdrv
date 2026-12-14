// The whole Asset Lab run in one command, no AI step per vehicle:
//   node scripts/asset-lab/pipeline.mjs [--perf]
// 1. batch.mjs: every design in batch.json (variants, validation, ranking,
//    bounded retries, studio previews; cached by preset digest).
// 2. gameplay.mjs: trial promotion of the winners in an isolated copy, the
//    derived medium and distant levels, gameplay previews through the game
//    renderer at every level (fails if a donor body is drawn), optional
//    performance scenes.
// 3. build/asset-lab-v5/approval.md: one table for the human review.
// Nothing is promoted in the repository: approval stays a person's call
// (node scripts/asset-lab/promote.mjs <ids>).
import { execFileSync } from 'node:child_process';
import { readFileSync as read, writeFileSync as write } from 'node:fs';

const run = (args) => execFileSync('node', args, { stdio: 'inherit' });
run(['scripts/asset-lab/batch.mjs']);
run(['scripts/vehicle-lab/gameplay.mjs', '--levels', 'near,mid0,medium,distant', '--views', 'front,rear', '--hours', '13,21']);
const perf = process.argv.includes('--perf');
if (perf) run(['scripts/vehicle-lab/gameplay.mjs', '--tree', 'build/trial/tree', '--perf', '1,8,20,40']);
const rows = JSON.parse(read('build/asset-lab-v5/summary.json'));
const shots = JSON.parse(read('build/gameplay-lab/report.json')).shots;
const lv = (id, l) => shots.find((s) => s.car === id && s.level === l) || {};
const lines = ['| Vehicle | Family | Score | Full tris | Near LOD | Medium | Distant | Gzip KB | Gameplay |', '|---|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => r.error ? `| ${r.title} | ${r.design} | failed | | | | | | |` :
    `| ${r.title} (${r.id}) | ${r.design} | ${r.score} | ${lv(r.id, 'near-full').tris ?? r.triangles} | ${lv(r.id, 'near').tris ?? ''} | ${lv(r.id, 'medium').tris ?? ''} | ${lv(r.id, 'distant').tris ?? ''} | ${(r.gzip / 1024).toFixed(1)} | ${['near-full', 'near', 'medium', 'distant'].every((l) => String(lv(r.id, l).source || '').startsWith('generated')) ? 'generated at all levels' : 'CHECK'} |`)];
write('build/asset-lab-v5/approval.md', '# Asset Lab approval sheet\n\nStudio contact sheet: contact.jpg. Gameplay shots: build/gameplay-lab/shots.\nApprove by running `node scripts/asset-lab/promote.mjs <ids>` (a person decides).\n\n' + lines.join('\n') + '\n');
console.log('approval sheet: build/asset-lab-v5/approval.md');
