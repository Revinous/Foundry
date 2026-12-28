"""Fit a connected rig from calibrated rays. Camera and landmark holdouts never drive the fit."""
from calibrated import np, cv, require, projection, rectify, calibration, digest, json, Path, sys
from scipy.sparse.csgraph import connected_components
from scipy.sparse import coo_matrix, diags, eye
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree


def scan_constraints(v, cloud):
    """Local tangent planes from an independently registered metric scan."""
    require(cloud.ndim==2 and cloud.shape[1]==3 and 128<=len(cloud)<=2000000
            and np.isfinite(cloud).all(),"invalid scan")
    dist,idx=cKDTree(cloud).query(v,k=12)
    near=cloud[idx]
    centers=near.mean(1)
    centered=near-centers[:,None,:]
    s,axes=np.linalg.eigh(centered.transpose(0,2,1)@centered)
    normal=axes[:,:,0]
    gap=((centers-v)*normal).sum(1)
    valid=(dist[:,0]<.012)&(dist[:,-1]<.02)&(s[:,1]>1e-8)&(s[:,0]<.10*s[:,1])
    require(valid.sum()>=100,"no reliable scan overlap")
    return normal,gap,valid


def rays(frames):
    require(3<=len(frames)<=64,"need at least three training views")
    P=np.stack([projection(f["camera"]) for f in frames])
    q=np.array([f["xy"] for f in frames])
    require(q.shape==(len(frames),478,2) and np.isfinite(q).all(),"missing facial observation")
    ipd=np.linalg.norm(q[:,468]-q[:,473],axis=1)
    require(np.min(ipd)>40,"insufficient spatial resolution")
    A=(P[:,None,:2,:]-q[:,:,:,None]*P[:,None,2:3,:])/ipd[:,None,None,None]
    A=A.transpose(1,0,2,3)
    w=np.ones((478,len(frames)))
    for _ in range(6):
        M=(A*np.sqrt(w[:,:,None,None])).reshape(478,-1,4)
        y=M[:,:,:3]
        gram=y.transpose(0,2,1)@y
        require(np.max(np.linalg.cond(gram))<1e5,"insufficient parallax")
        points=np.linalg.solve(gram,-y.transpose(0,2,1)@M[:,:,3:])[:,:,0]
        h=points@P[:,:,:3].transpose(0,2,1)+P[:,None,:,3]
        require((h[:,:,2]>0).all(),"behind camera")
        err=np.linalg.norm(h[:,:,:2]/h[:,:,2:]-q,axis=2)/ipd[:,None]
        w=1/(1+(err.T/.035)**2)
    return points,np.median(err,axis=0)


def align(src,dst):
    a,b=src.mean(0),dst.mean(0)
    x,y=src-a,dst-b
    u,s,v=np.linalg.svd(x.T@y)
    D=np.diag([1.,1.,np.sign(np.linalg.det(u@v))])
    R=u@D@v
    scale=(s@np.diag(D))/(x*x).sum()
    require(scale>0 and s[1]>s[0]*.03,"collapsed landmarks")
    return R*scale,b-a@(R*scale)


def weights(vertices,faces):
    edges=np.vstack([faces[:,[0,1]],faces[:,[1,2]],faces[:,[2,0]]])
    edges=np.unique(np.sort(edges,axis=1),axis=0)
    i,j=edges.T
    n=len(vertices)
    adj=coo_matrix((np.ones(len(edges)),(i,j)),shape=(n,n)).tocsr()
    adj=adj+adj.T
    require(connected_components(adj,directed=False,return_labels=False)==1,"disconnected head")
    return eye(n)-diags(1/np.maximum(1,adj.sum(axis=1).A1))@adj


def normals(v,t):
    return np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])


