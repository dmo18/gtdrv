"""Bounded body fitting. Units are meters, Y is up and X points forward."""
import json, sys
from pathlib import Path
import numpy as np
from scipy.optimize import least_squares

out = Path(sys.argv[1])
cfg = json.loads(Path(sys.argv[2]).read_text())
data = json.loads((out/'source.json').read_text())
ref = np.array(cfg['profile'],float)
W,H = cfg['referenceWidth'],cfg['referenceHeight']
style = cfg['style']
ranges = cfg['ranges']
assert list(ranges)==['frontCrown','rearCrown','roofArc','roofShift','tail']
lo,hi = np.array(list(ranges.values())).T
assert np.all(lo<=0) and np.all(hi>=0) and np.all(lo<hi)
for key,limit in dict(prow=.125,hoodDip=.085,flank=.085,lampSweep=.06,sill=.045).items():
    if not 0<=style[key]<=limit: raise ValueError(key+' outside safe adjustment range')

def smooth(x,a,b):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)

def bell(x,center,r):
    return np.exp(-((x-center)/r)**2)

def warp(p,k):
    x,y,z=p.T
    w=abs(z)
    # Keep the axle cutouts and tire clearance fixed, including the inner liners.
    arch=np.hypot(abs(x)-1.36,y-.345)
    free=smooth(arch,.39,.53)
    front=smooth(x,1.77,2.31)
    middle=bell(z,0,.36)
    shoulder=smooth(w,.28,.79)*smooth(y,.56,.86)
    roof=smooth(y,.77,1.18)*smooth(x,-1.6,-.47)*smooth(x,1.29,.52)
    # Recess both outer corners around a central keel. Lower the center of
    # the bonnet separately from the raised fenders.
    dx=-style['prow']*front*(1-bell(z,0,.15))*bell(y,.36,.32)
    dy=-style['hoodDip']*middle*smooth(x,1.17,2.25)*smooth(y,.13,.39)
    dy+=style['lampSweep']*front*smooth(w,.34,.79)*bell(y,.56,.18)
    dy+=shoulder*(k[0]*bell(x,1.38,.61)+k[1]*bell(x,-1.45,.62))
    dy+=k[2]*roof+k[4]*smooth(-x,1.64,2.34)*smooth(y,.26,.78)
    dx+=k[3]*roof
    # Draw the waist inward between the wheels, with a rising lower blade.
    flank=bell(x,.08,.77)*smooth(w,.49,.77)*smooth(x,-1,-.67)*smooth(x,1,.74)
    dz=flank*(style['sill']*bell(y,.21-.065*x,.074)-style['flank']*bell(y,.45-.13*x,.145))
    return p+np.stack((dx,dy,dz*np.sign(z)),axis=1)*free[:,None]

def project(p,cam):
    a,e,d,f,ox,oy=cam
    x,y,z=p.T
    y=y-.59
    u=x*np.cos(a)-z*np.sin(a)
    r=d-u*np.cos(e)-y*np.sin(e)
    return np.column_stack((ox-f*(x*np.sin(a)+z*np.cos(a))/r,
                            oy-f*(y*np.cos(e)-u*np.sin(e))/r))

body=np.array(data['body']['position']).reshape(-1,3)
cloud=np.unique(np.round(body,4),axis=0)
top=cloud[cloud[:,1]>.33]
wheels=np.array([[1.36,.34,-.966],[-1.36,.34,-.966]])
ground=np.array([[1.36,0,-.825]])
def calibration(cam):
    q=project(cloud,cam)
    bounds=[q[:,0].min(),q[:,0].max(),q[:,1].min(),project(ground,cam)[0,1]]
    return np.r_[(project(wheels,cam)-cfg['wheelCenters']).ravel(),np.array(bounds)-cfg['bounds']]
cam=least_squares(calibration,[.91,.081,7,1710,561,231],
    bounds=([.65,.018,5,800,440,175],[1.23,.21,13,4300,720,280]),max_nfev=45).x
