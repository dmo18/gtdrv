import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { LAB_FLEET } from '../src/entities/labfleet.js';
import { CAR_IDS } from '../src/core/shopstock.js';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
// v0.58: every candidate is fitted to the production car it would replace
// (--fit: its own chassis, ride height, belt and cabin; see vehicle-lab/profile.mjs).
// Tidewinder uses the SUV design. muscle moves to the classic family (modern-muscle turned it into an exotic).
// sports is not regenerated: refresh-sports from run 49710927239 awaits D's review.
const families = {compact:'compact', sedan:'luxury-sedan', midsize:'luxury-sedan', police:'police', muscle:'classic-muscle', sunchaser:'classic-muscle', pickup:'pickup', tidewinder:'wagon', suv:'suv', crewcab:'pickup', nightheron:'luxury-sedan', crossover:'suv', minivan:'suv', van:'cargo-van', truck:'box-truck'};
const jobs = [], rows = ['| ID | Coral Motors | Candidate family |','|---|---|---|'];
for (const [id,s] of Object.entries(VEHICLE_SPECS)) {
  const design = families[id];
  rows.push('| '+id+' | '+(CAR_IDS.includes(id)?'yes':'')+' | '+(LAB_FLEET[id]?'V5 reference':id==='sports'?'refresh-sports awaiting review':design||'needs custom review')+' |');
  // Tidewinder: the game draws it as a long-roof utility wagon (carbody.js style),
  // not like its authored pickup model, so only its chassis and height are fitted.
  if (design && !LAB_FLEET[id]) jobs.push({id:'refresh-'+id,title:s.label,design,fit:id+(id==='tidewinder'?':dims':'')});
}
mkdirSync('build',{recursive:true});
writeFileSync('build/fleet.md',rows.join('\n')+'\n');
writeFileSync('build/jobs.json',JSON.stringify(jobs,null,2));
const missing = CAR_IDS.filter(id=>!VEHICLE_SPECS[id]);
if (missing.length || !jobs.length) throw Error('Check fleet mapping '+missing.join(','));
if (process.argv.includes('--verify')) for (const {id,design} of jobs) {
  const report = JSON.parse(readFileSync('build/asset-lab-v5/'+design+'/'+id+'/report.json'));
  if (!report.passed?.length) { console.error('No passing candidate',id); process.exitCode=1; }
}
