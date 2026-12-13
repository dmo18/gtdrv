"""Deterministic geometry, material and proportion checks for generated vehicles.

check() returns metrics, scores in [0,1] and a list of hard failures. The generator
refuses to write a candidate with failures, so invalid variants never reach ranking.
"""
import numpy as np

# Material classes the renderer understands, per draw group.
ALLOWED={'body':{0,1,2,3,4,5,6,9},'glass':{4},'lamps':{8},'wheel':{2,3,5,6}}


def tris(part):
    return np.array(part['position'],float).reshape(-1,3,3)


def surface(t,cell):
    """Split triangles until every edge is shorter than cell; return all vertices."""
    out=[]
    while len(t):
        edge=np.max(np.linalg.norm(t-np.roll(t,1,axis=1),axis=2),axis=1)
        small=edge<cell
        out.append(t[small].reshape(-1,3))
        b=t[~small]
        m=(b+np.roll(b,-1,axis=1))/2
        a0,a1,a2=b[:,0],b[:,1],b[:,2]; m0,m1,m2=m[:,0],m[:,1],m[:,2]
        t=np.concatenate([np.stack(q,1) for q in [(a0,m0,m2),(m0,a1,m1),(m2,m1,a2),(m0,m1,m2)]])
    return np.vstack(out)


def components(t,cell=.03):
    """Connected clusters of surface voxels (26-neighbour). Largest first."""
    keys={tuple(k) for k in np.floor(surface(t,cell)/cell).astype(int)}
    seen,sizes=set(),[]
    top=[]
    offsets=[(a,b,c) for a in (-1,0,1) for b in (-1,0,1) for c in (-1,0,1)]
    for k in sorted(keys):
        if k in seen: continue
        stack,n,high=[k],0,k[1]
        seen.add(k)
        while stack:
            x,y,z=stack.pop(); n+=1; high=max(high,y)
            for a,b,c in offsets:
                q=(x+a,y+b,z+c)
                if q in keys and q not in seen:
                    seen.add(q); stack.append(q)
        sizes.append((n,(high+1)*cell))
    return sorted(sizes,reverse=True)


def band(value,lo,hi):
    """1 at the centre of [lo,hi], 0.5 at the edges, falling to 0 a half range outside."""
    mid,half=(lo+hi)/2,(hi-lo)/2
    return float(max(0,1-.5*abs(value-mid)/half)) if half>0 else 0.


def check(model,cfg,c,dims):
    fail,metrics=[],{}
    # Surfaces: degenerate triangles, finite and unit normals, winding agrees with normals.
    degenerate=total=agree=0
    for key,part in model.items():
        t=tris(part)
        cross=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
        area=np.linalg.norm(cross,axis=1)
        degenerate+=int((area<1e-9).sum()); total+=len(t)
        n=np.array(part['normal'],float).reshape(-1,3,3).mean(1)
        ok=area>=1e-9
        agree+=int((np.einsum('ij,ij->i',cross[ok],n[ok])>0).sum())
        length=np.linalg.norm(np.array(part['normal'],float).reshape(-1,3),axis=1)
        short=float((length<.5).mean())
        metrics[key+'ShortNormals']=round(short,5)
        if short>.001: fail.append(key+' has zero or short normals')
        bad=set(part['cls'])-ALLOWED[key]
        if bad: fail.append(key+' uses material classes '+str(sorted(bad)))
    metrics['degenerate']=degenerate/total
    metrics['windingAgreement']=agree/max(1,total-degenerate)
    if metrics['degenerate']>.01: fail.append('degenerate triangles above 1%')
    if metrics['windingAgreement']<.97: fail.append('normals disagree with winding')

    # Symmetry of the body shell (left/right within 2 mm).
    body=tris(model['body']).reshape(-1,3)
    pts=np.round(body,3)
    left={tuple(q) for q in pts[pts[:,2]>.01]}
    right={(q[0],q[1],-q[2]) for q in pts[pts[:,2]<-.01]}
    metrics['asymmetry']=len(left^right)/max(1,len(left))
    if metrics['asymmetry']>.02: fail.append('body asymmetric')

    # Connectivity: body, glass and lamps must form one piece (no floating parts).
    shell=np.concatenate([tris(model[k]) for k in ('body','glass','lamps')])
    sizes=components(shell)
    lowest=float(tris(model['body'])[:,:,1].min())
    # A separate flat tray hidden under the sills is allowed; anything visible must connect.
    floating=[n for n,high in sizes[1:] if high>lowest+.1]
    metrics['floatingCells']=int(sum(floating))
    metrics['pieces']=len(sizes)
    if metrics['floatingCells']>int(cfg.get('floatTolerance',0)): fail.append(str(len(floating))+' floating part(s)')

    # Wheels, ground contact and clearance.
    L,W=c['length']/2,c['width']/2
    lowest=float(body[:,1].min())
    metrics['groundClearance']=lowest
    if not .06<=lowest<=.45: fail.append('ground clearance %.3f m' % lowest)
    wheel=tris(model['wheel']).reshape(-1,3)
    metrics['wheelRadius']=float(wheel[:,1].max())
    if abs(metrics['wheelRadius']-c['wr'])>.01: fail.append('wheel radius off chassis')
    metrics['trackFill']=float((c['az']+c['tw']/2)/W)
    if not .84<=metrics['trackFill']<=1.04: fail.append('wheels not under arches')

    # Proportions for the declared design family.
    rear,back,front,screen=cfg['cabin']
    H=cfg['height']
    p={'hood':(L-screen)/c['length'],'deck':(rear+L)/c['length'],
       'greenhouse':(H-cfg['belt'])/H,'stance':c['width']/H,
       'roof':(front-back)/c['length'],'wheelbase':2*c['ax']/c['length']}
    metrics['proportions']={k:round(v,4) for k,v in p.items()}
    target=cfg.get('targets',{})
    scores=[]
    for key,(lo,hi) in sorted(target.items()):
        s=band(p[key],lo,hi); scores.append(s)
        if s<.5: fail.append('%s %.3f outside %s' % (key,p[key],[lo,hi]))
    proportion=float(np.mean(scores)) if scores else .5

    placement=min(1.,dims['mirrorEmbed']/.03)*.5+band(lowest,.1,.3)*.5
    geometry=max(0.,1-metrics['degenerate']*20-metrics['asymmetry']*10)*min(1,metrics['windingAgreement'])
    return {'metrics':metrics,'scores':{'proportion':round(proportion,4),'geometry':round(geometry,4),
            'placement':round(float(placement),4)},'fail':fail}
