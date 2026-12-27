"""Internal worker for a compiler-generated opaque frame in a private scratch folder."""
import json
from pathlib import Path
import numpy as np
import mitsuba as mi

mi.set_variant("scalar_rgb")
if mi.__version__ != "3.9.1" or mi.variant() != "scalar_rgb":
    raise RuntimeError("Unexpected AOV renderer")
scene = mi.load_file("channels.xml")
expected = ["image.R","image.G","image.B","image.A","distance.T","n.X","n.Y","n.Z",
            "reflect.R","reflect.G","reflect.B","object.I"]
if scene.integrator().aov_names() != expected:
    raise ValueError("Changed native AOV order")
pixels = np.array(mi.render(scene, spp=1, seed=0), dtype="<f4")
if pixels.ndim != 3 or pixels.shape[2] != 11 or not np.isfinite(pixels).all():
    raise ValueError("Bad native channels")
names = [shape.id() for shape in scene.shapes()]
ids = pixels[:,:,10]
hit = ids > 0
if not np.array_equal(hit,pixels[:,:,3]>0) or np.any(ids%1) or ids.max()>len(names) or ids.min()<0:
    raise ValueError("Unbound first hit")
if not np.allclose(np.linalg.norm(pixels[:,:,4:7][hit],axis=-1),1,atol=.0002):
    raise ValueError("Invalid shading normal")
for name,a in (("linear",pixels[:,:,:3]),("normal",pixels[:,:,4:7]),("albedo",pixels[:,:,7:10]),
               ("distance",pixels[:,:,3]),("shape",ids.astype("<u4"))):
    a.tofile(Path("ready")/(name+(".u32" if name=="shape" else ".f32")))
Path("channels.json").write_text(json.dumps(dict(shapeTable=names, order=expected,
    size=list(pixels.shape),version=mi.__version__,variant=mi.variant())), encoding="utf8")
