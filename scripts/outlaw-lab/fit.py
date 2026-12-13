import numpy as np,json,sys,math
from pathlib import Path
from scipy.optimize import least_squares
out=Path(sys.argv[1])
M=json.loads(Path(sys.argv[3]).read_text())
B=M['body'];L=M['lamps'];W=M['wheel']={k:[] for k in B}
paint=(0,[1,1,1]);black=(2,[.006,.006,.008]);trim=(2,[.016,.015,.019]);metal=(6,[.087,.087,.093]);bright=(3,[.31,.28,.23]);red=(2,[.37,.006,.003]);led=(8,[1,.91,.69]);tail=(8,[.94,.008,.002])
def strip(a,b,mat,rev=False,dst=B,smooth=False):
    a,b=np.asarray(a),np.asarray(b)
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
def rect(w,h,r,n=4):
    pts=[]
    for i,(sx,sy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
        for a in np.linspace(i*math.pi/2,(i+1)*math.pi/2,n+1):
            pts.append([sx*(w-r)+r*math.cos(a),sy*(h-r)+r*math.sin(a)])
    return np.array(pts+pts[:1])
def panel(cx,cy,hw,hh,r,levels,side=1,bend=.126,slant=0,taper=0,n=4):
    prev=None
    for inset,x,mat in levels:
        xy=rect(hw-inset,hh-inset,min(r,hh-inset-.0001,hw-inset-.0001),n)
        u,v=xy.T
        z=cx+u*(1+taper*v)+slant*v
        row=np.column_stack([side*(x-bend*z*z),cy+v,z])
        if prev is not None:strip(prev,row,mat,side>0,L if mat[0]==8 else B)
        prev=row
    strip(row,np.tile([side*x,cy,cx],(len(row),1)),mat,side>0,L if mat[0]==8 else B)
# Continuous recessed fascia with thin bright reveal and a black lattice
panel(0,.638,.828,.155,.066,[(0,2.185,paint),(.018,2.315,paint),(.031,2.317,paint),(.039,2.32,trim),(.044,2.318,bright),(.047,2.314,black),(.055,2.295,black)],n=7)
panel(0,.257,.535,.117,.042,[(0,2.207,paint),(.013,2.32,paint),(.027,2.328,trim),(.049,2.294,black)],taper=-1.22)
panel(0,.734,.837,.118,.042,[(0,2.19,paint),(.016,2.332,paint),(.035,2.334,trim),(.046,2.322,black)],side=-1,bend=.08)
panel(0,.398,.26,.095,.012,[(0,2.29,black),(.012,2.33,trim),(.019,2.333,metal)],side=-1,bend=.08)
for s in [-1,1]:
    panel(.694*s,.258,.144,.121,.034,[(0,2.185,paint),(.013,2.319,paint),(.033,2.319,black),(.054,2.29,trim)],slant=-.32*s)
    for w in [.462,.674]:
        panel(s*w,.636,.098,.089,.028,[(0,2.298,trim),(.006,2.302,bright),(.014,2.313,led),(.018,2.31,bright),(.028,2.305,trim),(.036,2.31,black)],n=5)
        panel(s*w,.636,.033,.032,.03,[(0,2.311,metal),(.007,2.314,black)],n=3)
    for y in [.705,.768]:
        panel(.482*s,y,.285,.022,.018,[(0,2.326,red),(.009,2.332,tail)],side=-1,bend=.08)
    panel(.655*s,.316,.119,.052,.042,[(0,2.274,black),(.007,2.318,metal),(.018,2.318,bright),(.025,2.31,black)],side=-1,bend=.08)
# Low layered splitter
u=np.linspace(-.88,.88,61)
for side in [1,-1]:
    h=.119+.024*np.exp(-(u/.377)**8) if side==1 else .2+.034*np.cos(u*7)
    ridge=np.column_stack([side*(2.345-.15*u*u+.018*np.cos(9*u)),h,u])
    strip(ridge-[side*.34,0,0],ridge,trim,side<0)
    strip(ridge,ridge-[0,.029,0],black,side<0)
    strip(ridge-[0,.029,0],ridge-[side*.34,.029,0],trim,side<0)
# Hood extractors sculped over the existing crowned hood, and side trim
for s in [-1,1]:
    xs=[.71,.86,1.13,1.51,1.71,1.78,1.83]
    for i,x in enumerate(xs):
        y=.932-.145*(x-.84)**2
        top=[.94,.968,.985,.986,.986,.976,.901][i]
        row=[[x,y-.066+(top-y+.066)*k,s*(.29+z)] for z,k in [(-.198,0),(-.173,.77),(-.137,1),(.13,1),(.165,.86),(.2,0)]]
        if i:strip(prev,row,paint,s<0)
        prev=row
    panel(.29*s,.932,.148,.049,.016,[(0,1.77,paint),(.009,1.798,paint),(.015,1.796,black),(.018,1.789,black)],bend=0)
    # Ellipsoidal mirrors, stem, flush handle, intake blades at the C pillar
    def hull(c,r,mat,segments=14):
        t=np.linspace(0,math.tau,segments+1)
        for i,a in enumerate(np.linspace(-1.568,1.568,8)):
            row=np.array(c)+np.column_stack([np.cos(t)*np.cos(a),np.sin(t)*np.cos(a),np.full_like(t,np.sin(a))])*r
            if i: strip(prev,row,mat,smooth=True)
            prev=row
    hull([.39,.963,s*.851],[.071,.032,.151],black)
    hull([.4,1.001,s*.985],[.116,.055,.105],paint)
    hull([.325,1.0,s*.993],[.021,.042,.076],metal)
    hull([-.657,.779,s*.924],[.111,.018,.018],trim)
    for i in range(3):
        x=-1.08-i*.08
        t=np.linspace(0,1,6)
        row=np.stack([x+.125*t, .962+t*(.249-.041*i),s*(.777-.116*t+.009*i)],1)
        strip(row,row+[.046,0,0],trim,s>0)
# Wheels: positive Z faces out. Sidewall, turned rim, rotors and paired spokes
def lathe(profile,mat,N=48):
    t=np.linspace(0,math.tau,N+1)
    for i,(r,z) in enumerate(profile):
        row=np.stack([r*np.cos(t),r*np.sin(t),0*t+z],1)
        if i:strip(prev,row,mat,True,W,True)
        prev=row
tire=(5,[.017,.017,.02])
lathe([(.271,.136),(.302,.148),(.331,.147),(.35,.137),(.36,.103),(.36,-.105),(.35,-.135),(.275,-.143)],tire)
lathe([(.279,.149),(.295,.15),(.298,.148)],trim)
lathe([(.254,-.119),(.254,.122),(.263,.142),(.279,.144),(.286,.13)],metal)
lathe([(.27,.144),(.274,.146),(.276,.143)],bright)
lathe([(.02,.053),(.202,.053),(.21,.048)],(2,[.052,.049,.05]),36)
lathe([(.001,.125),(.032,.125),(.039,.12),(.06,.102),(.07,.051)],metal,24)
lathe([(.001,.127),(.025,.127)],black,20)
for i in range(5):
    for side in [-1,1]:
        for j,(r,z,w,a) in enumerate([(.047,.106,.012,.176),(.092,.105,.012,.157),(.205,.134,.011,.091),(.27,.132,.014,.085)]):
            row=[]
            for u,v in [(-1,-.005),(-.75,0),(.75,0),(1,-.005),(.85,-.036),(-.85,-.036),(-1,-.005)]:
                angle=i*math.tau/5+a*side+u*w/r
                row.append([r*math.cos(angle),r*math.sin(angle),z+v])
            if j:strip(prev,row,metal,True,W)
            prev=row
for side in [-1,1]:
    for x in [-1.36,1.36]:hull([x-.148,.426,.892*side],[.046,.082,.021],red,10)
# Match the composition to the reference using the axle centers and nose.
from scipy.optimize import least_squares
land=np.array([[1.36,.36,-.97],[-1.36,.36,-.97],[2.232,.64,.807],[2.232,.64,-.807],[-.37,1.38,0],[1.36,0,-.82],[-2.18,.84,-.86]])
def error(c):
    a,e,d,f,ox,oy=c
    x,y,z=land.T;y=y-.59
    u=x*np.cos(a)-z*np.sin(a)
    r=d-u*np.cos(e)-y*np.sin(e)
    pix=np.stack([ox-f*(x*np.sin(a)+z*np.cos(a))/r,oy-f*(y*np.cos(e)-u*np.sin(e))/r],1)
    return np.r_[(pix-[[706,333],[1030,300],[32,245],[501,244],[515,46],[691,453],[1092,205]]).ravel(),(a-.765)*110]
cam=least_squares(error,[.75,.045,7,1680,590,258],bounds=([.58,.001,5,850,410,198],[.99,.16,11,3600,725,300])).x
(out/'fit.json').write_text(json.dumps({'camera':cam.tolist()}))
(out/'candidate.json').write_text(json.dumps(M))
