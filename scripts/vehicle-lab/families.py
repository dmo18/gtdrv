"""Analytic chassis lofts. X forward, Y up, positive Z outward on the master wheel."""
import sys, math, json
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'car-lab'))
from coachwork import fit_views
from surfaces import canonicalize
from qa import check

out=Path(sys.argv[1])
cfg=json.loads(Path(sys.argv[2]).read_text())
c=json.loads(sys.argv[4])
L,W=c['length']/2,c['width']/2
ax,r,tw=c['ax'],c['wr'],c['tw']
family=cfg['family']
sports,muscle,suv=[family==x for x in ('exotic','classic','utility')]
assert sports or muscle or suv
kit=cfg.get('performance')
if kit is not None:
    assert sports and isinstance(kit,dict), 'Performance trim requires an exotic chassis'
    depth=kit.get('grilleDepth',0)
    assert 0<=depth<=.055 and isinstance(kit.get('satinHood',False),bool)
    for key,cap in [('haunch',.09),('powerDome',.1),('ducktail',.09)]:
        assert 0<=kit[key]<=cap, key
    for key,cap in [('extractors',6),('projectors',3)]:
        assert type(kit[key]) is int and 1<=kit[key]<=cap, key
street=cfg.get('streetPack')
if street is not None:
    assert muscle and isinstance(street,dict), 'Street trim requires a classic chassis'
    for key,cap in [('scoop',.15),('grilleDepth',.06),('spoiler',.12)]:
        assert 0<=street[key]<=cap, key
    assert isinstance(street['sideStripe'],bool)
tuned=bool(kit or street)
H=cfg['height']
acc0=cfg.get('accessories',{})
# Roof rack (wagon): the roof sits the rack's height under the overall height.
rack=float(acc0.get('roofRack',0) or 0)
assert 0<=rack<=.16, 'roof rack height'
# Load bodies: blind closes the side glass behind x (panel van); cargo draws a
# separate box behind the cab (box truck) up to the overall height, the cab
# roof at roofHeight.
blind=cfg.get('blind')
cargo=cfg.get('cargo')
assert not (cargo and rack) and (cargo is None or ('roofHeight' in cfg and cargo['floor']<cfg['height']-1))
H=cfg.get('roofHeight',cfg['height']-rack)
n=cfg['segments']
assert 24<=n<=64 and n%2==0
model={k:{a:[] for a in ('position','normal','color','cls')} for k in ['body','wheel','glass','lamps']}
paint=(0,[1]*3)
dark=(2,[.006,.008,.012])
trim=(2,[.028,.033,.043])
metal=(3,[.74,.75,.78])
rim=(6,cfg['alloy'])
glass=(4,[.04,.065,.08])
light=(8,[1]*3)
rubber=(5,[.012,.013,.016])
red=(2,[.55,.018,.006])
gold=(3,[.72,.41,.15])
accent=metal if suv or muscle else trim
bars=cfg.get('grilleBars',8 if street else 21 if suv else 3)
assert type(bars) is int and 2<=bars<=(12 if street else 25 if suv else 5)
bright=trim if cfg.get('blackout',False) else metal
lampY=cfg.get('lampY')  # production head lamp centre height (auto.mjs fit), or None

def unit(a):
    return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1.e-10)

def grid(rows,mat,flip=False,dst='body',seam=None):
    """Continuous surface normals, split only at intentional trim boundaries."""
    a=np.asarray(rows,float)
    normals=unit(np.cross(np.gradient(a,axis=1),np.gradient(a,axis=0)))
    # A row collapsed to a point (lens centre, cap tip) takes its neighbour row's mean normal,
    # so poles shade as a smooth dome instead of a dark fan.
    for i in range(len(a)):
        bad=np.linalg.norm(normals[i],axis=1)<1e-6
        if bad.any():
            j=i+1 if i+1<len(a) else i-1
            normals[i][bad]=normals[j][bad] if not bad.all() else unit(normals[j].mean(0)[None])[0]
    if flip: normals*=-1
    if seam is not None:
        # Match the deck tangent at the rolled front edge without welding trim.
        normals[-1,:-1]=seam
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
    u=ramp((abs(x)-L+SEC['corner'])/SEC['corner'])
    return plan(x)-SEC['corner']*.5*(1-math.sqrt(max(0,1-u*u)))-PAD
def plan(x):
    if kit:
        return W-.009-cfg['waist']*(1-flare(x))-.074*ramp((abs(x)-ax-.18)/(L-ax-.18))
    return W-.009-cfg['waist']*(1-flare(x))-.045*ramp((abs(x)-ax-.2)/(L-ax-.2))
def roll(x): return ramp((abs(x)-L+.234)/.234)
def belt(x):
    return belt0(x)-cfg.get('noseDrop',0)*ramp((x-cfg['cabin'][3]+.05)/.45)
def belt0(x):
    # noseDrop (fitted from the production car): the hood and nose sit this much
    # lower ahead of the windscreen, so the front is not bulbous.
    if street:
        return (cfg['belt']+cfg['crown']*flare(x)+.096*ramp(-x/1.33)
                -cfg['fall']*ramp((x-.8)/(L-.8))-.021*roll(x))
    return -roll(x)*(.064 if sports else .038)+cfg['belt']+cfg['crown']*flare(x)-cfg['fall']*ramp((x-.63)/(L-.63))+.058*ramp(-x/1.3)
def bend(x,z,y=None):
    # Profile rake: bumpers roll back above and below their centre line near both ends.
    if y is not None:
        x-=math.copysign(SEC['rake']*((y-.5*(cfg['sill']+cfg['belt']))/.45)**2*ramp((abs(x)-L+.45)/.45),x)
    return bend0(x,z)
def bend0(x,z):
    if tuned:
        return x-math.copysign(cfg['sweep']*(abs(z)/W)**2*ramp((abs(x)-ax-R)/(L-ax-R)),x)
    return x-math.copysign(cfg['sweep']*(abs(z)/W)**3*ramp((abs(x)-ax-.36)/(L-ax-.36)),x)
def hood(x,z):
    t=abs(z)/half(x)
    if bedFloor is not None and -L+.11<x<cfg['cabin'][0]-.07 and t<.85:
        return bedFloor
    if street:
        # Keep the hood low between the arch peaks and sweep the quarters upward.
        y=belt(x)+.055+.052*(1-t*t)-.065*flare(x)*(1-ramp((t-.45)/.35))
        return y+.032*bell(t-.795,.115)+.029*ramp((x-.35)/.66)*ramp((L-x)/.43)*ramp((.58-t)/.19)
    if kit:
        # Decouple the hood from the wheel arch peaks. Raise the rear deck into a lip.
        y=belt(x)+.055
        y+=kit['ducktail']*ramp((-x-L+.29)/.29)*(1-ramp((t-.62)/.35))
        y+=kit['haunch']*flare(x)*(bell(t-.795,.168)-.94)
        y+=kit['powerDome']*ramp((x-.26)/.6)*ramp((L-x)/.73)*ramp((.52-t)/.21)
        # Continuous shoulder above the lamp, with space for the rolled nose.
        y+=.047*ramp((x-L+.36)/.36)*ramp((t-.26)/.46)*(1-ramp((t-.88)/.12))
        return y+.039*(1-t*t)-.029*ramp((t-.84)/.16)
    return belt(x)+.055+(.03+.035*muscle)*bell(t,.39)+.033*bell(t-.73,.13)-.12*max(0,t-.76)
