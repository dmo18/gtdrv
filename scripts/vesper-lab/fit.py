import json, sys
import numpy as np
from pathlib import Path
out=Path(sys.argv[1])
data=json.loads((out/'source.json').read_text())
B=data['body']
P=np.array(B['position']).reshape(-1,3)
x,y,z=P.T
w=abs(z)
def smooth(t):
    t=np.clip(t,0,1)
    return t*t*(3-2*t)
# Pull the old apron behind the new ducts. Keep the original headlight seats.
mask=smooth((x-1.78)/.28)*smooth((.408-y)/.114)*smooth((y-.12)/.043)
x-=mask*(.202+.052*np.exp(-((w-.37)/.28)**2))
y-=.061*smooth((x-2.04)/.26)*np.exp(-((y-.381)/.11)**2)*np.exp(-(z/.295)**2)
B['position']=P.ravel().tolist()

def strip(A,C,cls,rgb,flip=False):
    for i in range(len(A)-1):
        for tri in [[A[i],A[i+1],C[i]],[C[i],A[i+1],C[i+1]]]:
            if flip: tri.reverse()
            a,b,c=np.array(tri)
            n=np.cross(b-a,c-a)
            if np.linalg.norm(n)<1e-9: continue
            n/=np.linalg.norm(n)
            for v in tri:
                B['position'].extend(v)
                B['normal'].extend(n)
                B['color'].extend(rgb)
                B['cls'].append(cls)
def curve(pts):
    pts=np.array(pts)
    for _ in range(2):
        pts=np.stack((.79*pts+.21*np.roll(pts,-1,axis=0),.21*pts+.79*np.roll(pts,-1,axis=0)),axis=1).reshape(-1,2)
    return np.vstack([pts,pts[0]])
black=[.005,.007,.012]
carbon=[.017,.022,.027]
def face(u,h):
    return 2.362-.36*u-.21*u*u+.04*np.exp(-(u/.104)**2)-.026*(h-.2)
for s in [-1,1]:
    # Clockwise in (width,height), from the inner foot to the upper arch.
    for outline in [
        [(.031,.142),(.05,.224),(.105,.282),(.22,.313),(.36,.338),(.49,.352),(.548,.338),(.635,.194),(.61,.155),(.442,.156),(.189,.147)],
        [(.58,.338),(.733,.37),(.785,.327),(.81,.176),(.766,.153),(.69,.154),(.64,.229)]]:
        q=curve(outline)
        center=q[:-1].mean(axis=0)
        def ring(scale,offset):
            return np.array([(face(u,h)+offset,h,s*u) for u,h in (q-center)*scale+center])
        # Rounded body lip, dark bevel, recessed air tunnel and mesh backing.
        last=ring(1.14,-.101)
        for scale,depth,cls,c in [(1.095,-.009,0,[.61,.65,.67]),(1.05,.003,0,[1,1,1]),(1,.004,0,[.91,.95,1]),(.976,-.003,2,carbon),(.93,-.026,2,black),(.79,-.091,2,carbon)]:
            loop=ring(scale,depth)
            strip(last,loop,cls,c,s<0)
            last=loop
        strip(last,np.tile(last[:-1].mean(axis=0),(len(last),1)),2,black,s<0)
    # Upturned outer fins and carbon splitter with a shallow central notch.
    u=np.linspace(0,.862,45)
    lip=np.array([(face(t,.14)+.053-.066*np.exp(-(t/.105)**2),.126+.037*(t/.862)**10,s*t) for t in u])
    back=lip-[.249,-.008,0]
    strip(back,lip,2,carbon,s>0)
    bottom=lip-[.006,.024,0]
    strip(lip,bottom,2,black,s<0)
    strip(bottom,back-[0,.022,0],2,black,s>0)
    # Thin central painted keel tapering to the splitter.
    stations=[(.135,.012,2.359),(.16,.026,2.381),(.245,.054,2.38),(.30,.114,2.366),(.34,.19,2.339),(.363,.22,2.312)]
    last=None
    for h,r,fx in stations:
        row=np.array([(fx-.087*t*t*r/.19,h+.022*t*t,s*r*t) for t in np.linspace(0,1,12)])
        if last is not None: strip(last,row,0,[.9,.97,1],s>0)
        last=row
report=dict(camera=[.7036230601090578,.02667166759601357,8.508747400677546,2168.0523631226265,630.1132241496832,230.98962426328913])
(out/'fit.json').write_text(json.dumps(report))
(out/'candidate.json').write_text(json.dumps(data))