def register_scan(scan, frames, hold, capture, detector=None):
    require(str(scan["capture"])==capture and int(scan["hold"])==hold,"wrong scan binding")
    if "landmarks" in scan:
        require("rgb" not in scan and "xyz" not in scan,"ambiguous scan observations")
        marks=scan["landmarks"]
    else:
        from scan_observation import scan_observation
        require(detector is not None and "rgb" in scan and "xyz" in scan,"missing scan observations")
        marks=scan_observation(scan["rgb"],scan["xyz"],detector)
    points=scan["points"]
    require(marks.shape==(478,3) and points.ndim==2 and points.shape[1]==3 and
            500<=len(points)<=2000000 and np.isfinite(points).all(),"invalid scan prior")
    p,err=rays([f for i,f in enumerate(frames) if i!=hold])
    use=np.isfinite(marks).all(1)&(np.arange(478)%5!=2)&(err<.05)
    require(use.sum()>=120,"insufficient scan correspondences")
    m,b=align(p[use],marks[use])
    world=(points-b)@np.linalg.inv(m)
    require(np.median(np.linalg.norm((marks[use]-b)@np.linalg.inv(m)-p[use],axis=1))<.01,
            "inconsistent scan registration")
    return world[np.arange(len(points))%5!=0],world[::5]


def check_scan(v,u,validation,R,b):
    region=(v[:,2]>.05)&(v[:,1]>-.1)&(v[:,1]<.06)
    require(region.sum()>=100,"missing facial region")
    tree=cKDTree(validation)
    before,after=[np.percentile(tree.query(q[region]@R+b)[0]*1000,[50,90]) for q in [v,u]]
    require((after<before).all(),"reserved scan point distance regressed")
    return dict(count=int(region.sum()),before=before.tolist(),after=after.tolist())


def solve(rig,frames,hold,cloud=None):
    require(len({c["image"] for c in frames})==len(frames) and 0<=hold<len(frames),"duplicate or missing photo")
    require(len({tuple(c["camera"]["eye"]) for c in frames})==len(frames),"duplicate pose")
    train=[f for i,f in enumerate(frames) if i!=hold]
    p,errors=rays(train)
    v=np.array(rig["positions"]).reshape(-1,3)
    t=np.array(rig["indices"]).reshape(-1,3)
    require(np.isfinite(v).all() and np.max(np.ptp(v,axis=0))<.5 and
            t.dtype.kind in "iu" and t.min()>=0 and t.max()<len(v),"invalid template in metres")
    hits=rig["hits"]
    ids=np.array([h["id"] for h in hits])
    require(len(set(ids))==len(ids) and min(ids)>=0 and max(ids)<468 and
            (ids%5==2).sum()>=20,"invalid correspondence set")
    bary=np.array([[h["a"],h["b"],1-h["a"]-h["b"]] for h in hits])
    indices=np.array([[h[k] for k in ("i","j","k")] for h in hits])
    A=coo_matrix((bary.ravel(),(np.repeat(np.arange(len(ids)),3),indices.ravel())),shape=(len(ids),len(v))).tocsr()
    src=A@v
    good=(errors[ids]<.05)&(ids%5!=2)
    require(good.sum()>=120,"insufficient independent rays")
    for _ in range(3):
        R,b=align(src[good],p[ids[good]])
        target=(p[ids]-b)@np.linalg.inv(R)
        good &= np.linalg.norm(target-src,axis=1)<.018
        require(good.sum()>=120,"registration outliers")
    L=weights(v,t)
    # Protect the ocular contact loops, oral seam and back of the head.
    x,y,z=v.T
    dist=np.hypot((abs(x)-.0315)/.019,y/.011)
    anchor=np.clip(1.6-dist,0,1)**2*8+np.clip((.045-z)/.01,0,1)*3
    anchor+=np.clip(1.25-np.hypot(x/.031,(y+.06)/.009),0,1)*2
    W=diags(good/(1+(errors[ids]/.025)**2))
    lhs=A.T@W@A+7*(L.T@L)+diags(.003+anchor)
    rhs=A.T@(W@(target-src))
    delta=spsolve(lhs.tocsc(),rhs)
    measured=None
    if cloud is not None:
        normal,gap,valid=scan_constraints(v,(cloud-b)@np.linalg.inv(R))
        valid &= (z>.05)&(y<.06)&(y>-.10)&(anchor<.1)
        require(valid.sum()>=100,"insufficient facial coverage")
        influence=.12*valid/(1+(gap/.006)**2)
        # Preserve tangential motion from the photo correspondences.
        plane=delta+normal*(gap-(delta*normal).sum(1))[:,None]
        delta=spsolve((lhs+diags(influence)).tocsc(),rhs+influence[:,None]*plane)
        measured=(normal,gap,valid)
    # Local displacement limiter and smoothing keep thin triangles from inverting.
    orig=normals(v,t)
    # Smooth in ambient coordinates near slivers, including split seams.
    from scipy.ndimage import gaussian_filter,map_coordinates
    coords=(v-v.min(0))/.002+8
    idx=tuple(np.rint(coords).astype(int).T)
    shape=tuple(np.max(idx,axis=1)+9)
    def field(values):
        g=np.zeros(shape)
        np.add.at(g,idx,values)
        return map_coordinates(gaussian_filter(g,2.5),coords.T,order=1)
    mass=field(1)
    delta=np.column_stack([field(d)/mass for d in delta.T])
    for factor in (1,.85,.7,.55,.4,.25,.125):
        cross=normals(v+factor*delta,t)
        if ((orig*cross).sum(1)>=.2*(orig*orig).sum(1)).all():
            delta*=factor
            break
    else:raise ValueError("unsafe surface deformation")
    u=v+delta
    require(np.max(np.linalg.norm(delta,axis=1))<.025,"excessive displacement")
    f=frames[hold]
    P=projection(f["camera"])
    validate=ids%5==2
    def audit(q):
        pos=(A@q)@R+b
        h=pos@P[:,:3].T+P[:,3]
        require((h[:,2]>0).all(),"invalid validation camera")
        residual=np.linalg.norm(h[:,:2]/h[:,2:]-np.array(f["xy"])[ids],axis=1)
        return dict(medianPx=float(np.median(residual)),unseenMedianPx=float(np.median(residual[validate])),
                    unseenP90Px=float(np.percentile(residual[validate],90)))
    before,after=audit(v),audit(u)
    stats=dict(held=f["id"],accepted=int(good.sum()),excluded=int(validate.sum()),before=before,after=after,
               maxEditMm=float(1000*np.linalg.norm(delta,axis=1).max()))
    if measured is not None:
        normal,gap,valid=measured
        fitgap=gap-(delta*normal).sum(1)
        before,after=[np.percentile(abs(g[valid])*1000,[50,90]) for g in (gap,fitgap)]
        require((after<before).all(),"scan support regressed")
        stats["planeFitMm"]=dict(count=int(valid.sum()),before=before.tolist(),after=after.tolist())
    return u,R,b,stats


