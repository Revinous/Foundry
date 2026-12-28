"""Local calibrated images -> rectified frames and independently checked landmarks."""
import hashlib
import json
import sys
from pathlib import Path

import cv2 as cv
import numpy as np
from defusedxml.ElementTree import fromstring
from PIL import Image

cv.setNumThreads(3)


def require(ok, label):
    if not ok:
        raise ValueError(label)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def calibration(raw, w, h):
    require(len(raw) < 100000, "XMP size")
    d = fromstring(raw).find(".//{*}Description")
    a = {k.split("}")[-1]: v for k, v in d.attrib.items()}
    require(a["DistortionModel"] == "brown3" and a["CalibrationPrior"] == "exact"
            and a["PosePrior"] == "locked" and a["Coordinates"] == "absolute"
            and float(a["Skew"]) == 0 and float(a["AspectRatio"]) == 1, "unsupported calibration")
    def vector(name, n):
        v = np.array([float(x) for x in d.find("{*}"+name).text.split()])
        require(len(v) == n and np.isfinite(v).all(), name)
        return v
    r = vector("Rotation", 9).reshape(3, 3)
    require(np.allclose(r@r.T, np.eye(3), atol=1e-6) and np.linalg.det(r)>0, "camera rotation")
    k = vector("DistortionCoeficients", 6)
    require(not k[3:].any(), "unexpected distortion")
    side = max(w, h)
    f = float(a["FocalLength35mm"])*side/36
    u, v = w/2 + side*float(a["PrincipalPointU"]), h/2 + side*float(a["PrincipalPointV"])
    require(0<u<w and 0<v<h and 0<f<100*side, "intrinsics")
    return dict(right=r[0].tolist(), down=r[1].tolist(), forward=r[2].tolist(),
                eye=vector("Position", 3).tolist(), fx=f, fy=f, cx=u, cy=v, width=w, height=h), k[:3]


def projection(c):
    r = np.array([c["right"], c["down"], c["forward"]])
    K = np.array([[c["fx"],0,c["cx"]],[0,c["fy"],c["cy"]],[0,0,1]])
    return K @ np.column_stack((r, -r @ c["eye"]))


def rectify(image, c, radial):
    K = np.array([[c["fx"],0,c["cx"]],[0,c["fy"],c["cy"]],[0,0,1]])
    dist = np.array([*radial[:2],0,0,radial[2]])
    return cv.undistort(image, K, dist)


def ingest(path, output, maximum):
    require(path.suffix.lower() in [".jpg",".jpeg",".png"] and path.stat().st_size<=67108864, "photo size or type")
    with Image.open(path) as src:
        w,h = src.size
        require(max(w,h)<=8192 and src.mode=="RGB" and src.format in ("PNG","JPEG"), "RGB camera raster required")
        raw = path.with_suffix(".xmp").read_bytes()
        c,k = calibration(raw,w,h)
        pixels = np.asarray(src)
    image = rectify(pixels,c,k)
    scale = min(1,maximum/max(w,h))
    if scale < 1:
        image = cv.resize(image,(round(w*scale),round(h*scale)),interpolation=cv.INTER_AREA)
        for axis,old,new in [('x',w,image.shape[1]),('y',h,image.shape[0])]:
            c["f"+axis] *= new/old
            c["c"+axis] = (c["c"+axis]+.5)*new/old-.5
        c.update(width=image.shape[1],height=image.shape[0])
    data = cv.imencode(".png",cv.cvtColor(image,cv.COLOR_RGB2BGR))[1].tobytes()
    c["frame"] = digest(data)
    with (output/(c["frame"]+".png")).open("xb") as stream:
        stream.write(data)
    origin = dict(photo=digest(path.read_bytes()), calibration=digest(raw), pixels=digest(pixels.tobytes()))
    gray=cv.cvtColor(image,cv.COLOR_RGB2GRAY)
    keys,desc = cv.SIFT_create(nfeatures=12000,contrastThreshold=.018).detectAndCompute(gray,None)
    require(desc is not None and len(keys)>2,"no visual features")
    return c,origin,(np.array([p.pt for p in keys]),desc)


def match(first,other):
    cv.setRNGSeed(217)
    matcher=cv.FlannBasedMatcher(dict(algorithm=1,trees=5),dict(checks=96))
    def pairs(a,b):
        return {m.queryIdx:m.trainIdx for m,n in matcher.knnMatch(a,b,k=2) if m.distance<.78*n.distance}
    forward=pairs(first,other)
    back=pairs(other,first)
    return {i:j for i,j in forward.items() if back.get(j)==i}


def triangulate(cameras, pixels):
    # Camera 3 is never used for estimating XYZ.
    a,b,h=map(projection,cameras)
    points=cv.triangulatePoints(a,b,pixels[0].T,pixels[1].T).T
    good=np.abs(points[:,3])>1e-10
    points=points[good]/points[good,3,None]
    pixels=pixels[:,good]
    p=np.array([points@m.T for m in (a,b,h)])
    errors=np.linalg.norm(p[:,:,:2]/np.where(p[:,:,2:]==0,np.nan,p[:,:,2:])-pixels,axis=2)
    rays=[points[:,:3]-c["eye"] for c in cameras[:2]]
    sine=np.linalg.norm(np.cross(*rays),axis=1)/np.maximum(1e-12,np.prod([np.linalg.norm(x,axis=1) for x in rays],axis=0))
    train=(errors[:2].max(axis=0)<=.75)&(p[:2,:,2]>0).all(axis=0)&(sine>.02)
    keep=train&(errors[2]<=.75)&(p[2,:,2]>0)
    return [dict(xyz=points[i,:3].tolist(),pixels=pixels[:,i].tolist(),heldPx=float(errors[2,i]))
            for i in np.where(keep)[0]],int(train.sum())


def run(paths, output, maximum=2560):
    require(len(paths)==3 and 256<=maximum<=4096,"two cameras plus a held-out third required")
    output.mkdir(exist_ok=False)
    cams,origins,features=zip(*(ingest(p,output,maximum) for p in paths))
    require(len({x["pixels"] for x in origins})==3,"duplicate photographs")
    require(min(np.linalg.norm(np.subtract(cams[i]["eye"],cams[j]["eye"])) for i,j in ((0,1),(0,2),(1,2)))>1e-6,"duplicate camera")
    ab,ac=[match(features[0][1],f[1]) for f in features[1:]]
    common=sorted(ab.keys()&ac.keys())
    require(common,"no shared features")
    pixels=np.array([[features[i][0][m[k]] for k in common] for i,m in enumerate(({k:k for k in common},ab,ac))])
    tracks,train=triangulate(cams,pixels)
    print("three-view matches",len(common),"train",train,"validated",len(tracks))
    require(tracks,"no held-out support")
    manifest=dict(format="foundry-camera-set/1",cameras=cams,origins=origins,holdout=2,
                  coordinates="source rig",material=None,matched=len(common),train=train,landmarks=tracks)
    (output/"capture.json").write_text(json.dumps(manifest,allow_nan=False),encoding="utf8")


if __name__=="__main__":
    run([Path(s) for s in sys.argv[2:]],Path(sys.argv[1]))
