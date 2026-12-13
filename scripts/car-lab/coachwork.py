import numpy as np
import math

def strip(a,b,mat,rev,dst,smooth=False):
    a,b=np.asarray(a,float),np.asarray(b,float)
    p=np.stack([a[:-1],a[1:],b[1:],a[:-1],b[1:],b[:-1]],axis=1).reshape(-1,3,3)
    if rev:p=p[:,::-1,:]
    n=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0])
    n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
    if smooth:
        v=n[::2]+n[1::2]
        vn=v+np.roll(v,1,axis=0)
        vn/=np.maximum(np.linalg.norm(vn,axis=1,keepdims=True),1e-12)
        z=np.roll(vn,-1,axis=0)
        N=np.stack([vn,z,z,vn,z,vn],axis=1).reshape(-1,3,3)
        if rev:N=N[:,::-1,:]
    else:N=np.repeat(n[:,None,:],3,axis=1)
    dst['position'].extend(p.ravel().tolist());dst['normal'].extend(N.ravel().tolist())
    dst['color'].extend(mat[1]*(len(p)*3));dst['cls'].extend([mat[0]]*(len(p)*3))

chrome=(3,[.86,.83,.76])
shadow=(2,[.004,.004,.005])
paint=(0,[1.,1.,1.])
amber=(2,[.67,.165,.012])

def round_lens(body,center,axis,radius,indicator=False,aspect=1,exponent=1):
    """Concentric painted housing, rolled bezel, seal and fluted reflector."""
    normal=np.array(axis)/np.linalg.norm(axis)
    u=np.cross([0,0,1],normal)
    u/=np.linalg.norm(u)
    v=np.cross(normal,u)
    count=16 if indicator else 40
    t=np.linspace(0,math.tau,count+1)[:,None]
    def curve(q): return np.sign(q)*np.abs(q)**exponent
    u=u*aspect
    spoke=u*curve(np.cos(t))+v*curve(np.sin(t))
    profile=[(1.12,-.86,paint),(1.07,.25,paint),(1.04,.68,paint),
             (1.015,.84,chrome),(.948,.90,chrome),(.895,.87,chrome),
             (.875,.845,shadow),(.82,.84,shadow)]
    if indicator:
        profile.extend([(.70,1.04,amber),(.01,1.23,amber)])
    else:
        profile.extend([(.79,.82,(3,[.62,.57,.46])),(.745,.72,(3,[.08]*3)),
                        (.62,.725,(3,[.43]*3)),(.35,.78,(6,[.16]*3)),(.135,.87,chrome),(.01,.88,shadow)])
    for i,(r,z,mat) in enumerate(profile):
        row=center+radius*(normal*z+spoke*r)

        if i: strip(prev,row,mat,False,body,True)
        prev=row

    if not indicator:
        # Horizontal prismatic bands over a concave reflector.
        for j in range(-3,4):
            q=j*.183
            r=np.linspace(-1,1,13)*math.sqrt(.77**2-q*q)
            line=center+radius*(q*u+r[:,None]*v+(.925-.07*r[:,None]**2)*normal)
            strip(line,line+.003*u+.0007*normal,chrome,True,body,True)

def roadster_front(body,cfg,chassis):
    lamp=cfg['lights']
    x,y,z=lamp['center']
    for sign in (-1,1):
        axis=[1,lamp['tilt'],sign*lamp['yaw']]
        round_lens(body,[x,y,sign*z],axis,lamp['radius'],aspect=lamp.get('aspect',1),exponent=lamp.get('exponent',1))
        round_lens(body,[2.235,.498,sign*.63],[1,.03,sign*.46],.042,True)
    g=cfg['grille']
    w,h=g['width']/2,g['height']/2
    # A bowed oval mouth with a lip and recessed dark screen.
    nose=chassis['length']/2
    def face(z): return nose+.012-.090*z*z-.23*z**4
    t=np.linspace(0,math.tau,57)
    def oval(r,depth):
        z=w*r*np.sign(np.sin(t))*abs(np.sin(t))**.75
        y=g['center']+h*r*np.sign(np.cos(t))*abs(np.cos(t))**.75
        return np.stack([face(z)+depth,y,z],1)
    for i,(r,d,mat) in enumerate([(.002,0,shadow),(.53,0,shadow),(.982,0,shadow),
                                  (1,.012,shadow),(1.036,.013,chrome),(1.07,.006,chrome),(1.12,-.052,paint)]):
        row=oval(r,d)
        if i: strip(prev,row,mat,True,body,True)
        prev=row
    for level in np.linspace(-.84,.84,g['bars']):
        span=w*(1-abs(level)**(8/3))**(3/8)*.985
        z=np.linspace(-span,span,19)
        row=np.stack([face(z)+.005,z*0+g['center']+level*h,z],1)
        strip(row-[.002,.004,0],row,chrome,True,body)
        strip(row,row+[-.002,.003,0],(3,[.24]*3),True,body)
    for z0 in np.linspace(-w*.9,w*.9,11):
        dy=h*(1-abs(z0/w)**(8/3))**(3/8)*.98
        row=np.array([[face(z0)+.003,g['center']+s*dy,z0] for s in (-1,1)])
        strip(row,row+[0,0,.004],(3,[.38]*3),False,body)
    # Tapered chrome blades follow the nose back toward the arches.
    for side in [-1,1]:
        t=np.linspace(0,1,24)
        z=.415+.456*np.sin(1.49*t)
        x=nose+.019-.186*t-.279*t**3
        y=.338+.026*t+.025*t**4
        for i,angle in enumerate(np.linspace(0,math.tau,13)):
            size=.028*np.minimum(1,np.sin(t*math.pi)**.36+.04)
            row=np.stack([x+size*np.cos(angle),y+size*np.sin(angle),side*(z+size*np.cos(angle)*t)],1)
            if i: strip(prev,row,chrome,side>0,body,True)
            prev=row

