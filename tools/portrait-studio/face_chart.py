"""Build a registered neutral projection using verified original color frames."""
from continuous import *
from scipy.interpolate import LinearNDInterpolator


def separate_groom(color, controls):
    # Lashes and eyeliner in a reference move with its lids. Projecting them
    # onto static cheeks duplicates the independently animated lash geometry.
    yy,xx=np.ogrid[:color.shape[0],:color.shape[1]]
    for outer,inner,lower in [(33,133,145),(263,362,374)]:
        a,b,c=controls[[outer,inner,lower]]
        axis=b-a
        width=np.linalg.norm(axis)
        require(width>20 and abs(axis[0])>.7*width,"collapsed or rotated rig eye")
        u=((xx-a[0])*axis[0]+(yy-a[1])*axis[1])/width**2
        v=(yy-c[1]-(xx-c[0])*axis[1]/axis[0])/width
        # Only suppress dark outliers in the mobile lid band. Retain
        # illumination and unobscured skin. Never use the opposite eye.
        sample=color[(u>.1)&(u<.9)&(v>.5)&(v<.66)]
        require(len(sample)>100,"missing adjacent skin")
        skin=np.median(sample,axis=0)
        proximity=np.clip((.92-abs(u-.5))/.19,0,1)*np.clip((.74-abs(v-.21))/.21,0,1)
        darkness=np.clip((.90-color.mean(2)/max(1,skin.mean()))/.39,0,1)
        # Feather an envelope around connected dark strands instead of
        # thresholding each pixel and leaving fragments of highlighted hair.
        radius=max(1,round(.037*width))
        envelope=cv.dilate(darkness,np.ones((radius*2+1,)*2,np.uint8))
        envelope=cv.GaussianBlur(envelope,(0,0),radius*2.)
        weight=(proximity*np.minimum(1,1.4*envelope))[:,:,None]
        color+=weight*(skin*(.77+.20*np.clip(v[:,:,None]*2,0,1))-color)
    return color


def separate_skin(color, controls):
    """Remove projected occluders and lip bleed using the registered face frame."""
    left,right=controls[[61,291]]
    width=np.linalg.norm(left-right)
    require(width>45 and right[0]>left[0],"unregistered mouth")
    # Repair only pigment outside the vermilion. Leave the oral opening intact.
    ring=controls[[61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146]]
    inside=np.zeros(color.shape[:2],np.uint8)
    cv.fillPoly(inside,[np.rint(ring).astype(np.int32)],1)
    outside=cv.distanceTransform(1-inside,cv.DIST_L2,5)
    yy,xx=np.ogrid[:inside.shape[0],:inside.shape[1]]
    for x,y in (left,right):
        r=np.hypot(xx-x,yy-y)/width
        ring_skin=color[(r>.14)&(r<.20)&(outside>width*.08)]
        require(len(ring_skin)>30,"no skin around mouth")
        skin=np.median(ring_skin,axis=0)
        red=color[:,:,2]-color[:,:,1]
        excess=np.clip((red-(skin[2]-skin[1])-3)/20,0,1)
        residual=np.abs(color-skin).mean(2)
        contrast=np.maximum(excess,np.clip((residual-4)/16,0,1))
        weight=np.clip((.18-r)/.075,0,1)*np.clip(outside/(width*.018),0,1)*contrast
        # Sample the skin just above or below the mouth, excluding the oral seam.
        donor=np.roll(color,int(width*.14),axis=0)
        donor[int(y):]=np.roll(color,-int(width*.14),axis=0)[int(y):]
        weight=cv.GaussianBlur(weight,(0,0),width*.009)
        color+=(donor-color)*weight[:,:,None]
    # Narrow dark strands present in the photograph must not float on
    # the reconstructed cheeks. Exclude the mouth, nose and orbital rims.
    gray=cv.cvtColor(color.astype(np.float32),cv.COLOR_BGR2GRAY)
    line=cv.morphologyEx(gray,cv.MORPH_BLACKHAT,cv.getStructuringElement(cv.MORPH_ELLIPSE,(9,9)))
    mid=(left+right)/2
    zone=(np.abs(xx-mid[0])>.68*width)&(yy>max(controls[145,1],controls[374,1])+.2*width)&(yy<mid[1]+.24*width)
    count,labels,stats,_=cv.connectedComponentsWithStats(np.uint8((line>8)&zone))
    keep=(stats[:,cv.CC_STAT_HEIGHT]>.13*width)&(stats[:,cv.CC_STAT_WIDTH]<.48*width)
    keep[0]=False
    # Only lift narrow negative ridges. Do not erase adjacent skin detail.
    blurred=cv.medianBlur(np.uint8(np.clip(color,0,255)),13).astype(np.float32)
    alpha=cv.GaussianBlur(cv.dilate(np.float32(keep[labels]),np.ones((7,7),np.uint8)),(0,0),1.1)
    return color+alpha[:,:,None]*np.maximum(blurred-color,0)


