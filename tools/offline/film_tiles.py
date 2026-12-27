"""Replay bounded Mitsuba crop jobs, always at the requested film pitch."""
from xml.etree import ElementTree as ET
from hashlib import sha256
import numpy as np

# Work per isolated GPU launch. A failed crop is disposable, including
# its native context. Keep the frame deadline owned by the caller.
RAYS = 96 * 1024 * 1024


def trace(work, name, size, samples, step, binary, variant, pixels, save, seed, offset=(0, 0)):
    width, height = size
    source = work / (name + ".xml")
    original = source.read_bytes()
    result = np.empty((height, width, 3), dtype="f")
    success, faults, logs = [], [], []
    key = lambda data: sha256(data).hexdigest()

    def crop(x, y, w, h):
        if w*h*samples > RAYS:
            split(x, y, w, h)
            return
        job = ET.fromstring(original)
        film = job.find("sensor/film")
        for attr, value in zip(("offset_x","offset_y","width","height"),
                               (offset[0]+x, offset[1]+y, w, h), strict=True):
            field = film.find(f"integer[@name='crop_{attr}']")
            if field is None:
                field = ET.SubElement(film,"integer",name="crop_"+attr)
            field.set("value", str(value))
        # Stable across shutter samples and animation frames. Avoid repeating
        # the same sampler coordinates along adjacent crop boundaries.
        actual_seed = (seed + (y*width+x)*2654435761) & 0x7fffffff
        job.find("sensor/sampler/integer[@name='seed']").set("value", str(actual_seed))
        xml = ET.tostring(job)
        (work/"tile.xml").write_bytes(xml)
        out = work/"tile.pfm"
        out.unlink(missing_ok=True)
        try:
            step([binary,"-m",variant,"-t","4","-o","tile.pfm","tile.xml"],work,"tile",True)
        except RuntimeError as exc:
            if "CUDA_ERROR_ILLEGAL_ADDRESS" not in str(exc) or max(w,h)<64 or len(faults)>=4:
                raise
            faults.append(dict(box=[x,y,w,h], reason="CUDA_ERROR_ILLEGAL_ADDRESS", xml=key(xml)))
            split(x,y,w,h)
            return
        data = pixels(out,w,h)
        result[y:y+h,x:x+w] = data
        log = (work/"tile.log").read_bytes()
        logs.append(log)
        success.append(dict(box=[x,y,w,h],seed=actual_seed,xml=key(xml),log=key(log),raw=key(out.read_bytes())))

    def split(x, y, w, h):
        if w>=h and w>1:
            crop(x,y,w//2,h)
            crop(x+w//2,y,w-w//2,h)
        elif h>1:
            crop(x,y,w,h//2)
            crop(x,y+h//2,w,h-h//2)
        else:
            raise ValueError("One pixel exceeds GPU batch capacity")

    crop(0,0,width,height)
    save(work/(name+".pfm"), result)
    (work/(name+".log")).write_bytes(b"\n".join(logs))
    return result, dict(crops=success,recovered=faults,offset=offset,raysPerLaunch=RAYS)
