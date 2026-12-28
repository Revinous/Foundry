"""Lift a single face from a registered color and XYZ scan into its own frame."""
import numpy as np
from calibrated import require


def lift_pixels(xy, xyz):
    height,width=xyz.shape[:2]
    require(xyz.shape==(height,width,3) and xyz.dtype.kind=="f","expected XYZ image")
    require(xy.shape==(478,2) and np.isfinite(xy).all(),"invalid face observations")
    ij=np.rint(xy).astype(int)
    require((ij>=0).all() and (ij<[width,height]).all(),"face outside depth image")
    result=xyz[ij[:,1],ij[:,0]].copy()
    result[~np.isfinite(result).all(1) | (result==0).all(1)]=np.nan
    require(np.isfinite(result[:,0]).sum()>=240,"insufficient facial depth")
    return result


def scan_observation(rgb,xyz,model):
    import mediapipe as mp
    require(rgb.dtype==np.uint8 and rgb.shape==xyz.shape and max(rgb.shape)<=8192,
            "unaligned color and depth")
    api=mp.tasks.vision
    opts=api.FaceLandmarkerOptions(base_options=mp.tasks.BaseOptions(model_asset_buffer=model),num_faces=2)
    image=mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(rgb))
    with api.FaceLandmarker.create_from_options(opts) as reader:
        faces=reader.detect(image).face_landmarks
    require(len(faces)==1,"need one face in registered scan")
    xy=np.array([[p.x,p.y] for p in faces[0]])*np.array(rgb.shape[1::-1])
    return lift_pixels(xy,xyz)