def chart(record,rig,fit,folder):
    target=np.array(rig["xy"])[:468]
    inputs=[]
    for i,f in enumerate(record["frames"]):
        if i==fit["hold"]:continue
        obs=np.asarray(f["xy"])[:468]
        M,_=cv.estimateAffinePartial2D(target,obs,method=cv.LMEDS)
        pred=target@M[:,:2].T+M[:,2]
        scale=np.linalg.norm(M[0,:2])
        error=np.median(np.linalg.norm(pred-obs,axis=1))/scale
        inputs.append((error/np.sqrt(scale),f,M,obs))
    yy,xx=np.mgrid[0:800:2,0:720:2]
    coords=np.stack((xx,yy),axis=-1)
    frames=[]
    for score,f,M,obs in sorted(inputs,key=lambda a:a[0])[:3]:
        require(Path(f["id"]).name==f["id"],"bad camera name")
        path=folder/(f["id"]+".jpg")
        photo=path.read_bytes()
        xmp=path.with_suffix(".xmp").read_bytes()
        require(digest(photo)==f["image"] and digest(xmp)==f["xmp"],"capture changed")
        im=cv.imdecode(np.frombuffer(photo,np.uint8),cv.IMREAD_COLOR|cv.IMREAD_IGNORE_ORIENTATION)
        cam,k=calibration(xmp,im.shape[1],im.shape[0])
        require(cam==f["camera"],"camera mismatch")
        image=rectify(im,cam,k)
        # Continue the edge displacements smoothly past the visible oval.
        residual=obs-target@M[:,:2].T-M[:,2]
        boundary=np.array([[x,y] for x in range(-100,901,100) for y in [-120,920]]+
                          [[x,y] for x in [-100,900] for y in range(0,901,100)])
        field=LinearNDInterpolator(np.vstack([target,boundary]),np.vstack([residual,np.zeros_like(boundary)]))
        local=field(coords)
        warp=coords@M[:,:2].T+M[:,2]+cv.GaussianBlur(local,(0,0),.72)
        uv=cv.resize(warp.astype("f"),(1440,1600),interpolation=cv.INTER_CUBIC)
        pix=cv.remap(image,uv,None,cv.INTER_CUBIC,borderMode=cv.BORDER_REPLICATE)
        frames.append(pix.astype("f"))
        print("camera",f["id"],round(score,3))
    # Preserve fine detail from the least foreshortened projection. Supplement
    # broad illumination using the remaining aligned views.
    main=frames[0]
    bulk=cv.GaussianBlur(main,(0,0),12)
    center=cv.GaussianBlur(np.median(frames,axis=0),(0,0),12)
    output=main*np.clip((center+10)/(bulk+10),.80,1.25)
    # Outside the observed facial oval the warp may carry hair or background
    # onto the temples. Extend skin from inside the oval with a feathered rim.
    mask=np.zeros(output.shape[:2],np.uint8)
    cv.fillConvexPoly(mask,cv.convexHull(np.int32(target*2)),1)
    distance=cv.distanceTransform(mask,cv.DIST_L2,5)
    mix=np.clip((distance-6)/40,0,1)[:,:,None]
    low=cv.resize(output,(180,200),interpolation=cv.INTER_AREA)
    outside=cv.resize(np.uint8(distance<34),(180,200),interpolation=cv.INTER_NEAREST)
    fill=cv.inpaint(np.uint8(np.clip(low,0,255)),outside,4,cv.INPAINT_NS)
    output=output*mix+cv.resize(fill,(1440,1600),interpolation=cv.INTER_CUBIC)*(1-mix)
    return np.uint8(np.clip(separate_skin(separate_groom(output,target*2),target*2),0,255))


if __name__=="__main__":
    data,anchors,solution,folder,out=map(Path,sys.argv[1:])
    record=json.loads(data.read_bytes())
    fit=json.loads(solution.read_bytes())
    rig=json.loads(anchors.read_bytes())
    require(fit["capture"]==digest(data.read_bytes()) and rig["source"]==fit["source"]
            and fit["anchors"]==digest(anchors.read_bytes()),"unbound fit")
    image=chart(record,rig,fit,folder)
    with out.open("xb") as stream:
        stream.write(cv.imencode(".png",image)[1].tobytes())
    with Path(str(out)+".json").open("x") as receipt:
        json.dump(dict(chart=digest(out.read_bytes()),solution=digest(solution.read_bytes())),receipt)