def fit_views(model,cfg,chassis):
    """Fit projected geometry per view. Score only reprojection of fixed landmarks."""
    ax,wr,az,tw=[chassis[k] for k in ('ax','wr','az','tw')]
    x,y,z=cfg['lights']['center']
    landmarks=np.array([[ax,wr,-az-tw/2],[-ax,wr,-az-tw/2],[x,y,z],[x,y,-z]])
    points=np.vstack([np.array(model[k]['position']).reshape(-1,3) for k in ('body','glass','lamps')])
    wheel=np.array(model['wheel']['position']).reshape(-1,3)
    points=np.vstack([points]+[wheel*[1,1,s]+[a,wr,s*az] for a in (-ax,ax) for s in (-1,1)])
    c=cfg['camera']
    size=np.array([cfg['referenceWidth'],cfg['referenceHeight']])
    def frame(a,e,d,margin):
        def project(p):
            x,y,z=p.T
            y=y-.59
            u=x*math.cos(a)-z*math.sin(a)
            depth=d-u*math.cos(e)-y*math.sin(e)
            if depth.min()<=0: raise ValueError('Camera inside mesh')
            return np.stack([-(x*math.sin(a)+z*math.cos(a))/depth,
                             -(y*math.cos(e)-u*math.sin(e))/depth],1)
        p=project(points)
        low,high=p.min(0),p.max(0)
        f=min(size*(1-2*margin)/(high-low))
        offset=(size-f*(low+high))/2
        if margin==c['margin'] and 'landmarks' in cfg:
            ideal=np.mean(cfg['landmarks']-project(landmarks)*f,axis=0)
            offset=np.clip(ideal,size*margin-low*f,size*(1-margin)-high*f)
        error=np.linalg.norm(project(landmarks)*f+offset-cfg['landmarks'],axis=1).mean() if 'landmarks' in cfg else 0
        return float(error),[a,e,d,float(f),*offset.tolist()]
    length=chassis['length']
    d=length*c['distanceInLengths']
    score,front=min(frame(c['azimuth']+a,c['elevation']+e,d*r,c['margin'])
                    for a in (-.06,-.03,0,.03,.06) for e in (-.02,0,.02) for r in (.9,1,1.1))
    if "landmarks" not in cfg:
        score,front=frame(c["azimuth"],c["elevation"],d,c["margin"])
    other=[frame(a,e,length*2.2,.05)[1] for a,e in [(.13,.075),(math.pi/2,.1),(math.pi-.89,.21)]]
    result=dict(camera=front,views=[other[0],front,*other[1:]])
    if 'landmarks' in cfg: result['landmarkErrorPx']=round(score,2)
    if 'outline' in cfg:
        # Compare normalized upper silhouette against traced points, using the fixed reference view.
        a,e=c['azimuth'],c['elevation']
        x,y,z=points.T
        depth=d-(x*np.cos(a)-z*np.sin(a))*np.cos(e)-(y-.59)*np.sin(e)
        u=-(x*np.sin(a)+z*np.cos(a))/depth
        v=((y-.59)*np.cos(e)-(x*np.cos(a)-z*np.sin(a))*np.sin(e))/depth
        u=(u-u.min())/np.ptp(u)
        v=(v-v.min())/np.ptp(v)
        errors=[abs(v[abs(u-t)<.014].max()-h) for t,h in cfg['outline']]
        result['outlineMaePercent']=round(float(np.mean(errors))*100,2)
    return result
