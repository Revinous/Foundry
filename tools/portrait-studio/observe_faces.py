"""Local index of face observations. Store pixel landmarks only, never learned depth."""
from calibrated import np,cv,Path,sys,require,digest,calibration,rectify,json,projection
import mediapipe as mp


def observe(paths, model, output):
    api=mp.tasks.vision
    raw=model.read_bytes()
    options=api.FaceLandmarkerOptions(base_options=mp.tasks.BaseOptions(model_asset_buffer=raw),num_faces=2)
    output.mkdir(exist_ok=False)
    seen=set()
    frames=[]
    with api.FaceLandmarker.create_from_options(options) as reader:
        for path in paths:
            require(path.stat().st_size<=67108864,"image size")
            raw_image=path.read_bytes()
            fingerprint=digest(raw_image)
            require(fingerprint not in seen,"duplicate camera file")
            seen.add(fingerprint)
            xml=path.with_suffix(".xmp").read_bytes()
            im=cv.imdecode(np.frombuffer(raw_image,np.uint8),cv.IMREAD_COLOR|cv.IMREAD_IGNORE_ORIENTATION)
            require(im is not None and max(im.shape)<=8192,"camera dimensions")
            h,w=im.shape[:2]
            c,k=calibration(xml,w,h)
            image=rectify(im,c,k)
            small=cv.resize(image,None,fx=.25,fy=.25,interpolation=cv.INTER_AREA)
            def detect(rgb):
                return reader.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv.cvtColor(rgb,cv.COLOR_BGR2RGB))).face_landmarks
            faces=detect(small)
            require(len(faces)<=1,"more than one subject")
            if not faces:
                continue
            xy=np.array([[a.x*w,a.y*h] for a in faces[0]])
            extent=np.ptp(xy,axis=0)
            x,y=np.maximum(0,xy.min(0)-extent*.45).astype(int)
            crop=image[y:int(xy[:,1].max()+extent[1]*.45),x:int(xy[:,0].max()+extent[0]*.45)]
            found=detect(crop)
            require(len(found)<=1,"ambiguous crop")
            if found:
                xy=np.array([[a.x*crop.shape[1]+x,a.y*crop.shape[0]+y] for a in found[0]])
            if xy.shape!=(478,2) or not ((xy>0)&(xy<[w,h])).all():
                continue
            require(all(np.linalg.norm(np.subtract(c['eye'],f['camera']['eye']))>1e-6 for f in frames),"duplicate camera")
            frame=dict(image=fingerprint,xmp=digest(xml),camera=c,xy=xy.tolist(),id=path.stem)
            frames.append(frame)
            print(path.name,xy[1].round(),flush=True)
    require(len(frames)>=4,"need three overlapping cameras plus an unused fourth")
    (output/"faces.json").write_text(json.dumps(dict(detector=digest(raw),frames=frames),allow_nan=False))


if __name__=="__main__":
    observe([Path(x) for x in sys.argv[3:]],Path(sys.argv[1]),Path(sys.argv[2]))
