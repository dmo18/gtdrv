"""Vehicle-local coordinates in meters, Y up and X forward."""
import numpy as np
from coachwork import strip, chrome, paint


def canonicalize(part):
    """Rotate each triangle without reversing its winding, then order triangles."""
    rows=np.column_stack([np.array(part[k]).reshape(-1,3) for k in ('position','normal','color')]+[part['cls']])
    if not np.isfinite(rows).all(): raise ValueError('Nonfinite mesh')
    faces=rows.reshape(-1,3,10)
    keys=np.lexsort(rows.T[::-1])
    ranks=np.empty(len(rows),int)
    ranks[keys]=np.cumsum(np.any(np.diff(rows[keys],axis=0,prepend=rows[keys[:1]]),axis=1))
    start=np.argmin(ranks.reshape(-1,3),axis=1)
    faces=faces[np.arange(len(faces))[:,None],(start[:,None]+np.arange(3))%3]
    ordered=faces[np.lexsort(faces.reshape(-1,30).T[::-1])].reshape(-1,10)
    for i,key in enumerate(('position','normal','color')):
        part[key]=ordered[:,i*3:i*3+3].ravel().tolist()
    part['cls']=ordered[:,9].astype(int).tolist()


def cabin(model,cfg):
    b=model['body']
    g=model['glass']={name:[] for name in b}
    roof=cfg['roof']
    tint=(4,[.038,.067,.079] if cfg['openRoof'] else [.015,.04,.054])
    u=np.linspace(-1,1,25)
    def row(x,y,width,bow,arch):
        return np.column_stack((x-bow*u*u,y-arch*u*u,width*u))
    bottom=row(.59,.763,.706,roof['bow'],.034)
    top=row(.59-roof['rake'],.763+roof['lift'],.626,roof['bow']*.62,.036)
    def panel(a,c,mat,dst):
        for i in range(6):
            strip(a+(c-a)*i/6,a+(c-a)*(i+1)/6,mat,True,dst,True)
    panel(bottom,top,tint,g)
    # Cross the chrome rails with an inner dark rubber seal.
    strip(top-[0,.016,0],top,(2,[.008]*3),True,b)
    edging=chrome if cfg['openRoof'] else paint
    for edge in [bottom,top]:
        strip(edge,edge+[0,.024,0],edging,True,b,True)
        strip(edge+[0,.024,0],edge+[-.024,.024,0],edging,True,b,True)
    for i in (0,-1):
        start,end=bottom[i],top[i]
        rail=np.linspace(start,end,10)
        for sign in (-1,1):
            strip(rail,rail+[.006,0,.022*sign],edging,sign<0,b)
    if cfg['openRoof']: return
    rear=row(roof['end'],top[12,1]-.012,.601,-.06,.05)
    tail=row(roof['tail'],.773,.677,-.1,.03)
    prev=top
    for t in np.linspace(0,1,13)[1:]:
        cur=top*(1-t)+rear*t+[0,.073*np.sin(np.pi*t),0]
        strip(prev,cur,paint,True,b,True)
        prev=cur
    panel(rear,tail,tint,g)
    for side,i in [(-1,0),(1,-1)]:
        foot=np.linspace(bottom[i],tail[i],17)
        cap=np.linspace(top[i],rear[i],17)
        cap[:,1]+=.073*np.sin(np.linspace(0,np.pi,17))
        for j in range(16):
            post=j in (0,10,14,15)
            strip(foot[j:j+2],cap[j:j+2],paint if post else tint,side>0,b if post else g)
