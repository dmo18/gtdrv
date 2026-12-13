import sys,os,math
sys.path.insert(0,os.path.abspath('scripts/blender'))
import redtail as r, kestrel as k
from kestrel import smooth as S
k.H,k.L2,k.AZ,k.TW=1.38,2.32,.82,.30
k.DEC=.34
k.XW,k.XRF,k.XRR,k.XG=.69,-.135,-.695,-1.725
k.XA,k.XC=.51,-1.18
k.GH_BASE,k.GH_ROOF=.782,.568
k.EXTRA_BODY_MATS=['gloss_black']
def bell(x,c,w):
    return math.exp(-((x-c)/w)**2)
def sill(x):
    return .133+.024*S(1.7,2.29,x)+.078*S(-1.65,-2.27,x)
def width(x):
    return .913+.063*bell(x,1.37,.53)+.082*bell(x,-1.41,.56)-.047*S(1.91,2.34,x)-.05*S(-1.92,-2.35,x)
def shoulder(x):
    return .848+.057*bell(x,1.39,.52)+.125*bell(x,-1.41,.66)-.087*S(1.77,2.38,x)+.047*S(-1.87,-2.22,x)
def deck(x):
    return .936+.067*S(-.76,-2.29,x)-.105*S(.69,2.36,x)-.031*S(2.12,2.29,x)
r.deck=deck
r.width=width
r.sill=sill
r.shoulder=shoulder
def stations():
    return [-2.266,-2.2,-2.11,-1.92,k.XG,-1.54,-1.36,k.XC,-.98,-.86,k.XRR,-.4,k.XRF,.06,.28,k.XA,k.XW,.87,1.1,1.36,1.57,1.78,1.98,2.1,2.18,2.235]
def ring(x):
    w,h,d,b=width(x),shoulder(x),deck(x),sill(x)
    c=k.cabin(x)
    y=k.roof(x)
    rise=.029*S(.57,1.14,x)*S(2.25,1.82,x)
    return [(0,b),(w*.66,b),(w-.039,b),(w-.015,b+.066),
        (w-.033-.036*bell(x,0,.85),b+.225),(w-.006,h-.15),
        (w,h-.042),(w-.048,h+.008),(w-.122,h+.034),
        (k.lerp(w-.23,.775,c),k.lerp(d-.014,.912+.06*bell(x,-1.3,.52),c)),
        (k.lerp(w-.309,.602,c),y-.056*c+rise*.3),
        (k.lerp(w-.369,.532,c),y-.011*c+rise),
        (.315,y+rise),(.12,y+rise),(0,y+rise)]
def band_mat(i,x):
    if i<=1: return 'trim'
    if i==9 and k.XC<x<k.XA: return 'glass'
    if i>=11 and (k.XRF<x<k.XW-.02 or k.XG+.04<x<k.XRR): return 'glass'
    if i==10 and k.XG<x<k.XW: return 'gloss_black'
    return 'paint'
def gaps():
    return r.gaps()[:3]+[('Y',.567,(.79,2.17),(0,2),(.81,2))]
def build_details(body): return []
def pockets(): return []
def build_wheel(): return k.box_part('placeholder','trim',(0,0,0),(.1,.1,.1),0,0)
base=k.build_body
def build_body():
    ob=base()
    for e in ob.data.attributes['crease_edge'].data: e.value*=.56
    for v in ob.data.vertices:
        x,z,y=v.co
        v.co.x-=.13*z*z*S(1.77,2.23,x)
        v.co.x+=.081*z*z*S(-1.86,-2.24,x)
    return ob
for fn in (sill,width,shoulder,deck,stations,ring,band_mat,gaps,build_details,pockets,build_wheel,build_body):
    setattr(k,fn.__name__,fn)
k.main()