# Freeze camera for scoring and for both renders. Interpolate the upper
# silhouette over sampled stations, with small bins to avoid single-pixel noise.
def error(points):
    q=project(points,cam)
    bins=np.floor(q[:,0]/6).astype(int)
    y=np.full(W//6+1,np.inf)
    np.minimum.at(y,bins.clip(0,len(y)-1),q[:,1])
    good=np.isfinite(y)
    return np.interp(ref[:,0],np.flatnonzero(good)*6+3,y[good])-ref[:,1]

# Constrain the camera against the unmodified roofline as well as the
# axles. The reference is illustration, so wheel proportions can differ.
def align(cam):
    q=project(top,cam)
    y=[np.min(q[:,1]+.014*(q[:,0]-u)**2) for u in ref[:,0]]
    return np.r_[calibration(cam)*[.6,.55,.6,.55,1,1,1,1],np.array(y)-ref[:,1],(cam[0]-.87)*140,(cam[1]-.082)*240]
cam=least_squares(align,cam,bounds=([.65,.018,5,800,440,175],[1.23,.21,13,4300,720,280]),max_nfev=24).x
def residual(k):
    return np.r_[error(warp(top,k)),k/np.maximum(abs(lo),hi)*3]
zero=np.zeros(5)
def score(p): return float(np.mean(abs(error(p))))
base=score(top)
# A bounded coordinate search tolerates the discontinuities of a silhouette.
k=zero.copy()
tries=0
for step in [1,.5,.25,.125]:
    for j in range(5):
        opts=[]
        for val in np.linspace(max(lo[j],k[j]-step*(hi[j]-lo[j])),min(hi[j],k[j]+step*(hi[j]-lo[j])),5).tolist()+[k[j]]:
            v=k.copy()
            v[j]=val
            r=residual(v)
            opts.append((r@r,v))
            tries+=1
        k=min(opts,key=lambda item:item[0])[1]

def transform(p,n):
    # Inverse transpose keeps normals consistent on shared painted panels,
    # glass and light lenses. Reject local folds instead of hiding them.
    eps=1e-5
    J=np.stack([(warp(p+v,k)-warp(p-v,k))/(2*eps) for v in np.eye(3)*eps],axis=2)
    det=np.linalg.det(J)
    if det.min()<.18: raise ValueError('Surface fold or compression: reduce adjustments')
    nn=np.linalg.solve(J.transpose(0,2,1),n[:,:,None])[:,:,0]
    nn/=np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-9)
    return warp(p,k),nn,float(det.min())

min_det=1
for name,part in data.items():
    p,n,c=[np.array(part[key],float).reshape(-1,3) for key in ('position','normal','color')]
    cls=np.array(part['cls'])
    if name=='wheel':
        c[cls==6]=style['bronze']
    else:
        q,n,det=transform(p,n)
        min_det=min(min_det,det)
        p=q
        if name=='body':
            x,y,z=p.T
            # Inset the inner door cards clear of the recessed flanks.
            p[cls==10,2] *= 0.89
            # Vertex shading at the rocker panel and inlet lip.
            shade=1-.35*bell(y,.44-.12*x,.13)*bell(x,.05,.88)*smooth(abs(z),.5,.76)
            c[cls==0]*=shade[cls==0,None]
    for key,a in zip(('position','normal','color'),(p,n,c)):
        part[key]=a.round(6).ravel().tolist()

final=score(warp(top,k))
report=dict(camera=cam.tolist(),profileBefore=round(base,2),profileAfter=round(final,2),
            settings=dict(zip(ranges,k.tolist())),evaluations=tries,minJacobian=round(min_det,3))
(out/'fit.json').write_text(json.dumps(report,indent=2))
(out/'candidate.json').write_text(json.dumps(data,separators=(',',':'),allow_nan=False))
