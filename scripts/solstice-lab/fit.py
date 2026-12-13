import numpy as np,json,sys,math
from pathlib import Path
from scipy.optimize import least_squares
out=Path(sys.argv[1])
M=json.loads(Path(sys.argv[3]).read_text())
B=M['body'];W=M['wheel']={k:[] for k in B}
trim=(2,[.016,.015,.019]);bright=(3,[.7,.7,.71]);wall=(2,[.62,.58,.5]);tire=(5,[.017,.017,.02]);hub=(3,[.3,.3,.31])
def strip(a,b,mat,rev=False,dst=W,smooth=False):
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
def lathe(profile,mat,N=48):
    t=np.linspace(0,math.tau,N+1)
    for i,(r,z) in enumerate(profile):
        row=np.stack([r*np.cos(t),r*np.sin(t),0*t+z],1)
        if i:strip(prev,row,mat,True,W,True)
        prev=row
# Wire wheel, positive Z faces out: tire with a wide whitewall, chrome rim,
# deep dish, 2 x 24 laced spokes and a knock-off spinner
lathe([(.262,.118),(.29,.124),(.323,.122),(.343,.11),(.35,.08),(.35,-.08),(.342,-.112),(.268,-.12)],tire)
lathe([(.272,.1245),(.284,.1265),(.31,.1255),(.315,.124)],wall)
lathe([(.236,-.1),(.236,.1),(.246,.118),(.262,.12),(.268,.11)],bright)
lathe([(.236,.02),(.06,.02),(.04,.03)],(2,[.05,.05,.052]),36)
lathe([(.001,.1),(.03,.1),(.05,.085),(.058,.04)],hub,24)
for lace in [-1,1]:
    for i in range(24):
        a0=i*math.tau/24
        a1=a0+lace*.38
        p0=np.array([.05*math.cos(a0),.05*math.sin(a0),.07 if lace>0 else .04])
        p1=np.array([.234*math.cos(a1),.234*math.sin(a1),.05])
        d=p1-p0;side=np.cross(d,[0,0,1]);side*=.0035/np.linalg.norm(side)
        strip([p0-side,p1-side],[p0+side,p1+side],bright,lace>0)
        strip([p0+side,p1+side],[p0-side,p1-side],bright,lace>0)
for i in range(3):
    a=i*math.tau/3+.3
    row=np.array([[0,0,.104],[.075*math.cos(a),.075*math.sin(a),.104]])
    strip(row,row+[0,0,.012],bright);strip(row+[0,0,.012],row,bright)
# Match the composition to the third row of the concept: axles, lamps, tail
land=np.array([[1.425,.35,-.94],[-1.425,.35,-.94],[2.21,.67,.6],[2.21,.67,-.6],[1.425,0,-.85],[-2.32,.62,-.6]])
def error(c):
    a,e,d,f,ox,oy=c
    x,y,z=land.T;y=y-.59
    u=x*np.cos(a)-z*np.sin(a)
    r=d-u*np.cos(e)-y*np.sin(e)
    pix=np.stack([ox-f*(x*np.sin(a)+z*np.cos(a))/r,oy-f*(y*np.cos(e)-u*np.sin(e))/r],1)
    # the donor wheelbase is fixed, so the proportions cannot match exactly:
    # hold the camera at a concept-like 9 m instead of letting it run to a telephoto
    return (pix-[[578,350],[1030,293],[75,250],[435,243],[585,455],[1100,248]]).ravel()
cam=least_squares(error,[.65,.035,8.995,1680,590,258],bounds=([.4,.001,8.99,850,410,198],[1.2,.16,9,6000,725,300])).x
(out/'fit.json').write_text(json.dumps({'camera':cam.tolist()}))
(out/'candidate.json').write_text(json.dumps(M))
