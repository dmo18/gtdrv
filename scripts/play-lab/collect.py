"""Aggregate only named, immutable Play Lab evidence. No reruns, polling, or game edits."""
import csv, json, re, subprocess, io, zipfile, os
from pathlib import Path
from collections import Counter
here=Path(__file__).parent
cfg=json.loads((here/'campaign.json').read_text())
repo=os.environ['GITHUB_REPOSITORY']
sha=cfg['candidate']
assert re.fullmatch('[a-f0-9]{40}',sha)
report=dict(schema=1,candidate=sha,baseline=cfg['baseline'],version=cfg['version'],
            sources={},gaps=[],observations=[],road_counts={},failures=[],superseded=[],
            scope='Software rendering and automated simulation. No physical device certification.',
            disposition='requires_review')
groups={}
def add(kind,key,source,detail):
    k=(kind,key)
    g=groups.setdefault(k,dict(category=kind,key=key,count=0,evidence=[]))
    g['count']+=1
    g['evidence'].append(dict(source=source,detail=detail))
def get(path):
    # Allow ANSI only for captured log bytes, never for terminal output.
    cmd=['gh','api',f'repos/{repo}/actions/{path}']
    if path.endswith('/logs'):
        cmd.append('--allow-escape-sequences')
    return subprocess.check_output(cmd,timeout=90)
def gap(name,e):
    report['gaps'].append(dict(source=name,error=str(e)[:220]))
def collect(name,rid):
    link=f'https://github.com/{repo}/actions/runs/{rid}'
    src=report['sources'][name]=dict(url=link,jobs={})
    jobs=json.loads(get(f'runs/{rid}/jobs?per_page=100'))['jobs']
    active=[j for j in jobs if j['name'] not in ('select','results') and j['conclusion']!='skipped']
    if not active: gap(name,'No executed suites')
    for j in active:
        job=j['name']
        status=j['conclusion']
        ref=f"{link}/job/{j['id']}"
        meta=src['jobs'][job]=dict(url=ref,conclusion=status,lab_commit=j['head_sha'],steps={s['name']:s['conclusion'] for s in j['steps']})
        if not status:
            gap(ref,'Job not terminal at collection cutoff')
            continue
        try:
            log=get(f"jobs/{j['id']}/logs").decode('utf-8-sig','replace')
        except Exception as e:
            gap(ref,e)
            continue
        log=re.sub(r'\x1b\[[0-9;]*m','',log).replace('\r\n','\n')
        log=re.sub(r'^\S+Z ','',log,flags=re.M)
        meta['verified']=bool(re.search('^'+sha+'$',log,re.M))
        if not meta['verified']:
            gap(ref,'No exact game checkout in log')
            continue
        meta['baseline_logged']=cfg['baseline'] in log
        stage=''
        for line in log.splitlines():
            line=line.strip()
            if 'android.sh 35 ' in line: stage='api35'
            if 'android.sh 34 ' in line: stage='api34'
            if line.startswith('TRACE '):
                try:
                    t=json.loads(line[6:])
                    a=meta.setdefault('android',{}).setdefault(stage,dict(samples=0))
                    a['samples']+=1
                    a['last']=t
                    if t.get('time',0)>0:a.setdefault('first_progress_ms',t.get('ms'))
                    if t.get('running') and t.get('time')==0:a['last_zero_ms']=t.get('ms')
                except ValueError: pass
            if re.match(r'^(BUDGET|SESSION|SWITCH|ENDCHECK|PATH|ROW|BOUNDARY|BEYOND|ISLAND|HISTORY|OBJECT|TOTAL|OBS|INPUT|HEAT|RIDE|PLAY|FIRST|CADENCE|WAKE|LAYOUT|DISPLAY|LINKS|NO ROUTE|PARTIAL|READY|STEER|DRIVE|BRAKE|REENTRY|DOWNLOAD|NATURAL STALL|STEP PROBE|ok  |PASSED )',line):
                report['observations'].append(dict(source=ref,stage=stage,text=line[:1800]))
            if line.startswith(('PARTIAL ','NO ROUTE ')):
                p=line.replace('NO ROUTE','NO_ROUTE').split()
                add('navigation','/'.join(p[1:3]),ref,line)
            elif line.startswith('BEYOND '):
                add('boundary',line.split()[1],ref,json.loads(line.split(' ',2)[2]))
            elif line.startswith(('FAIL ','- layout ','- map ','OBS ','PLAY ','RIDE ','LAYOUT ','BUDGET ')):
                if line.startswith('RIDE '):
                    v=json.loads(line[5:])
                    if v.get('d',0)>1 and v.get('exit')=='foot' and not v.get('errors'):continue
                    key='boarding/'+v['id']
                elif line.startswith('LAYOUT '):
                    _,section,data=line.split(' ',2)
                    v=json.loads(data)
                    if not v['bad'] and v['overflow']<=1:continue
                    key='layout/'+section+'/'+str(v['w'])
                elif line.startswith(('OBS ','PLAY ','BUDGET ')):
                    if ' false ' not in line:continue
                    key=line.split(' false ')[0]
                else:
                    key=re.split(r'[:{]',re.sub(r'^(FAIL |- )','',line))[0].strip()
                if (name=='focused' and line.startswith('RIDE ') and not v.get('locations')) or (name=='journey' and key in ('PLAY boarding','PLAY pursuit')):
                    report['superseded'].append(dict(source=ref,reason='Invalid fixture placement or fleet timing',text=line[:500]))
                else:add('check_requires_review',key,ref,line[:650])
            elif re.search(r'^(Error:|TypeError:|ReferenceError:|locator\.\w+: Timeout|page\.\w+: Timeout|START FAIL|NATURAL STALL|##\[error\](?!Process completed))',line):
                key=re.sub(r'\d+ms','timeout',line[:160])
                add('automation_or_runtime',stage+'/'+key,ref,line[:400])
        if status!='success' and job!='roads':
            meta['failed_steps']=[s['name'] for s in j['steps'] if s['conclusion'] not in ('success','skipped')]
        if job=='android':
            meta['milestones']=re.findall(r'^(READY|DRIVE|STEER|BRAKE|REENTRY|FINAL|NATURAL STALL)\b',log,re.M)
        meta['checks_passed_in_log']=len(re.findall(r'^ok\s+',log,re.M))
