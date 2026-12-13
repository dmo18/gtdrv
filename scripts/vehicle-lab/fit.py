import numpy as np,json,sys,math
from pathlib import Path

out=Path(sys.argv[1])
M=json.loads(Path(sys.argv[3]).read_text())
B=M['body'];W=M['wheel']={k:[] for k in B}
trim=(2,[.016,.015,.019]);bright=(3,[.7,.7,.71]);wall=(2,[.33,.285,.223]);tire=(5,[.017,.017,.02]);hub=(3,[.3,.3,.31])
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'car-lab'))
from coachwork import strip, roadster_front, fit_views
cfg=json.loads(Path(sys.argv[2]).read_text())
chassis=json.loads(sys.argv[4])
roadster_front(B,cfg,chassis)
def lathe(profile,mat,N=48):
    t=np.linspace(0,math.tau,N+1)
    for i,(r,z) in enumerate(profile):
        row=np.stack([r*np.cos(t),r*np.sin(t),0*t+z],1)
        if i:strip(prev,row,mat,True,W,True)
        prev=row
# Wire wheel, positive Z faces out: tire with a wide whitewall, chrome rim,
# deep dish, two courses of laced spokes and a knock-off spinner
lathe([(.262,.118),(.29,.124),(.323,.122),(.343,.11),(.35,.08),(.35,-.08),(.342,-.112),(.268,-.12)],tire)
if cfg["wheels"]["wall"]:
    lo,hi=cfg["wheels"]["wall"]
    lathe([(lo,.1245),(lo+.004,.1265),(hi-.004,.1265),(hi,.124)],wall)
lathe([(.236,-.1),(.236,.082),(.241,.101),(.25,.118),(.262,.12),(.268,.11)],bright)
lathe([(.001,.04),(.06,.039),(.237,.037)],(2,[.008,.008,.009]),36)
lathe([(.001,.137),(.03,.134),(.05,.11),(.058,.06)],hub,24)
laces=cfg["wheels"]["laces"]
for lace in [-1,1]:
    for i in range(laces):
        a0=i*math.tau/laces
        a1=a0+lace*(.13 if laces<12 else .32)
        p0=np.array([.05*math.cos(a0),.05*math.sin(a0),.098 if lace>0 else .074])
        p1=np.array([.234*math.cos(a1),.234*math.sin(a1),.101])
        d=p1-p0;side=np.cross(d,[0,0,1]);side*=cfg["wheels"].get("spokeWidth",.0031)/np.linalg.norm(side)
        strip([p0-side,p1-side],[p0+side,p1+side],(6,[.85,.74,.59]),lace>0,W)
        strip([p0+side,p1+side],[p0-side,p1-side],(6,[.85,.74,.59]),lace>0,W)
for i in range(3):
    a=i*math.tau/3+.3
    row=np.array([[0,0,.132],[.075*math.cos(a),.075*math.sin(a),.132]])
    strip(row,row+[0,0,.012],bright,False,W);strip(row+[0,0,.012],row,bright,False,W)
from surfaces import cabin, canonicalize
cabin(M,cfg)
# Scale the body and all connected trim together, leaving the chassis wheel track intact.
extent=np.max(np.abs(np.asarray(B['position']).reshape(-1,3)[:,2]))
scale=chassis['width']/(2*extent)
if not .94 < scale < 1.06: raise ValueError('Width correction exceeds six percent')
for name,part in M.items():
    if name!='wheel':
        p=np.asarray(part['position'],float).reshape(-1,3)
        p[:,2]*=scale
        part['position']=p.ravel().tolist()
        n=np.asarray(part['normal'],float).reshape(-1,3)
        if name=='body':
            # Match the hood normals across the triangulated end cap.
            x,y,z=p.T
            def ramp(v):
                u=np.clip(v,0,1)
                return u*u*(3-2*u)
            amount=ramp((x-1.74)/.4)*ramp((.57-abs(z))/.21)*ramp((y-.50)/.095)*(np.array(part['cls'])==0)
            pitch=.27+.24*ramp((x-1.85)/.46)+1.3*ramp((.63-y)/.12)
            slope=np.column_stack((pitch,np.ones_like(y),.08*z-.29*z**3))
            n+=(slope-n)*amount[:,None]
        n[:,2]/=scale
        n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-10)
        part['normal']=n.ravel().tolist()
    canonicalize(part)
report=fit_views(M,cfg,chassis)
(out/'fit.json').write_text(json.dumps(report))
(out/'candidate.json').write_text(json.dumps(M))