base=cfg['sill']
bedFloor=cfg['belt']-cfg['accessories']['bed'] if isinstance(cfg.get('accessories',{}).get('bed'),(int,float)) and cfg['accessories']['bed'] is not True else None
SECTION={
    'classic':dict(bow=.06,bump=.03,rim=.76,archGap=.034,tuck=.085,swell=.02,fenderF=.055,fenderR=.075,lip=.022,crease=.86,roll=.05,endTuck=.08,rake=0.07,corner=.32),
    'exotic':dict(bow=.07,bump=.02,rim=.8,archGap=.03,tuck=.09,swell=.014,fenderF=.05,fenderR=.09,lip=.016,crease=.84,roll=.06,endTuck=.09,rake=0.09,corner=.4),
    'utility':dict(bow=.045,bump=.035,rim=.64,archGap=.05,tuck=.055,swell=.012,fenderF=.05,fenderR=.05,lip=.04,crease=.9,roll=.03,endTuck=.06,rake=0.05,corner=.26),
}
SEC={**SECTION[family],**cfg.get('body',{})}
R=r+SEC['archGap']
xs=sorted(set([L-.048,L-.125,-L+.048,-L+.125]+([-L+.1,-L+.12,cfg['cabin'][0]-.08,cfg['cabin'][0]-.06] if bedFloor is not None else [])+np.linspace(-L,L,n+1).tolist()+[s*ax+R*math.cos(a) for s in (-1,1) for a in np.linspace(0,math.pi,n//2+1)]))
if tuned:
    xs=sorted(set(xs+[s*(ax+d*(R+.033)) for s in [-1,1] for d in [-1,1]]))
def foot(x):
    d=abs(abs(x)-ax)
    return r+math.sqrt(max(0,R**2-d**2)) if d<=R+.00001 else base+(r-base)*ramp(1-(d-R)/.032)
# Cross-section body (V7). Each longitudinal station is a sculpted section from the
# rocker (t=0, on the sill or the arch lip) to the shoulder roll (t=1, meeting the deck).
# The outward offset from the plan width is a sum of smooth, family-tuned terms:
# rocker tuck-under, lower-body swell, front fender and rear haunch bulges centred
# over each axle, a flared arch lip, a defined shoulder crease and the roll into the deck.
SECT=[0,.08,.2,.36,.52,.66,.78,SEC['crease'],.95,1]
def smooth(a,b,t):
    u=min(1,max(0,(t-a)/(b-a)))
    return u*u*(3-2*u)
def archness(x):
    return 1-smooth(R*.7,R*.7+.3,abs(abs(x)-ax))
def offset(x,t):
    a=archness(x)
    end=ramp((abs(x)-L+.5)/.5)
    d=-SEC['tuck']*(1-a)*(1-smooth(0,.24,t))*(1+end)
    d+=SEC['lip']*a*(1-smooth(0,.16,t))
    d+=SEC['swell']*smooth(.05,.5,t)
    d+=(SEC['fenderF'] if x>0 else SEC['fenderR'])*a*math.exp(-((t-.6)/.24)**2)
    d-=SEC['endTuck']*end*end*(1-t)**2
    c=SEC['crease']
    if t>c:
        k=smooth(c,1,t)
        d=d*(1-k)-.03*k-SEC['roll']*math.sin(math.pi*k)*.35
    return d
# Keep the widest point (fender peaks) inside the chassis width.
PAD=max(0,max(offset(xx,t) for xx in (ax,-ax) for t in np.linspace(0,1,41))-.009)
def flank(x,t,side):
    z=side*(half(x)+offset(x,t))
    if tuned:
        z-=side*.038*bell(x-.17,.81)*bell(t-.38,.21)
    y=foot(x)*(1-t)+(belt(x)+.055)*t
    return [bend(x,z,y),y,z]
seams={}
stations=[0,.15,.32,.415,.52,.64,.74,.82,.91,.976] if kit else [0,.17,.33,.49,.62,.72,.82,.849,.851,.90,.96] if bedFloor is not None else [0,.17,.33,.49,.62,.72,.82,.90,.96]
for side in [-1,1]:
    rows=[[flank(x,t,side) for x in xs] for t in SECT]
    crease=SECT.index(SEC['crease'])
    grid(rows[:crease+1],paint,side<0)
    grid(rows[crease:],paint,side<0)
    # Door cut lines (doors: 2 or 4): a thin dark ribbon just proud of the skin from
    # the rocker to the shoulder crease, so a four-door reads as one at a glance.
    if cfg.get('doors'):
        rr,bb,ff,ss=cfg['cabin']
        cuts=[min(ss-.03,ax-R-.03)]
        if cfg['doors']==4:
            cuts+=[bb+(ff-bb)*cfg.get('pillar',.45),max(-ax+R+.03,rr+.12)]
        else:
            cuts+=[max(-ax+R+.03,bb+(ff-bb)*.1)]
        for cx in cuts:
            def cut(x,t): return [p+(side*.004 if k==2 else 0) for k,p in enumerate(flank(x,t,side))]
            grid([[cut(cx-.006,t),cut(cx+.006,t)] for t in SECT[1:crease+1]],dark,side<0)
    # Rolled arch lips and the dark wheel well.
    for a in (-ax,ax):
        angles=np.linspace(0,math.pi,n//2+1)
        def arch(radius,lift):
            return [[a+radius*math.cos(t),r+radius*math.sin(t),side*(half(a+radius*math.cos(t))+offset(a+radius*math.cos(t),0)+lift)] for t in angles]
        grid([arch(R,-.06),arch(R,.006),arch(R+.018,.009),arch(R+.032,-.012)],trim if suv else paint,side>0)
        if tuned:
            # Close the gap between the outer lip and liner, including the arch legs.
            grid([arch(R,-.29),arch(R,.006)],dark,side>0)
            for edge in [-1,1]:
                x=a+edge*R
                grid([[[x+edge*k,y,side*(half(x)-d)] for d in [.29,.036,-.001]]
                      for y,k in [(base,.033),(r,0)]],dark,edge*side>0)
        else:
            grid([arch(R,-.29),arch(R,-.055)],dark,side<0)
        grid([arch(R,-.29),arch(.003,-.29)],dark,side<0)
    if tuned:
        # Wrap the splitter into the fender and pick up the amber side marker.
        def strip(x0,x1,t0,t1,mat):
            def point(x,t):
                q=flank(x,t,side)
                q[2]+=side*.005
                return q
            grid([[point(x,t) for x in np.linspace(x0,x1,15)] for t in (t0,t1)],mat,side<0)
        strip(ax+R+.033,L,0,.126,dark)
        strip(ax+R+.069,ax+R+.232,.687,.721,(1,[.96,.19,.008]))
        # Tapered rocker blade with raised ends.
        for low,high,mat in [(.0,.072,dark),(.072,.084,rim)]:
            grid([[[x,base+k+.067*(x/.98)**6,side*(half(x)+.014)] for x in np.linspace(-.98,.98,25)]
                  for k in [low,high]],mat,side<0)
    else:
        # Rocker panel seated on the tucked lower section.
        zc=min(half(x) for x in np.linspace(R-ax,ax-R,9))+offset(0,0)-.012
        box([0,base+.034,side*zc],[2*(ax-R),.081,.086],trim)
        box([0,base+.08,side*(zc+.033)],[2*(ax-R-.05),.014,.022],accent)
    # Hood and rear deck with a continuous crown.
    deck=[]
    for t in stations:
        row=[]
        for x in xs:
            z=side*t*(half(x)-.03)
            setback=.054*ramp((x-L+.16)/.16)*(1-t**12) if kit else 0
            row.append([bend(x,z,hood(x,z))-setback,hood(x,z),z])
        deck.append(row)
    grid(deck+[rows[-1]],paint,side>0)
    if kit:
        surface=np.array(deck+[rows[-1]])
        tangent=surface[:,-1]-surface[:,-2]
        across=np.gradient(surface[:,-1],axis=0)
        seams[side]=unit(np.cross(tangent,across))[:-1]*(-side)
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
    if street and street['sideStripe']:
        # Follow the crease over the wheel arches, widening toward the tail.
        def stripe(x,k):
            height=belt(x)+.055-foot(x)
            inset=.079+(.012+.061*ramp((.84-x)/2.46))*k
            t=1-inset/height
            pt=flank(x,t,side)
            pt[2]+=side*.009
            return pt
        run=[x for x in xs if -L+.06<x<.917]
        for low,high in [(0,.78),(.93,1.04)]:
            grid([[stripe(x,k) for x in run] for k in [low,high]],dark,side>0)
    if kit:
        # The fender exit follows the actual door surface, including its undercut.
        def gill(t,f,d):
            x=.925-.17*(1-t)-f*(.042+.32*t)
            p=flank(x,t,side)
            p[2]+=side*d
            return p
        levels=[.22,.38,.72,.823]
        grid([[gill(t,u,.008) for u in np.linspace(0,1,7)] for t in levels],dark,side>0)
        for u in [.12,.39,.66]:
            grid([[gill(t,u,.019),gill(t,u+.072,.009)] for t in [.34,.38,.72,.78]],trim,side>0)

    elif sports and cfg.get('sideVent',True):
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
    # Fascia parts are laid out on the uncornered nose; scale them into the rounded plan.
    fk=half(x)/plan(x)
    def inside(y):
        # Half width of the nose skin at height y: the flank tucks in towards the
        # rocker, so lamps and intakes laid on the flat nose are kept inside it.
        t=min(1,max(0,(y-foot(x))/(belt(x)+.055-foot(x))))
        return abs(flank(x,t,1)[2])-.07
    def skin(z,y):
        # The nose skin's own setback at this height (matches the rows below), so
        # lamps and intakes sit on the skin instead of floating ahead of it.
        t=min(1,max(0,(y-base)/max(.05,hood(x,z)-base)))
        if street and end>0: return -.02*(1-t)**3
        if kit and end>0: return -.046*(1-t)**3-.012*t**6
        return -.046*(1-t)**3-.024*t**12
    def face(z,y,lift=0,raw=False):
        if not raw:
            # Soft knee: unchanged well inside, compressed (never merged) near the edge.
            a,m=abs(z*fk),inside(y)
            if a>.8*m: a=.8*m+.2*m*math.tanh((a-.8*m)/(.2*m))
            z=math.copysign(a,z)
            lift+=skin(z,y)
        f=min(1,abs(z)/w)
        sculpt=SEC['bow']*(.2-f*f)+SEC['bump']*(math.exp(-((y-base-.2)/.085)**2)*(1-f**4)-.6)
        return [bend(x,z,y)+end*(lift+sculpt),y,z]
    def panel(points,mat,lift=.01,dst='body'):
        grid([[face(z,lo,lift) for z,lo,hi in points],[face(z,hi,lift) for z,lo,hi in points]],mat,end>0,dst)
    def band(z0,z1,y,thick,mat,lift=.01,dst='body',slope=0):
        panel([(z,y+slope*(z-z0)-thick/2,y+slope*(z-z0)+thick/2) for z in np.linspace(z0,z1,10)],mat,lift,dst)
    # Wrap each cross-section around the corner so the fascia meets the flank.
    for side in [-1,1]:
        ts=SECT
        edge=[flank(x,t,side) for t in ts]
        rows=[]
        for t,boundary in zip(ts,edge):
            row=[]
            for f in stations:
                # Stations stay inside the flank at this height (no fold at a tucked rocker).
                z=side*f*min(w-.03,abs(boundary[2])-.01)
                y=base+t*(hood(x,z)-base)
                if street and end>0:
                    recess=street['grilleDepth']*ramp((.88-abs(z))/.1)*ramp((y-.42)/.112)
                    if t==1: recess=0
                    row.append(face(z,y,-.02*(1-t)**3-recess,raw=True))
                elif kit and end>0:
                    # Quarter round in profile fading to zero at the fender seam.
                    blend=1-f**12
                    y-=.042*blend*t**3
                    # Sink the backing behind the central radiator, retaining the crash bar.
                    recess=depth*ramp((.62-abs(z))/.13)*ramp((.49-y)/.084)*ramp((y-.13)/.065)
                    row.append(face(z,y,-.046*(1-t)**3-.012*t**6-recess,raw=True))
                else:
                    row.append(face(z,y,-.046*(1-t)**3-.024*t**12,raw=True))
            rows.append(row+[boundary])
        if kit and end>0:
            for angle in np.linspace(0,math.pi/2,5)[1:]:
                strip=[]
                for f in stations:
                    z=side*f*(w-.03)
                    k=1-f**12
                    strip.append(face(z,hood(x,z)-.042*k*(1-math.sin(angle)),
                                      -.054*k+(.054*k-.012)*math.cos(angle),raw=True))
                rows.append(strip+[edge[-1]])
            grid(rows,paint,side>0,seam=seams[side])
            continue
        grid(rows,paint,side*end>0)
        cap=[[face(side*f*(w-.03),hood(x,side*f*(w-.03)),raw=True) for f in stations]+[edge[-1]],rows[-1]]
        if not street: grid(cap,paint,side*end>0)
    band(-w+.032,w-.032,base+.031,.075,trim,.022)
    band(-w+.03,w-.03,base+.079,.018,accent,.023)
    front=end>0
    if street:
        # Wraparound grille and tail panel follow the bumper curvature.
        def surround(z0,z1,lo,hi,bevel,depth,mat):
            ring=[]
            for z,y,u,v in [(z1,lo,1,-1),(z1,hi,1,1),(z0,hi,-1,1),(z0,lo,-1,-1)]:
                for a in np.linspace(0,math.pi/2,5):
                    b=a if u*v<0 else math.pi/2-a
                    ring.append((z-u*bevel*(1-math.sin(b)),y-v*bevel*(1-math.cos(b))))
            ring.append(ring[0])
            def loop(k,d):
                return [face(z-math.copysign(k,z-(z0+z1)/2),y-math.copysign(k,y-(lo+hi)/2),d) for z,y in ring]
            grid([loop(0,-.012),loop(.006,.017)],trim,end>0)
            grid([loop(.006,.017),loop(.015,.022),loop(.023,.021)],mat,end>0)
            grid([loop(.023,.021),loop(.044,depth)],trim,end>0)
            band(z0+.022,z1-.022,(lo+hi)/2,hi-lo-.042,dark,depth)
        if front:
            mid=h-.115
            backDepth=.008-street['grilleDepth']*.47
            surround(-.849,.849,mid-.149,mid+.149,.07,backDepth,bright)
            for y in np.linspace(mid-.097,mid+.097,bars):
                band(-.401,.401,y,.007,trim,.003)
            for z in np.linspace(-.38,.38,13):
                band(z-.005,z+.005,mid,.182,trim,.006)
            # Wrap the bumper ends into the fenders instead of leaving open edges.
            grid([[face(z,y,lift) for z in np.linspace(-.852,.852,39)]
                  for y,lift in [(.441,-.022),(.455,.032),(.487,.037),(.512,.023),(.517,-.023)]],paint,True)
            band(-.854,.854,.453,.018,metal,.039)
            # Lower cooling opening with angled end walls.
            panel([(z,.216+.02*(abs(z)/.55)**4,.421-.012*(z/.55)**2)
                   for z in np.linspace(-.545,.545,25)],dark,.009)
            for y in [.255,.298,.341,.384]:
                band(-.534,.534,y,.012,trim,.019)
            grid([[face(z,y,lift) for z in np.linspace(-.839,.839,35)]
                  for y,lift in [(base,-.046),(base,.038),(base+.035,.044),(base+.063,-.016)]],dark,True)
            for sign in [-1,1]:
                for center in [.51,.716]:
                    def halo(radius,d):
                        return [face(sign*(center+radius*math.cos(a)),mid+radius*math.sin(a),d)
                                for a in np.linspace(0,math.tau,25)]
                    grid([halo(.103,backDepth),halo(.1,.021)],dark,sign>0)
                    grid([halo(.1,.021),halo(.091,.023)],metal,sign>0)
                    grid([halo(.091,.023),halo(.085,.017),halo(.076,.021)],dark,sign>0)
                    grid([halo(.076,.021),halo(.064,.022)],light,sign>0,'lamps')
                    grid([halo(.064,.022),halo(.048,.004),halo(.033,-.004),halo(.023,.019)],metal,sign>0)
                    grid([halo(.023,.019),halo(0,.022)],light,sign<0,'lamps')
                a,b=sorted([sign*.582,sign*.782])
                surround(a,b,.245,.399,.048,.012,trim)
                band(a+.034,b-.034,.328,.038,(1,[1,.224,.009]),.022)
            # Small split chevron in the grille.
            for sign in [-1,1]:
                panel(sorted([(sign*z,mid-.028+z*.56,mid-.006+z*.56) for z in [0,.103]]),metal,.027)
        else:
            surround(-.824,.824,h-.23,h+.002,.068,.011,trim)
            band(-.842,.842,h-.272,.041,metal,.031)
            band(-.212,.212,.479,.108,trim,.023)
            band(-.797,.797,.256,.173,dark,.018)
            for sign in [-1,1]:
                for z in [.327,.509,.691]:
                    a,b=sorted([sign*(z-.071),sign*(z+.071)])
                    band(a,b,h-.114,.136,red,.02)
                    band(a+.01,b-.01,h-.106,.077,light,.024,'lamps')
                for z in [.527,.681]:
                    def pipe(rad,d):
                        return [face(sign*z+rad*math.cos(t),.261+rad*math.sin(t),d) for t in np.linspace(0,math.tau,17)]
                    grid([pipe(.066,.009),pipe(.066,.041),pipe(.054,.041)],metal)
                    grid([pipe(.054,.041),pipe(0,.022)],dark)
        continue
    if kit and front:
        # Cross sections of each duct, from shadowed core to the painted outer bevel.
        def duct(sections):
            for sign in ([1] if sections[0][0]<0 else [-1,1]):
                ring=[(z,lo) for z,lo,hi in sections]+[(z,hi) for z,lo,hi in sections[::-1]]
                # Round each corner with a short quadratic arc.
                smooth=[]
                for j,v in enumerate(ring):
                    corner=np.array(v)
                    def inset(neighbor):
                        delta=np.array(neighbor)-corner
                        return corner+delta*min(.32,.025/max(1e-6,np.linalg.norm(delta)))
                    a,b=inset(ring[j-1]),inset(ring[(j+1)%len(ring)])
                    smooth.extend([a,(a+2*corner+b)/4,b])
                smooth.append(smooth[0])
                cz=(sections[0][0]+sections[-1][0])/2
                cy=(sections[1][1]+sections[1][2])/2
                def loop(scale,lift):
                    return [face(sign*(cz+scale*(z-cz)),cy+scale*(y-cy),lift) for z,y in smooth]
                back=.006-depth*.76 if sections[0][0]<0 else .006
                grid([loop(0,back),loop(.84,back)],dark,sign<0)
                grid([loop(.84,back),loop(.94,.029)],trim,sign<0)
                grid([loop(.94,.029),loop(.966,.032),loop(1,.029),loop(1.09,.008),loop(1.14,-.012)],paint,sign<0)
        center=[(0,.193,.407),(.17,.193,.405),(.326,.197,.402),(.414,.211,.392),(.492,.352,.387)]
        duct([(-z,a,b) for z,a,b in center[:0:-1]]+center)
        duct([(.539,.247,.378),(.578,.209,.399),(.736,.208,.422),(.762,.252,.39)])
        for sign in [-1,1]:
            def blade(a,b,y,size,mat,lift=.02,slope=0,dst='body'):
                panel(sorted([(sign*z,y+slope*(z-a),y+slope*(z-a)+size) for z in np.linspace(a,b,9)]),mat,lift,dst)
            # Staggered vertical fins behind three forward-facing, chamfered blades.
            for z in np.linspace(.023,.391,9):
                panel(sorted([(sign*q,.224,.378) for q in (z-.004,z+.004)]),trim,.011-depth*.54)
            for y in (np.linspace(.239,.353,bars) if bars!=3 else [.239,.296,.353]):
                def vane(d,h):
                    return [face(sign*z,y+h,d) for z in np.linspace(0,.386+(y-.239)*.39,7)]
                grid([vane(.01-depth*.42,-.008),vane(.018,0),vane(.018,.007),vane(.01-depth*.42,.011)],(9,[.009,.012,.016]),sign>0)
                grid([vane(.019,.005),vane(.019,.009)],rim,sign>0)
            for y in [.25,.303,.356]:
                blade(.58,.735,y,.014,rim,.026,.1)
            # One swept housing with a continuous eyebrow, recessed projector
            # cups, polished rings and a domed optical core.
            pocket=[(.295,.473,.483),(.39,.451,.526),(.495,.448,.551),
                    (.68,.46,.585),(.734,.482,.588),(.766,.546,.578)]
            outline=[(z,lo) for z,lo,hi in pocket]+[(z,hi) for z,lo,hi in pocket[::-1]]
            outline.append(outline[0])
            def bezel(scale,d):
                return [face(sign*(.562+(z-.562)*scale),.514+(y-.514)*scale,d) for z,y in outline]
            grid([bezel(.97,.009),bezel(1,.018),bezel(1.05,.016),bezel(1.09,-.02)],paint,sign<0)
            grid([bezel(.86,.001),bezel(.97,.009)],trim,sign<0)
            grid([bezel(0,.002),bezel(.87,.002)],dark,sign<0)
            # Light guide wraps the outer corner and returns under the optics.
            guide=[(.35,.488),(.413,.524),(.665,.569),(.736,.57),(.706,.491),(.64,.481)]
            grid([[face(sign*(z+dz),y+dy,.02) for (z,y),(dz,dy) in zip(guide,offsets)]
                  for offsets in [[(0,0)]*6,[(0,-.006),(0,-.014),(0,-.014),(-.022,-.014),(-.01,.012),(0,.006)]]],light,sign<0,'lamps')
            count=kit['projectors']
            for z in np.linspace(.63,.478,count) if count>1 else [.566]:
                y=.489+.108*(z-.478)
                def lens(radius,lift):
                    return [face(sign*(z+radius*math.cos(t)),y+radius*math.sin(t),lift)
                            for t in np.linspace(0,math.tau,17)]
                grid([lens(.036,.003),lens(.031,.012),lens(.027,.014)],metal,sign>0)
                grid([lens(.027,.014),lens(.022,.005),lens(.016,.013)],(4,[.04,.085,.145]),sign>0)
                grid([lens(.016,.013),lens(.01,.016),lens(0,.017)],light,sign>0,'lamps')
            # Two swept metal inlays above the grille.
            blade(.001,.071,.429,.014,metal,.011,.25)
        # Continuous splitter wraps into both corner vents.
        grid([[face(z,base+dy+.02*(z/.79)**4,depth) for z in np.linspace(-.79,.79,39)]
              for dy,depth in [(0,.014),(.008,.045),(.036,.045),(.056,-.018)]],dark,True)
        if cfg.get('fascia')=='modern':
            # Modern muscle identity: a chrome frame round the radiator and a lit
            # bar joining the head lamps across its top (the sports car has neither).
            for y in [.205,.395]: band(-.67,.67,y,.026,metal,.03)
            for sign in [-1,1]: band(*sorted([.63*sign,.69*sign]),.3,.216,metal,.03)
            band(-.34,.34,.425,.026,light,.034,'lamps')
        continue
    if front and sports:
        for sign in [-1,1]:
            a,b=sorted([.033*sign,.642*sign])
            panel([(z,.202,.311+.16*abs(z)) for z in np.linspace(a,b,17)],dark,.024)
            band(a,b,.219,.013,trim,.03)
            a,b=sorted([.673*sign,.813*sign])
            band(a,b,.278,.157,dark,.023)
            for y in [.245,.282,.319]: band(a,b,y,.011,trim,.029)
    if front and suv:
        top=hood(x,0)-.03
        if bedFloor is not None:
            # Pickup: tall framed grille with two heavy bars, stacked lamps with a C-shaped
            # light guide, and a full-width steel bumper with a dark centre step.
            g0,g1=base+.2,top
            band(-.46,.46,(g0+g1)/2,g1-g0,bright,.012)
            band(-.4,.4,(g0+g1)/2,g1-g0-.07,dark,.018)
            for y in np.linspace(g0+.12,g1-.12,6): band(-.39,.39,y,.012,trim,.022)
            for y in [g0+(g1-g0)*.36,g0+(g1-g0)*.68]: band(-.42,.42,y,.06,bright,.03)
            band(-.92,.92,base+.08,.12,metal,.03)
            band(-.36,.36,base+.08,.05,dark,.036)
            for sign in [-1,1]: box([x+.035,base+.04,sign*.5],[.05,.04,.05],red)
        else:
            # SUV: wide low grille with three chrome blades, a light bar that joins slim
            # corner headlamps, and a body-colour bumper over a dark intake and skid plate.
            g0,g1=base+.27,top-.08
            band(-.46,.46,(g0+g1)/2,g1-g0,bright,.012)
            band(-.42,.42,(g0+g1)/2,g1-g0-.05,dark,.018)
            for y in np.linspace(g0+.08,g1-.08,3): band(-.42,.42,y,.045,bright,.026)
            band(-.07,.07,(g0+g1)/2,.09,trim,.032)
            for sign in [-1,1]:
                panel([(z,base+.15,base+.2) for z in np.linspace(*sorted([.68*sign,.8*sign]),5)],light,.02,'lamps')
            band(-.6,.6,base+.12,.13,dark,.02)
            band(-.32,.32,base+.04,.05,metal,.024)
    if not front and suv:
        # Tailgate: chrome handle bar between the lamps, plate recess, dark bumper and step.
        top=hood(x,0)-.03
        band(-.5,.5,top-.16,.035,bright,.016)
        band(-.86,.86,base+.12,.15,dark,.008)
        band(-.4,.4,base+.2,.03,metal,.012)
    if front and muscle:
        band(-.846,.846,h-.084,.268,metal)
        band(-.832,.832,h-.084,.245,dark,.016)
        for y in np.linspace(h-.171,h+.003,7):
            band(-.445,.445,y,.008,trim,.023)
    if kit and not front:
        band(-.79,.79,base+.101,.192,dark,.009)
    if not front:
        band(-.844,.844,h-.082,.19,dark)
        band(-.235,.235,h-.319,.137,trim)
        band(-.196,.196,h-.316,.097,metal,.014)
    if front and sports:
        band(-.314,.314,.437,.027,trim,.019)
    fascia=cfg.get('fascia')
    if not front and (fascia or suv):
        top=hood(x,0)-.03
        if suv:
            # Tall corner lamps framing the tailgate.
            for sign in [-1,1]:
                band(*sorted([.78*sign,.9*sign]),(base+.45+top-.06)/2,top-.06-base-.45,dark,.016)
                band(*sorted([.8*sign,.88*sign]),(base+.47+top-.08)/2,top-.08-base-.47,light,.022,'lamps')
        elif fascia=='executive':
            band(-.86,.86,top-.1,.03,light,.03,'lamps')
            band(-.6,.6,top-.15,.014,metal,.03)
        elif fascia=='hatch':
            for sign in [-1,1]:
                band(*sorted([.62*sign,.86*sign]),top-.12,.04,light,.03,'lamps')
                band(*sorted([.8*sign,.86*sign]),top-.2,.16,light,.03,'lamps')
        elif fascia=='modern':
            band(-.86,.86,top-.13,.13,dark,.03)
            for sign in [-1,1]:
                for dy in [-.035,.035]: band(*sorted([.12*sign,.82*sign]),top-.13+dy,.022,light,.036,'lamps')
    if front and fascia:
        # Design-specific front identity laid over the shared nose.
        top=hood(x,0)-.03
        if fascia=='executive':
            # Wide, low horizontal grille under a chrome light bar (no upright radiator).
            g0,g1=base+.2,base+.44
            band(-.42,.42,(g0+g1)/2,g1-g0,metal,.034)
            band(-.39,.39,(g0+g1)/2,g1-g0-.035,dark,.04)
            for y in np.linspace(g0+.05,g1-.05,4): band(-.38,.38,y,.016,metal,.044)
            # Chrome bar over the grille, ending at the head lamps.
            band(-.43,.43,top-.03,.02,metal,.03)
        elif fascia=='hatch':
            band(-.3,.3,top-.1,.05,dark,.034)
            panel([(z,base+.06,base+.3-.12*abs(z)) for z in np.linspace(-.62,.62,13)],dark,.034)
            for y in [base+.12,base+.2]: band(-.55,.55,y,.012,trim,.04)
            for sign in [-1,1]: band(*sorted([.66*sign,.8*sign]),base+.15,.035,light,.04,'lamps')
    if front and muscle:
        band(-.854,.854,.559,.043,metal,.031)
    for side in [-1,1]:
        if kit and not front:
            for z in [.48,.626]:
                # Each exhaust seat follows the curved bumper.
                def pipe(radius,d):
                    return [face(side*z+radius*math.cos(t),base+.125+radius*math.sin(t),d)
                            for t in np.linspace(0,math.tau,21)]
                grid([pipe(.063,-.033),pipe(.063,.04),pipe(.052,.042)],metal)
                grid([pipe(.052,.042),pipe(.048,.012),pipe(0,.012)],dark)
            for z in [.14,.31,.755]:
                box([bend(x,z*fk,base+.049)+.038,base+.049,side*z*fk],[.126,.103,.017],trim)
        if front and muscle:
            for center in [.55,.747]:
                for rad,lift,mat in [(.098,.021,metal),(.087,.023,trim),(.07,.026,light)]:
                    panel([(side*center+rad*math.sin(t),h-.083-rad*math.cos(t),h-.083+rad*math.cos(t)) for t in np.linspace(-1.56,1.56,19)],mat,lift,'lamps' if mat==light else 'body')
        elif front:
            # Shared head lamp unit: polished bezel, dark housing, silver reflector,
            # a lit signature strip along the top and two projector lenses, so the
            # lamp reads as a finished light in daylight. Its centre follows the
            # production lamp line (lampY) and stays under the nose top.
            z0,z1=(.5,.8) if suv else (.45,.76)
            hgt=(.15 if bedFloor is not None else .13) if suv else .1
            slope=.06 if sports else 0
            yc=lampY if lampY is not None else h-(.1 if suv else .108 if sports else .064)
            lim=min(hood(x,zz*fk) for zz in np.linspace(z0,z1,5))-hgt/2-slope*(z1-z0)-.016
            yc=max(base+.2+hgt/2,min(yc,lim))
            def at(z): return yc+slope*(z-(z0+z1)/2)
            def lampPart(a,b,grow,mat,lift,dst='body'):
                panel([(side*z,at(z)-hgt/2-grow,at(z)+hgt/2+grow) for z in (np.linspace(a,b,10) if side>0 else np.linspace(b,a,10))],mat,lift,dst)
            lampPart(z0-.014,z1+.014,.014,bright,.012)
            lampPart(z0,z1,0,dark,.016)
            lampPart(z0+.012,z1-.012,-.014,metal,.018)
            panel([(side*z,at(z)+hgt/2-.03,at(z)+hgt/2-.012) for z in (np.linspace(z0+.016,z1-.016,10) if side>0 else np.linspace(z1-.016,z0+.016,10))],light,.023,'lamps')
            rad=min(.05,hgt*.34)
            for share in (.3,.72):
                cz=z0+(z1-z0)*share; cy=at(cz)-.01
                def ring(radius,d):
                    return [face(side*(cz+radius*math.cos(t)),cy+radius*math.sin(t),d) for t in np.linspace(0,math.tau,21)]
                grid([ring(rad+.008,.019),ring(rad,.022)],metal,side>0)
                grid([ring(rad,.022),ring(rad*.55,.026),ring(0,.027)],light,side>0,'lamps')
        else:
            z0,z1=.18,.814
            mid=h-.086
            slope=.015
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
        elif not front and not kit:
            ex=bend(x,.616*fk,base+.124)-x
            box([x+ex+.005,base+.124,side*.616*fk],[.069,.095,.253*fk],metal)
            box([x+ex-.015,base+.124,side*.616*fk],[.04,.07,.216*fk],dark)
# Greenhouse. Each longitudinal station defines both side glass and roof.
rear,back,front,screen=cfg['cabin']
width=W*cfg['roofWidth']
# Glass base width as a share of the body: a van's load sides stand nearly flush.
glassBase=cfg.get('glassBase',.87)
assert .8<=glassBase<=.98
def rise(t):
    # 0 at the glass base, 1 at the roof.
    x=rear+(screen-rear)*t
    u=min(1,(x-rear)/(back-rear),(screen-x)/(screen-front))
    if tuned:
        return u*(1.6-.6*u) if x>front else math.sin(u*math.pi*.5)
    return math.sin(u*math.pi*.5) if not suv else 1-(1-u)**1.32
def canopy(t):
    x=rear+(screen-rear)*t
    f=rise(t)
    height=hood(x,0)-.035
    # A load body's roof follows the body's plan at the tail instead of overhanging it.
    w=min(width,half(x)*glassBase) if blind is not None or cargo else width
    return x,height+(H-height)*f,half(x)*(glassBase-.035)*(1-f)+w*f
bpost=back+(front-back)*cfg.get('pillar',.45)
times=sorted(set([0,1]+[(x-rear)/(screen-rear) for x in (front,back)+((bpost-.04,bpost+.04) if cfg.get('doors')==4 else ())]+list(np.linspace(0,1,31))))
def top(t,a):
    x,h,w=canopy(t)
    if tuned:
        return [x-.105*a*a*ramp((x-front)/(screen-front)),h-.045*a*a,w*a]
    return [x,h-.048*a*a,w*a]
def bottom(t,s):
    x,h,w=canopy(t)
    if tuned: x-=.105*ramp((x-front)/(screen-front))
    return [x,belt(x)+.019,s*half(x)*glassBase]
for i,t in enumerate(times[1:]):
    t0=times[i]
    x,h,w=canopy((t+t0)/2)
    # A panel van's tail (behind blind) is closed sheet metal too.
    # Where the windscreen or back light has flattened into the roof (rise over
    # 0.97) it is the painted roof header, not glass: otherwise the roof read as a
    # glass panel from every raised camera (owner playtest, v0.58).
    roof=back<=x<=front or (blind is not None and x<blind) or rise((t+t0)/2)>.97
    mat=(trim if kit else paint) if roof else glass
    edgeWidth=.94 if tuned and not roof else 1
    grid([[top(q,a) for a in np.linspace(-edgeWidth,edgeWidth,17)] for q in [t0,t]],mat,False,'body' if roof else 'glass')
    for side in [-1,1]:
        post=t<(.29 if street else .14) or t>.932 or (cfg.get('doors')==4 and abs(x-bpost)<.04) or (suv and any(abs(x-(back+(front-back)*f))<.08 for f in ([.5] if front-back<1.6 else [.354,.815])))
        def edge(q,k): return np.array(top(q,side))*(1-k)+np.array(bottom(q,side))*k
        closed=blind is not None and x<blind
        for k0,k1,color in [(0,.085,paint),(.085,.928,paint if closed else (paint if street and t<.29 else trim) if post else glass),(.928,1,paint if closed else metal if suv or street else dark)]:
            grid([[edge(q,k) for q in [t0,t]] for k in [k0,k1]],color,side>0,'glass' if color==glass else 'body')
        if not roof:
            grid([[top(q,side*a) for a in [.94,1.]] for q in [t0,t]],paint,side<0)
for s in [-1,1]:
    x=screen-.36
    y=belt(x)+.16
    # Mirror: a tapered stalk rooted inside the door skin carries a teardrop
    # housing (blunt outboard, narrow inboard) with a recessed dark glass face.
    root=half(x)-.035
    head=max(W+.012,half(x)+.065)
    # Geometry check: stalk starts inside the door skin and overlaps the housing.
    assert root<half(x)<head-.05 and head-W<.06, 'mirror detached'
    grid([[[x+dx,y-.088+dy,s*z] for dx,dy in [(-.03,0),(.03,0),(.022,.05),(-.022,.05),(-.03,0)]]
          for z in [root,head-.05]],dark,s<0)
    a=np.linspace(0,math.tau,13)
    def shell(t,u):
        f=.62+.38*math.sin(u)
        return [x+(.05+.046*f)*math.cos(t)*math.cos(u)*(1 if math.cos(u)>0 else .55),
                y+(.03+.026*f)*math.sin(t),s*(head-.07+.07*math.sin(u)*math.cos(t))]
    grid([[shell(t,u) for u in a] for t in np.linspace(-1.56,1.56,7)],trim if tuned else paint,True)
    box([x-.052,y,s*(head-.07)],[.012,.064,.12],(3,[.18,.2,.24]))
    acc=cfg.get('accessories',{})
    if acc.get('lightBar') and s>0:
        mid=(back+front)/2
        box([mid,H+.012,0],[.2,.03,2*width*.86],trim)
        for z,col in [(-1,[1,.08,.05]),(1,[.1,.3,1])]:
            box([mid,H+.045,z*width*.43],[.17,.05,width*.8],(8,col),'lamps')
    if acc.get('pushBar') and s>0:
        # Patrol push bar: two uprights and two cross bars standing clear of the nose.
        # Kept within 5 cm of the nose so the car stays inside its chassis length.
        px=L+.03
        for y in [.47,.66]: box([px,y,0],[.04,.06,1.04],trim)
        for z in [-.33,.33]:
            box([px-.01,.55,z],[.06,.46,.07],trim)
            box([px-.07,.36,z],[.14,.05,.06],trim)
    if acc.get('bed'):
        # Bed rail caps along the top of both side walls.
        # Stop short of the rounded tail corners.
        x0,x1=-L+SEC['corner']*.8,rear-.06
        mid=(x0+x1)/2
        box([mid,hood(mid,s*half(mid)*.93)+.012,s*(half(mid)-.045)],[x1-x0,.03,.07],trim)
        # Cab back: a rack frame above the bed's front wall keeps cab and bed apart.
        xr=rear-.1
        box([xr,belt(xr)+.11,0],[.04,.22,2*half(xr)*.84],trim)
        box([xr,belt(xr)+.235,0],[.07,.035,2*half(xr)*.9],trim)
    if suv and not acc.get('bed') and not rack and blind is None and not cargo:
        # Roof rails span the roof panel on any cabin length.
        span=front-back
        box([(front+back)/2,H-.013,s*width*.85],[span*.92,.046,.05],metal)
        for x in [back+span*.08,front-span*.08]: box([x,H-.062,s*width*.85],[.14,.094,.044],trim)
    if street:
        # Tapered satin hood insert with a three-dimensional induction scoop.
        run=[x for x in xs if screen-.06<x<L-.04]
        def deckPoint(x,z,lift):
            return [bend(x,z,hood(x,z)),hood(x,z)+lift,s*z]
        def ribbon(f):
            return [deckPoint(x,f*(half(x)-.03),.009) for x in run]
        grid([ribbon(f) for f in [0,.17,.33,.49]],(0,[.035,.037,.042]),s>0)
        grid([ribbon(f) for f in [.513,.537]],dark,s>0)
        if street['scoop']:
            mouth=1.846
            def scoop(x,f):
                u=(x-.92)/(mouth-.92)
                z=(.31-.06*u)*f
                return deckPoint(x,z,.012+street['scoop']*ramp(u/.74)*(1-ramp((f-.77)/.23)))
            grid([[scoop(x,f) for x in np.linspace(.92,mouth,14)]
                  for f in [0,.44,.77,.89,1]],trim,s>0)
            grid([[scoop(mouth,f) for f in [0,.44,.77,.89,1]],
                  [deckPoint(mouth,.25*f,.009) for f in [0,.44,.77,.89,1]]],dark,s<0)
            # Forward lip and a thin centre divider close the scoop.
            lip=[scoop(mouth,f) for f in [0,.44,.77,.89,1]]
            grid([lip,np.asarray(lip)+[.003,-.009,0]],rim,s<0)
            box([mouth,hood(mouth,0)+.012+street['scoop']*.5,s*.005],[.012,street['scoop'],.01],trim)
        if street['spoiler']:
            grid([[[bend(-L+d,z,hood(-L+d,z)),hood(-L+d,z)+.006+street['spoiler']*m,z]
                   for z in np.linspace(0,s*min(.804,half(-L+.1)-.05),18)] for d,m in [(.18,0),(.063,1),(.016,.99),(.02,0)]],trim,s>0)
    elif muscle and cfg.get('hoodTrim',True):
        # (hoodTrim false: a plain hood, e.g. the patrol car)
        for j in range(4):
            x=1.17+.08*j
            box([x,hood(x,.41)+.006,s*.41],[.037,.018,.205],dark)
        # Contrasting bonnet stripes, carried over the raised centre.
        grid([[[x,hood(x,z)+.014,z] for x in np.linspace(screen,L-.014,42)]
              for z in np.linspace(s*.047,s*.228,6)],dark,s>0)
    if kit:
        # Paired tapered hood extractors with recessed slats.
        def hoodStrip(x0,x1,z0,z1,mat,lift,steps):
            def pt(x,f):
                z=s*(z0+f*(z1-z0))*(1-.29*(x-1))
                return [bend(x,z,hood(x,z)),hood(x,z)+lift,z]
            grid([[pt(x,f) for x in np.linspace(x0,x1,steps)] for f in [0,.5,1]],mat,s>0)
        if kit.get('satinHood'):
            # A tapered low-glare panel follows the exact deck tessellation.
            def inset(x,f):
                z=s*f*(half(x)-.03)
                return [bend(x,z,hood(x,z)),hood(x,z)+.005,z]
            span=[x for x in xs if screen-.09<x<L-.22]
            panelRows=[]
            for f in [0,.15,.32,.415]:
                tip=L-.086-.128*(f/.415)**2
                panelRows.append([inset(x,f) for x in span if x<L-.26]+
                                 [inset(x,f) for x in np.linspace(L-.26,tip,6)])
            grid(panelRows,(9,[.012,.014,.018]),s>0)
        hoodStrip(.96,1.59,.089,.305,(9,[.003]*3) if kit.get('satinHood') else dark,.014,17)
        for x in np.linspace(1.02,1.53,kit['extractors']):
            hoodStrip(x-.033,x+.02,.098,.295,(5,[.003]*3) if kit.get("satinHood") else trim,.025,3)
            if kit.get("satinHood"): hoodStrip(x-.038,x-.025,.098,.295,(9,[.066,.071,.078]),.027,2)
        grid([[[bend(x,z,hood(x,z)),hood(x,z)+.009,z] for x in [-L,-L+.041,-L+.095]]
              for z in np.linspace(0,s*min(.73,half(-L+.05)-.05),15)],trim,s<0)
    elif sports and cfg.get('wing',True):
        for i in range(4):
            x=1.31+.064*i
            box([x,hood(x,.535)+.008,s*.535],[.038,.02,.182],trim)
        heel=belt(-L+.22)+.135
        box([-L+.22,heel,s*.48],[.084,.162,.03],dark)
if sports and not kit and cfg.get('wing',True): box([-L+.214,heel+.074,0],[.176,.034,1.79],trim)
if rack:
    # Roof rack: a perimeter frame on four pairs of feet, with crossbars.
    span=front-back
    x0r,x1r=back+span*.05,front-span*.05
    zr,yr=width*.8,H+rack-.018
    for s in [-1,1]:
        box([(x0r+x1r)/2,yr,s*zr],[x1r-x0r,.036,.036],trim)
        for x in np.linspace(x0r+.04,x1r-.04,4):
            box([x,(H-.045+yr)/2,s*zr],[.045,yr-H+.045,.04],trim)
    for x in np.linspace(x0r,x1r,6):
        box([x,yr,0],[.032,.028,2*zr],trim)
if acc0.get('spare'):
    # Spare wheel on the tailgate: tyre, rim face and a mounting bracket into the tail.
    rs,yc=r*.86,belt(-L)-.1
    def ring(rad,x): return [[x,yc+rad*math.cos(a),rad*math.sin(a)] for a in np.linspace(0,math.tau,25)]
    for rows,mat,flip in [([ring(rs*.62,-L-.06),ring(rs,-L-.06),ring(rs,-L+.06)],rubber,False),
                          ([ring(.001,-L-.065),ring(rs*.62,-L-.06)],rim,False)]:
        grid(rows,mat,flip)
    box([-L+.02,yc,0],[.14,.16,.16],trim)
if cargo:
    # Box body: closed load box behind the cab, rails at roof and floor, rear
    # corner posts, a split rear door, red tail lamps and amber roof markers.
    x0,x1=-L+.012,cargo['x']
    y0,y1=cargo['floor'],cfg['height']
    zb,xm,ym=W-.004,(x0+x1)/2,(y0+y1)/2  # just outside the lower body's widest point (W-.009)
    box([xm,ym,0],[x1-x0,y1-y0,2*zb],paint)
    box([x0-.004,ym,0],[.01,y1-y0-.14,.035],dark)
    for s in [-1,1]:
        box([xm,y1-.035,s*(zb+.006)],[x1-x0+.012,.07,.014],metal)
        box([xm,y0+.06,s*(zb+.006)],[x1-x0,.12,.014],trim)
        for x in [x0,x1]: box([x,ym,s*(zb-.025)],[.03,y1-y0,.06],metal)
        for y in [y0+.5,(y0+y1)/2,y1-.5]: box([x0-.008,y,s*.35],[.016,.05,.16],metal)
        box([x0-.009,y0+.32,s*(zb-.16)],[.018,.2,.13],(8,[1,.07,.04]),'lamps')
        box([x1-.06,y1-.1,s*(zb+.008)],[.1,.05,.016],(8,[1,.5,.04]),'lamps')
    box([x0+.02,y0-.08,0],[.06,.12,2*zb-.12],trim)
# Weld-free rim profile and daylight-visible brake disc. The game instances one wheel.
def turn(profile,mat,segments=None):
    t=np.linspace(0,math.tau,(segments or n)+1)
    grid([np.stack([r*a*np.cos(t),r*a*np.sin(t),tw*b+0*t],1) for a,b in profile],mat,True,'wheel')
turn([(SEC['rim']-.05,.47),(SEC['rim']+.03,.51),(.925,.498),(.987,.42),(1,.30),(1,-.34),(.965,-.437),(.78,-.486)],rubber)
turn([(.675,-.43),(.675,.417),(.707,.49),(.747,.507),(.777,.484)],rim)
turn([(.745,.51),(.768,.51)],metal)
turn([(.01,.24),(.612,.24),(.632,.218)],(6,[.165]*3))
turn([(.002,.53),(.137,.53),(.198,.488),(.221,.376)],rim)
turn([(.002,.544),(.079,.544)],metal)
# Rim profiles are independent of the body family.
wheel=cfg.get('wheelStyle','dish' if street else 'split' if kit else 'stock')
assert wheel in ('stock','dish','split')
if wheel!='stock':
    # Raised sidewall bead, two-tone centre lock and slotted rotor.
    if wheel=='dish':
        turn([(.687,.495),(.711,.512),(.753,.513)],metal)
    turn([(.835,.511),(.848,.511)],(5,[.027]*3))
    turn([(.001,.55),(.063,.55)],dark,12)
    turn([(.27,.249),(.58,.249)],(6,[.105,.115,.125]),24)
    for angle in np.linspace(0,math.tau,20,endpoint=False):
        def slot(t):
            return [[r*d*math.cos(t+b),r*d*math.sin(t+b),tw*.254] for d,b in [(.397,0),(.566,.147)]]
        grid([slot(angle),slot(angle+.038)],dark,False,'wheel')
for i in range(cfg['spokes']):
    a=math.tau*i/cfg['spokes']
    if wheel=='dish':
        # Five deeply dished blades with bright machined edges.
        def spokeRail(f,h):
            return [[r*rad*math.cos(a+e*b*f),r*rad*math.sin(a+e*b*f),tw*(d+h)]
                    for rad,b,d in [(.16,.349,.46),(.43,.17,.399),(.711,.187,.49)] for e in [-1,1]]
        def bladeFace(f,h):
            return np.asarray(spokeRail(f,h)).reshape(3,2,3)
        grid(bladeFace(1,0),metal,True,'wheel')
        grid(bladeFace(.78,.009),rim,True,'wheel')
        for j in [0,1]:
            grid([bladeFace(1,h)[:,j] for h in [-.111,0]],rim,j==1,'wheel')
        box([r*.127*math.cos(a),r*.127*math.sin(a),tw*.533],[.014,.014,.01],metal,'wheel',a)
        continue
    if wheel=='split':
        box([r*.128*math.cos(a),r*.128*math.sin(a),tw*.532],[.014,.014,.009],metal,'wheel',a)
        for sign in [-1,1]:
            # Forged Y spokes with a milled face and a dished hub.
            def spoke(rad,split,height,edge):
                angle=a+sign*split+edge
                return [r*rad*math.cos(angle),r*rad*math.sin(angle),tw*height]
            def rail(h,scale):
                return [[spoke(rad,b,h+d,e*w*scale) for e in (-1,1)]
                        for rad,b,d,w in [(.15,.053,-.089,.17),(.354,.079,-.032,.108),(.72,.278,0,.067)]]
            frontRail=rail(.521,1)
            grid(frontRail,rim,True,'wheel')
            grid(rail(.528,.72),metal,True,'wheel')
            for j in [0,1]:
                grid([[row[j] for row in rail(h,1)] for h in [.395,.521]],rim,j==1,'wheel')
        continue
    for offset in ([-.061,.061] if sports or suv else [0]):
        angle=a+offset
        box([r*.452*math.cos(angle),r*.452*math.sin(angle),tw*.444],
            [.556*r,.046*r if sports else .078*r if suv else .164*r,tw*.108],rim,'wheel',angle)
if wheel!='stock':
    box([-.47*r,.03*r,.327*tw],[r*.23,r*.61,.11*tw],red,'wheel',-.09)
    box([-.47*r,.03*r,.386*tw],[r*.05,r*.32,.012*tw],metal,'wheel',-.09)
else:
    box([-.45*r,.03*r,.31*tw],[r*.192,r*.57,.101*tw],red,'wheel')
# Cabin silhouettes seen through the tinted glass: dash, front seats, rear bench.
seat=(2,[.02,.018,.017])
box([screen-.18,belt(screen)+.02,0],[.32,.09,2*half(screen)*.78],dark)
xs0=front-(front-back)*.3 if front-back>.6 else back+.1
for z in [-.36,.36]:
    box([xs0,belt(xs0)+.1,z],[.1,.42,.42],seat)
    box([xs0-.02,belt(xs0)+.36,z],[.08,.1,.22],seat)
if front-back>1.3:
    box([xs0-.85,belt(xs0-.85)+.08,0],[.1,.36,2*half(xs0-.85)*.72],seat)
# Bedliner: the open bed floor becomes dark textured trim so it reads as a cargo bed.
if bedFloor is not None:
    P=np.array(model['body']['position']).reshape(-1,3)
    cls=np.array(model['body']['cls']);C=np.array(model['body']['color'],float).reshape(-1,3)
    tri=(np.abs(P[:,1]-bedFloor)<.004).reshape(-1,3).all(1)&(cls.reshape(-1,3)==0).all(1)
    mask=np.repeat(tri,3)
    cls[mask]=2;C[mask]=trim[1]
    model['body']['cls']=cls.tolist();model['body']['color']=C.ravel().tolist()
# Box truck: under the load box the underside reads as dark chassis. The
# side panels round the wheels keep their paint, so the black tyres stand
# out against them (owner 2026-12-17: "where are the wheels?" when the
# whole lower body was dark).
if cargo:
    P=np.array(model['body']['position']).reshape(-1,3)
    N=np.array(model['body']['normal']).reshape(-1,3)
    cls=np.array(model['body']['cls']);C=np.array(model['body']['color'],float).reshape(-1,3)
    tri=((P[:,0]<cargo['x']-.04)&(P[:,1]<cargo['floor']+.01)&(N[:,1]<-.5)).reshape(-1,3).all(1)&(cls.reshape(-1,3)==0).all(1)
    mask=np.repeat(tri,3)
    cls[mask]=2;C[mask]=trim[1]
    model['body']['cls']=cls.tolist();model['body']['color']=C.ravel().tolist()
# Livery through vertex colour: light doors, dark ends, roof in a brand colour (white paint).
liv=cfg.get('livery')
if liv:
    P=np.array(model['body']['position']).reshape(-1,3)
    C=np.array(model['body']['color'],float).reshape(-1,3)
    paintMask=np.array(model['body']['cls'])==0
    door=(np.abs(P[:,0])<ax-r-.02)&(P[:,1]<np.array([belt(x) for x in P[:,0]])+.02)
    stripe=P[:,1]>H-.12
    C[paintMask&~door]*=np.array(liv['dark'])
    C[paintMask&stripe]=np.array(liv['roof'])
    model['body']['color']=C.ravel().tolist()
# Scale every non-rubber wheel part to the family rim radius (taller sidewalls on trucks).
WP=np.array(model['wheel']['position']).reshape(-1,3)
WP[np.array(model['wheel']['cls'])!=5,:2]*=SEC['rim']/.777
model['wheel']['position']=WP.ravel().tolist()
extent=max(abs(x) for x in model['body']['position'][2::3])
assert .94<extent/W<1.06
for key,part in model.items():
    if key!='wheel':
        points=np.array(part['position']).reshape(-1,3)
        points[:,2]*=W/extent
        part['position']=points.ravel().tolist()
    canonicalize(part)
report=fit_views(model,dict(cfg,lights={'center':[L,belt(L),.6]}),c)
report['qa']=check(model,cfg,c,{'mirrorEmbed':.035})
(out/'fit.json').write_text(json.dumps(report))
(out/'candidate.json').write_text(json.dumps(model))
# Diagnostics stay on disk; failures block the candidate.
assert not report['qa']['fail'], 'QA: '+'; '.join(report['qa']['fail'])
