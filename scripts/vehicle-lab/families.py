"""Analytic chassis lofts. X forward, Y up, positive Z outward on the master wheel."""
import sys, math, json
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'car-lab'))
from coachwork import fit_views
from surfaces import canonicalize

out=Path(sys.argv[1])
cfg=json.loads(Path(sys.argv[2]).read_text())
c=json.loads(sys.argv[4])
L,W=c['length']/2,c['width']/2
ax,r,tw=c['ax'],c['wr'],c['tw']
family=cfg['family']
sports,muscle,suv=[family==x for x in ('exotic','classic','utility')]
assert sports or muscle or suv
H=cfg['height']
n=cfg['segments']
assert 24<=n<=64 and n%2==0
model={k:{a:[] for a in ('position','normal','color','cls')} for k in ['body','wheel','glass','lamps']}
paint=(0,[1]*3)
dark=(2,[.006,.008,.012])
trim=(2,[.028,.033,.043])
metal=(3,[.74,.75,.78])
rim=(6,cfg['alloy'])
glass=(4,[.009,.017,.024])
light=(8,[1]*3)
rubber=(5,[.012,.013,.016])
red=(2,[.55,.018,.006])
gold=(3,[.72,.41,.15])
accent=metal if suv or muscle else trim

def unit(a):
    return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1.e-10)

def grid(rows,mat,flip=False,dst='body'):
    """Continuous surface normals, split only at intentional trim boundaries."""
    a=np.asarray(rows,float)
    normals=unit(np.cross(np.gradient(a,axis=1),np.gradient(a,axis=0)))
    if flip: normals*=-1
    p=model[dst]
    def tris(v):
        q=np.stack((v[:-1,:-1],v[:-1,1:],v[1:,1:],v[:-1,:-1],v[1:,1:],v[1:,:-1]),2).reshape(-1,3,3)
        return q[:,::-1] if flip else q
    points=tris(a)
    valid=np.linalg.norm(np.cross(points[:,1]-points[:,0],points[:,2]-points[:,0]),axis=1)>1.e-10
    p['position'].extend(points[valid].ravel().tolist())
    p['normal'].extend(tris(normals)[valid].ravel().tolist())
    count=int(valid.sum())*3
    p['cls'].extend([mat[0]]*count)
    p['color'].extend(mat[1]*count)

def box(pos,sz,mat,dst='body',rot=0):
    for i in range(3):
        for s in (-1,1):
            rows=[]
            for b in (-1,1):
                row=[]
                for a in (-1,1):
                    v=np.roll([s,a,b],i)*np.array(sz)/2
                    x,y,z=v
                    row.append(np.array(pos)+[x*math.cos(rot)-y*math.sin(rot),x*math.sin(rot)+y*math.cos(rot),z])
                rows.append(row)
            grid(rows,mat,s<0,dst)

def ramp(t):
    t=max(0,min(1,t))
    return t*t*(3-2*t)

def bell(x,w): return math.exp(-(x/w)**2)
def flare(x): return bell(abs(x)-ax,.58)
def half(x):
    return W-.009-cfg['waist']*(1-flare(x))-.045*ramp((abs(x)-ax-.2)/(L-ax-.2))
def roll(x): return ramp((abs(x)-L+.234)/.234)
def belt(x):
    return -roll(x)*(.064 if sports else .038)+cfg['belt']+cfg['crown']*flare(x)-cfg['fall']*ramp((x-.63)/(L-.63))+.058*ramp(-x/1.3)
def bend(x,z):
    return x-math.copysign(cfg['sweep']*(abs(z)/W)**3*ramp((abs(x)-ax-.36)/(L-ax-.36)),x)
def hood(x,z):
    t=abs(z)/half(x)
    return belt(x)+.055+(.03+.035*muscle)*bell(t,.39)+.033*bell(t-.73,.13)-.12*max(0,t-.76)
