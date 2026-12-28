"""Densify sparse rig points by local optical flow, with an unused third view for reprojection."""
from calibrated import cv, np, projection, require, triangulate, json, Path, digest, sys


def grow(cams, images, landmarks, stride=5):
    initial=np.asarray([p["pixels"][0] for p in landmarks],np.float32)
    require(len(initial)>=4,"insufficient sparse overlap")
    x,y,w,h=cv.boundingRect(initial)
    margin=int(min(images[0].shape)*.08)
    x0,y0=max(x-margin,0),max(y-margin,0)
    w,h=min(x+w+margin,images[0].shape[1])-x0,min(y+h+margin,images[0].shape[0])-y0
    x,y=x0,y0
    require(stride>=1 and w*h/stride**2<=1000000,"sampling workload")
    yy,xx=np.mgrid[y:y+h:stride,x:x+w:stride]
    uv=np.column_stack([xx.ravel(),yy.ravel()]).astype(np.float32)
    # Estimate an initial depth from the closest verified seed. Refitting
    # below only uses observations, never this prior as an output coordinate.
    tree=cv.flann_Index(initial,dict(algorithm=1,trees=3))
    ids,dist=tree.knnSearch(uv,1,params=dict(checks=32))
    near=dist[:,0]<(min(images[0].shape)*.08)**2
    uv=uv[near]
    xyz=np.array([p["xyz"] for p in landmarks])[ids[near,0]]
    a=projection(cams[0])
    dep=xyz@a[2,:3]+a[2,3]
    world=(np.column_stack([uv,np.ones(len(uv))])*dep[:,None]-a[:,3])@np.linalg.inv(a[:,:3]).T
    pixels=[uv]
    valid=np.ones(len(uv),bool)
    config=dict(winSize=(15,15),maxLevel=2,flags=cv.OPTFLOW_USE_INITIAL_FLOW,minEigThreshold=.00008)
    for c,im in zip(cams[1:],images[1:]):
        m=projection(c)
        p=world@m[:,:3].T+m[:,3]
        seed=(p[:,:2]/p[:,2:]).astype(np.float32)
        # Warp to a common tangent plane, then recover off-plane parallax.
        plane=np.zeros((4,3))
        plane[:3,:2]=np.array([cams[0]["right"],cams[0]["down"]]).T
        plane[:,2]=[*np.median(xyz,axis=0),1]
        homography=(a@plane)@np.linalg.inv(m@plane)
        ref=cv.warpPerspective(im,homography,images[0].shape[::-1])
        guess=cv.perspectiveTransform(seed[:,None,:],homography)[:,0]
        flow,ok,err=cv.calcOpticalFlowPyrLK(images[0],ref,uv,guess,**config)
        back,again,_=cv.calcOpticalFlowPyrLK(ref,images[0],flow,uv.copy(),**config)
        valid &= ok.ravel().astype(bool)&again.ravel().astype(bool)&(err.ravel()<15)&(np.linalg.norm(back-uv,axis=1)<.65)
        xy=cv.perspectiveTransform(flow[:,None,:],np.linalg.inv(homography))[:,0]
        valid &= ((xy>=0)&(xy<[c["width"],c["height"]])).all(axis=1)
        pixels.append(xy)
    require(valid.any(),"no reciprocal tracks")
    return triangulate(cams,np.asarray(pixels,dtype=float)[:,valid])


def main(folder, stride=5):
    raw=(folder/"capture.json").read_bytes()
    record=json.loads(raw)
    cams=record["cameras"]
    require(len(cams)==3 and record["holdout"]==2,"camera set")
    images=[]
    for c in cams:
        key=c["frame"]
        require(len(key)==64 and all(ch in "0123456789abcdef" for ch in key),"digest")
        data=(folder/(key+".png")).read_bytes()
        require(digest(data)==key,"frame changed")
        image=cv.imdecode(np.frombuffer(data,np.uint8),cv.IMREAD_GRAYSCALE)
        require(image.shape==(c["height"],c["width"]),"dimensions")
        images.append(image)
    points,count=grow(cams,images,record["landmarks"],stride)
    require(points,"no verified tracks")
    print("reciprocal train",count,"held out",len(points),"median px",np.median([p["heldPx"] for p in points]))
    with (folder/"dense.json").open("x") as f:
        json.dump(dict(source=digest(raw),stride=stride,train=count,landmarks=points),f,allow_nan=False)
    with (folder/"surface.ply").open("x") as f:
        print("ply\nformat ascii 1.0\nelement vertex",len(points),file=f)
        print("property float x\nproperty float y\nproperty float z\nend_header",file=f)
        for p in points:
            print(*p["xyz"],file=f)


if __name__=="__main__":
    main(Path(sys.argv[1]),int(sys.argv[2]) if len(sys.argv)>2 else 5)