for name,rid in cfg['runs'].items():
    try:collect(name,int(rid))
    except Exception as e:gap(name,e)
try:
    src=report['sources']['regression']['jobs']['roads']
    assert src['verified'] and src['baseline_logged']
    data=here/('events-'+sha+'.csv')
    if data.exists():
        rows=list(csv.DictReader(data.open()))
    else:
        rid=cfg['runs']['regression']
        artifact=next(a for a in json.loads(get(f'runs/{rid}/artifacts'))['artifacts'] if a['name']=='roads')
        z=zipfile.ZipFile(io.BytesIO(get(f"artifacts/{artifact['id']}/zip")))
        rows=[]
        for path in sorted(z.namelist()):
            if not re.match(r'^(game|base)-.*json$',path):continue
            for v in json.loads(z.read(path))['glitches']:
                rows.append(dict(build='candidate' if path.startswith('game') else 'baseline',map=v['region'],vehicle=v['spec'],seed=v['seed'],step=v['step'],x=v['x'],z=v['z'],driver_edge=v['driverEdge'],nearest_edge=v['edge'],type=v['type'],object_or_edge=str(v.get('shapeAt',v.get('other',''))),lateral_m=v.get('lat'),detector=v['blame'],cause=v['cause']))
    totals={}
    for r in rows:
        build=r['build']+'/'+str(r['seed'])
        totals.setdefault(build,Counter())[r['type']]+=1
        if r['build']!='candidate':continue
        obj=r['object_or_edge']
        if r['type']=='wrongway': obj='/'.join(sorted([str(r['driver_edge']),obj]))
        if not obj:obj=str(r['driver_edge'])+'/'+str(round(float(r['x'])/10))+'/'+str(round(float(r['z'])/10))
        add('road_observation',r['map']+'/'+r['type']+'/'+obj,src['url'],r)
    report['road_counts']=totals
except Exception as e:gap('roads',e)
report['failures']=[groups[k] for k in sorted(groups)]
report['deduplication']='One group per map and object, unordered one-way pair, or edge and 10 m grid cell per event type. Repeated assertions grouped by label. Observations require triage, not automatic defect attribution.'
report['unique_groups']=len(groups)
report['groups_by_category']=Counter(k[0] for k in groups)
Path('qa-report.json').write_text(json.dumps(report,indent=2,sort_keys=True)+'\n')
print('Evidence groups',len(groups),'collection gaps',len(report['gaps']))
print('Verified jobs',sum(j.get('verified',False) for s in report['sources'].values() for j in s['jobs'].values()))
print('Review groups, not confirmed bugs',dict(report['groups_by_category']))
print('Road counts',json.dumps(report['road_counts'],sort_keys=True))
for item in report['gaps']: print('Gap',item['source'],repr(item['error']))
if report['gaps']:raise SystemExit(1)