base=cfg['sill']
R=r+.043
xs=sorted(set([L-.048,L-.125,-L+.048,-L+.125]+np.linspace(-L,L,n+1).tolist()+[s*ax+R*math.cos(a) for s in (-1,1) for a in np.linspace(0,math.pi,n//2+1)]))
def foot(x):
    d=abs(abs(x)-ax)
    return r+math.sqrt(max(0,R**2-d**2)) if d<=R+.00001 else base+(r-base)*ramp(1-(d-R)/.032)
def flank(x,t,side):
    z=side*(half(x)+np.interp(t,[0,.13,.38,.72,.92,1],[-.045,-.017,-.03,.007,.009,-.03]))
    return [bend(x,z),foot(x)*(1-t)+(belt(x)+.055)*t,z]
for side in [-1,1]:
    rows=[[flank(x,t,side) for x in xs] for t in [0,.13,.38,.72,.92,1]]
    grid(rows,paint,side<0)
    # Rolled arch lips and the dark wheel well.
    for a in (-ax,ax):
        angles=np.linspace(0,math.pi,n//2+1)
        def arch(radius,offset):
            return [[a+radius*math.cos(t),r+radius*math.sin(t),side*(half(a+radius*math.cos(t))+offset)] for t in angles]
        grid([arch(R,-.06),arch(R,.006),arch(R+.018,.009),arch(R+.032,-.012)],trim if suv else paint,side>0)
        grid([arch(R,-.29),arch(R,-.055)],dark,side<0)
        grid([arch(R,-.29),arch(.003,-.29)],dark,side<0)
    box([0,base+.034,side*(W-.065)],[2*(ax-R),.081,.086],trim)
    box([0,base+.08,side*(W-.026)],[2*(ax-R-.05),.014,.022],accent)
    # Hood and rear deck with a continuous crown.
    deck=[]
    for t in [0,.17,.33,.49,.62,.72,.82,.90,.96]:
        row=[]
        for x in xs:
            z=side*t*(half(x)-.03)
            row.append([bend(x,z),hood(x,z),z])
        deck.append(row)
    grid(deck+[rows[-1]],paint,side>0)
    # Door shut lines and inset handles.
    for x in ([-1.04,.04,.96] if suv else [-.79,.68]):
        line=np.array([flank(x,t,side) for t in [.12,.38,.72,.92,1]])
        line[:,2]+=side*.004
        grid([line,line+[.009,0,0]],dark,side>0)
    for x in ([-.85,.25] if suv else [-.60]):
        p=flank(x,.78,side)
        box(p,[.173,.03,.025],metal if suv else trim)
    if suv:
        box([0,base+.099,side*(W-.032)],[2*(ax-R-.05),.042,.038],metal)
        # Belt trim follows the lower edge of the glazing.
    if sports:
        # Swept duct and a painted turning vane.
        def vent(x,y):
            z=half(x)+np.interp(y,[.16,.36,.58,.74],[-.025,-.023,.019,.004])
            return [x,y,side*z]
        grid([[vent(-.91,.238),vent(-.58,.259),vent(.14,.48)],
              [vent(-.86,.63),vent(-.55,.588),vent(.14,.49)]],dark,side<0)
        for j in range(3):
            box([-.79+j*.067,.435,side*(half(-.65)-.005)],[.024,.244,.04],trim,rot=-.35)
# Underside and curved front and rear fascia.
box([0,base+.022,0],[L*1.87,.05,W*1.33],dark)
for end in [-1,1]:
    x=end*L
    w=half(x)
    h=belt(x)
    def face(z,y,lift=0):
        return [bend(x,z)+end*lift,y,z]
    def panel(points,mat,lift=.01,dst='body'):
        grid([[face(z,lo,lift) for z,lo,hi in points],[face(z,hi,lift) for z,lo,hi in points]],mat,end>0,dst)
    def band(z0,z1,y,thick,mat,lift=.01,dst='body',slope=0):
        panel([(z,y+slope*(z-z0)-thick/2,y+slope*(z-z0)+thick/2) for z in np.linspace(z0,z1,10)],mat,lift,dst)
    # Wrap each cross-section around the corner so the fascia meets the flank.
    for side in [-1,1]:
        ts=[0,.13,.38,.72,.92,1]
        edge=[flank(x,t,side) for t in ts]
        rows=[]
        for t,boundary in zip(ts,edge):
            row=[]
            for f in [0,.17,.33,.49,.62,.72,.82,.90,.96]:
                z=side*f*(w-.03)
                y=base+t*(hood(x,z)-base)
                row.append(face(z,y,-.046*(1-t)**3-.024*t**12))
            rows.append(row+[boundary])
        grid(rows,paint,side*end>0)
        cap=[[face(side*f*(w-.03),hood(x,side*f*(w-.03))) for f in [0,.17,.33,.49,.62,.72,.82,.90,.96]]+[edge[-1]],rows[-1]]
        grid(cap,paint,side*end>0)
    band(-w+.032,w-.032,base+.031,.075,trim,.022)
    band(-w+.03,w-.03,base+.079,.018,accent,.023)
    front=end>0
    if front and sports:
        for sign in [-1,1]:
            a,b=sorted([.033*sign,.642*sign])
            panel([(z,.202,.311+.16*abs(z)) for z in np.linspace(a,b,17)],dark,.024)
            band(a,b,.219,.013,trim,.03)
            a,b=sorted([.673*sign,.813*sign])
            band(a,b,.278,.157,dark,.023)
            for y in [.245,.282,.319]: band(a,b,y,.011,trim,.029)
    if front and suv:
        band(-.51,.51,.783,.597,metal)
        band(-.483,.483,.733,.60,dark,.016)
        for z in np.linspace(-.457,.457,21):
            band(z-.008,z+.008,.732,.532,metal,.023)
        band(-.068,.068,.756,.134,trim,.029)
        band(-.04,.04,.756,.061,gold,.032)
    if front and suv:
        band(-.91,.91,.383,.043,metal,.024)
        band(-.81,.81,.321,.052,dark,.022)
        for sign in [-1,1]:
            a,b=sorted([.56*sign,.875*sign])
            band(a,b,.637,.332,dark,.018)
            for y in [.524,.606,.688,.77]: band(a,b,y,.02,trim,.024)
            band(a,b,.783,.017,light,.027,'lamps')
    if front and muscle:
        band(-.846,.846,h-.084,.268,metal)
        band(-.832,.832,h-.084,.245,dark,.016)
        for y in np.linspace(h-.171,h+.003,7):
            band(-.445,.445,y,.008,trim,.023)
    if not front:
        band(-.844,.844,h-.082,.19,dark)
        band(-.235,.235,h-.319,.137,trim)
        band(-.196,.196,h-.316,.097,metal,.014)
    if front and sports:
        band(-.314,.314,.437,.027,trim,.019)
    if front and muscle:
        band(-.854,.854,.559,.043,metal,.031)
    for side in [-1,1]:
        if front and muscle:
            for center in [.55,.747]:
                for rad,lift,mat in [(.098,.021,metal),(.087,.023,trim),(.07,.026,light)]:
                    panel([(side*center+rad*math.sin(t),h-.083-rad*math.cos(t),h-.083+rad*math.cos(t)) for t in np.linspace(-1.56,1.56,19)],mat,lift,'lamps' if mat==light else 'body')
        else:
            z0,z1=(.523,.872) if front and suv else ((.34,.783) if front else (.18,.814))
            mid=h-(.108 if front and sports else .064 if front else .086)
            slope=.135 if front and sports else .015
            start,stop=sorted([side*z0,side*z1])
            for delta,thick,mat,lift in [(0,.119,dark,.016),(.031,.021,light,.024),(-.022,.013,light,.024)]:
                band(start,stop,mid+delta+(slope*(z1-z0) if side<0 else 0),thick,mat,lift,'lamps' if mat==light else 'body',slope*side)
        if front and muscle:
            a,b=sorted([side*.034,side*(.84 if sports else .77)])
            bottom=base+.111
            top=(h-.174 if sports else h-.27 if muscle else .423)
            panel([(z,bottom+.038*abs(z),top-.045*(abs(z)/.8)**5) for z in np.linspace(a,b,17)],dark,.014)
            for z in np.linspace(a+.05,b-.05,10):
                band(z-.008,z+.008,(bottom+top)/2+.01,max(.036,top-bottom-.098),trim,.021)
        elif not front:
            box([x+.005,base+.124,side*.616],[.069,.095,.253],metal)
            box([x-.015,base+.124,side*.616],[.04,.07,.216],dark)
# Greenhouse. Each longitudinal station defines both side glass and roof.
rear,back,front,screen=cfg['cabin']
width=W*cfg['roofWidth']
def canopy(t):
    x=rear+(screen-rear)*t
    u=min(1,(x-rear)/(back-rear),(screen-x)/(screen-front))
    f=math.sin(u*math.pi*.5) if not suv else 1-(1-u)**1.32
    height=hood(x,0)-.035
    return x,height+(H-height)*f,half(x)*.835*(1-f)+width*f
times=sorted(set([0,1]+[(x-rear)/(screen-rear) for x in (front,back)]+list(np.linspace(0,1,31))))
def top(t,a):
    x,h,w=canopy(t)
    return [x,h-.048*a*a,w*a]
def bottom(t,s):
    x,h,w=canopy(t)
    return [x,belt(x)+.019,s*half(x)*.87]
for i,t in enumerate(times[1:]):
    t0=times[i]
    x,h,w=canopy((t+t0)/2)
    roof=back<=x<=front
    mat=paint if roof else glass
    grid([[top(q,a) for a in np.linspace(-1,1,17)] for q in [t0,t]],mat,False,'body' if roof else 'glass')
    for side in [-1,1]:
        post=t<.14 or t>.932 or (suv and (abs(x)<.078 or abs(x+1.25)<.085))
        def edge(q,k): return np.array(top(q,side))*(1-k)+np.array(bottom(q,side))*k
        for k0,k1,color in [(0,.085,paint),(.085,.928,trim if post else glass),(.928,1,metal if suv else dark)]:
            grid([[edge(q,k) for q in [t0,t]] for k in [k0,k1]],color,side>0,'glass' if color==glass else 'body')
        if not roof:
            grid([[top(q,side*a) for a in [.94,1.]] for q in [t0,t]],paint,side<0)
for s in [-1,1]:
    x=screen-.36
    y=belt(x)+.16
    box([x,y-.069,s*(W-.117)],[.08,.117,.19],dark)
    a=np.linspace(0,math.tau,17)
    grid([[[x+.096*math.cos(t)*math.cos(u),y+.061*math.sin(t),s*(W-.083)+.079*math.sin(u)*math.cos(t)] for u in a] for t in np.linspace(-1.56,1.56,9)],paint,True)
    box([x-.075,y,s*(W-.066)],[.012,.062,.118],metal)
    if suv:
        box([-.82,H-.013,s*width*.85],[2.23,.046,.05],metal)
        for x in [-1.86,.22]: box([x,H-.062,s*width*.85],[.14,.094,.044],trim)
    if muscle:
        for j in range(4):
            x=1.17+.08*j
            box([x,hood(x,.41)+.006,s*.41],[.037,.018,.205],dark)
        # Contrasting bonnet stripes, carried over the raised centre.
        grid([[[x,hood(x,z)+.014,z] for x in np.linspace(screen,L-.014,42)]
              for z in np.linspace(s*.047,s*.228,6)],dark,s>0)
    if sports:
        for i in range(4):
            x=1.31+.064*i
            box([x,hood(x,.535)+.008,s*.535],[.038,.02,.182],trim)
        heel=belt(-L+.22)+.135
        box([-L+.22,heel,s*.48],[.084,.162,.03],dark)
if sports: box([-L+.214,heel+.074,0],[.176,.034,1.79],trim)
# Weld-free rim profile and daylight-visible brake disc. The game instances one wheel.
def turn(profile,mat):
    t=np.linspace(0,math.tau,n+1)
    grid([np.stack([r*a*np.cos(t),r*a*np.sin(t),tw*b+0*t],1) for a,b in profile],mat,True,'wheel')
turn([(.73,.47),(.81,.51),(.925,.498),(.987,.42),(1,.30),(1,-.34),(.965,-.437),(.78,-.486)],rubber)
turn([(.675,-.43),(.675,.417),(.707,.49),(.747,.507),(.777,.484)],rim)
turn([(.745,.51),(.768,.51)],metal)
turn([(.01,.24),(.612,.24),(.632,.218)],(6,[.165]*3))
turn([(.002,.53),(.137,.53),(.198,.488),(.221,.376)],rim)
turn([(.002,.544),(.079,.544)],metal)
for i in range(cfg['spokes']):
    a=math.tau*i/cfg['spokes']
    for offset in ([-.061,.061] if sports or suv else [0]):
        angle=a+offset
        box([r*.452*math.cos(angle),r*.452*math.sin(angle),tw*.444],
            [.556*r,.046*r if sports else .078*r if suv else .164*r,tw*.108],rim,'wheel',angle)
box([-.45*r,.03*r,.31*tw],[r*.192,r*.57,.101*tw],red,'wheel')
extent=max(abs(x) for x in model['body']['position'][2::3])
assert .94<extent/W<1.06
for key,part in model.items():
    if key!='wheel':
        points=np.array(part['position']).reshape(-1,3)
        points[:,2]*=W/extent
        part['position']=points.ravel().tolist()
    canonicalize(part)
report=fit_views(model,dict(cfg,lights={'center':[L,belt(L),.6]}),c)
(out/'fit.json').write_text(json.dumps(report))
(out/'candidate.json').write_text(json.dumps(model))
