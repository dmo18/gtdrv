import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { LAB_FLEET } from '../src/entities/labfleet.js';
import { CAR_IDS } from '../src/core/shopstock.js';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
const families = {compact:'compact', sedan:'luxury-sedan', midsize:'luxury-sedan', police:'police', sports:'sports', muscle:'modern-muscle', sunchaser:'classic-muscle', pickup:'pickup', tidewinder:'pickup', suv:'suv', crewcab:'pickup', nightheron:'luxury-sedan'};
const jobs = [], rows = ['| ID | Coral Motors | Candidate family |','|---|---|---|'];
for (const [id,s] of Object.entries(VEHICLE_SPECS)) {
  const design = families[id];
  rows.push('| '+id+' | '+(CAR_IDS.includes(id)?'yes':'')+' | '+(LAB_FLEET[id]?'V5 reference':design||'needs custom review')+' |');
  if (design && !LAB_FLEET[id]) jobs.push({id:'refresh-'+id,title:s.label,design});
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
