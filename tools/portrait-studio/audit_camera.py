"""Audit geometric support in a fourth independent image without changing the fit."""
from calibrated import Path, cv, json, np, digest, ingest, projection, require, sys


def check(folder, path, target):
    raw=(folder/"capture.json").read_bytes()
    record=json.loads(raw)
    dense=json.loads((folder/"dense.json").read_bytes())
    require(dense["source"]==digest(raw),"changed source")
    target.mkdir(exist_ok=False)
    c,o,_=ingest(path,target,2560)
    require(all(o["pixels"]!=a["pixels"] for a in record["origins"]) and
            all(np.linalg.norm(np.subtract(c["eye"],a["eye"]))>1e-6 for a in record["cameras"]),"existing view")
    def load(dir,cam):
        key=cam["frame"]
        require(len(key)==64 and all(ch in "0123456789abcdef" for ch in key),"invalid key")
        data=(dir/(key+".png")).read_bytes()
        require(digest(data)==key,"frame changed")
        return cv.imdecode(np.frombuffer(data,np.uint8),cv.IMREAD_GRAYSCALE)
    first=load(folder,record["cameras"][0])
    other=load(target,c)
    p=np.array([x["xyz"] for x in dense["landmarks"]])
    a,b=projection(record["cameras"][0]),projection(c)
    def uv(m):
        q=p@m[:,:3].T+m[:,3]
        return q[:,:2]/q[:,2:],q[:,2]>0
    src,visible=uv(a)
    dest,infront=uv(b)
    ids=np.where(visible&infront&((dest>12)&(dest<np.array(other.shape[::-1])-12)).all(axis=1))[0]
    require(len(ids),"no overlap")
    # Compare projected local patches at their predicted locations. No
    # registration, optical-flow correction or selection on the audit image.
    def patches(im,xy):
        grid=np.arange(-4,5)
        u,v=np.meshgrid(grid,grid)
        x=xy[ids,0,None]+u.ravel()
        y=xy[ids,1,None]+v.ravel()
        values=cv.remap(im,x.astype("f"),y.astype("f"),cv.INTER_LINEAR).astype(float)
        return values-values.mean(axis=1,keepdims=True)
    x,y=patches(first,src),patches(other,dest)
    contrast=(x.std(axis=1)>3)&(y.std(axis=1)>3)
    score=np.sum(x*y,axis=1)/np.maximum(np.linalg.norm(x,axis=1)*np.linalg.norm(y,axis=1),1e-9)
    require(contrast.any(),"no texture for comparison")
    stats=dict(source=digest(raw),heldOut=o["photo"],total=len(p),projectable=len(ids),textured=int(contrast.sum()),
               medianNCC=float(np.median(score[contrast])),positiveNCC=int((score[contrast]>0).sum()))
    (target/"audit.json").write_text(json.dumps(stats,indent=2))
    print(stats)


if __name__=="__main__":
    check(Path(sys.argv[1]),Path(sys.argv[2]),Path(sys.argv[3]))
