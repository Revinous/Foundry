"""Small numeric regression checks. No native renderer or model calls."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from surfaces import field, reframe
from film import filter_frame
from checkpoint import checkpoint, recover, identity, sha

# One welded UV cut rotates onto a vertical plane. An authored hard normal
# at the coincident corner must remain separate, even after deformation.
base = np.array([[0,0,0],[1,0,0],[0,1,0],[1,0,0],[1,1,0],[0,1,0]], dtype=float)
normals = np.tile([0.,0.,1.], (6,1))
normals[5] = [1,0,0]
item = dict(rest=base, positions=base[:,[0,2,1]], indices=[0,1,2,3,4,5])
out = reframe(item, normals)
assert np.allclose(out[:5], [0,-1,0]) and np.allclose(out[5], [1,0,0])
assert np.array_equal(out[1],out[3])
try:
    reframe(dict(item,positions=np.zeros_like(base)), normals)
    raise AssertionError("Collapsed surface")
except ValueError:
    pass
spec = dict(seed=11,cycles=7)
a = field(spec,64)
assert np.array_equal(a, field(spec,64)) and not np.array_equal(a,field(dict(spec,seed=77),64))
assert abs(a[:,0]-a[:,-1]).mean()<.25

# Chromatic impulses disappear on both rough and transmitting materials;
# a supported specular ribbon should survive. Raw evidence is immutable.
src = np.full((24,48,3), .055, dtype=np.float32)
src[12,12]=[11.,18.,.03]
src[6,:,:]=1.5
src[15:,::2,:]+=.015
mask = np.indices(src.shape[:2])[1]<24
filtered=filter_frame(src,128,mask)
control=src.copy()
control[12,12]=.055
assert src[12,12,1]==18 and np.allclose(filtered[12,12],filter_frame(control,128,mask)[12,12])
assert filtered[6].min()>1.49
assert filtered[18:,2:20].std()<filtered[18:,26:44].std()

# Simulate interruption after one frame commits and before the next does.
with TemporaryDirectory() as scratch:
    folder=Path(scratch)
    cache=folder/"private"
    log=folder/"000000-0.log"
    png=folder/"000000.png"
    log.write_bytes(b"trace")
    png.write_bytes(b"png")
    sample=dict(shot="a",camera={},look={},optics={},local=0,timeMs=0)
    row=dict(frame=0,shot="a",png=sha(png),layers=[dict(**sample,seed=0,log=sha(log))])
    key=identity(sample)
    checkpoint(cache,key,folder,row)
    png.unlink()
    assert recover(cache,key,folder,0,[sample])==row and sha(png)==row["png"]
    assert recover(cache,key,folder,1,[sample]) is None
    assert recover(cache,identity(dict(sample,look={"key":2})),folder,0,[sample]) is None
    assert recover(cache,key,folder,0,[dict(sample,camera={"lens":45})]) is None
    next(cache.rglob("*.png")).write_bytes(b"broken")
    assert recover(cache,key,folder,0,[sample]) is None
print("Checked normal transport, seam, crease, collapse, periodic detail, fireflies, retained line, mask and checkpoint replay.")