if __name__=="__main__":
    raw=Path(sys.argv[1]).read_bytes()
    rig=json.loads(Path(sys.argv[2]).read_bytes())
    record=json.loads(raw)
    require(record["detector"]==rig["detector"],"landmark conventions differ")
    hold=int(sys.argv[3])
    cloud=None
    if len(sys.argv)>5:
        with np.load(sys.argv[5],allow_pickle=False) as prior:
            detector=Path(sys.argv[6]).read_bytes() if len(sys.argv)>6 else None
            require(detector is None or digest(detector)==record["detector"],"wrong scan detector")
            cloud,validation=register_scan(prior,record["frames"],hold,digest(raw),detector)
    u,R,b,stats=solve(rig,record["frames"],hold,cloud)
    if cloud is not None:
        stats["reservedPointMm"]=check_scan(np.reshape(rig["positions"],(-1,3)),u,validation,R,b)
        stats["scan"]=digest(Path(sys.argv[5]).read_bytes())
    print(stats)
    require(all(stats["after"][k]<stats["before"][k] for k in ["medianPx","unseenMedianPx"]),"no held-out improvement")
    with Path(sys.argv[4]).open("x") as out:
        json.dump(dict(stats=stats,source=rig["source"],anchors=digest(Path(sys.argv[2]).read_bytes()),capture=digest(raw),positions=u.ravel().tolist(),linear=R.tolist(),offset=b.tolist(),hold=hold),out,allow_nan=False)
