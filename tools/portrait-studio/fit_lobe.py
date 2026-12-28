"""Estimate a roughness field from registered, radiometrically corrected angular observations."""
from calibrated import np, require, cv, sys, Path, digest, json


def fit(half_cos, response, max_relative_error):
    # D(h) = A / (1 + (alpha^2 - 1) * (n dot h)^2)^2
    # with alpha = perceptual roughness squared. After removing the known
    # illumination, Fresnel and masking terms, inverse sqrt is affine in cos^2.
    require(half_cos.shape==response.shape and half_cos.ndim==3 and len(response)>=4,"angular coverage")
    require(0 < max_relative_error < 1,"fit tolerance")
    valid=np.all(np.isfinite(half_cos)&np.isfinite(response)&(response>0)&(half_cos>0)&(half_cos<=1),axis=0)
    with np.errstate(invalid="ignore",divide="ignore",over="ignore"):
        x=half_cos.astype(float)**2
        y=1/np.sqrt(response.astype(float))
        xm=x.mean(axis=0)
        ym=y.mean(axis=0)
        denom=((x-xm)**2).sum(axis=0)
        b=((x-xm)*(y-ym)).sum(axis=0)/denom
        a=ym-b*xm
        r4=1+b/a
        prediction=1/(a+b*x)**2
        err=np.sqrt(np.sum((prediction-response)**2,axis=0)/np.sum(response**2,axis=0))
        valid &= (denom>1e-6)&(a>0)&(r4>.01**4)&(r4<=1)&(err<=max_relative_error)
        width=np.where(valid,r4**.25,0)
    return width,err


def main(src, dest, tolerance):
    require(dest.suffix==".png" and not dest.exists(),"new PNG path required")
    with np.load(src,allow_pickle=False) as data:
        x=data["half_cos"]
        signal=data["corrected_specular"]
    width,err=fit(x,signal,tolerance)
    valid=width>0
    require(valid.any(),"no supported samples")
    codes=np.rint(width*65535).astype(np.uint16)
    raw=cv.imencode(".png",codes)[1].tobytes()
    report=dict(input=digest(src.read_bytes()),png=digest(raw),supported=int(valid.sum()),
                total=width.size,exposures=len(x),tolerance=tolerance,medianError=float(np.median(err[valid])))
    with dest.open("xb") as f:
        f.write(raw)
    with dest.with_suffix(".fit.json").open("x") as f:
        json.dump(report,f,indent=2)


if __name__=="__main__":
    main(Path(sys.argv[1]),Path(sys.argv[2]),float(sys.argv[3]))
