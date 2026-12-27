"""Run directly with python -I -B. Uses numeric fixtures, no renderer."""
import json
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools/offline"))
from daylight import _day, _sphere
from grade import compare, controls, finish, replay
from film import air, filter_frame
from imaging import save_linear
from render import digest, pixels
from surfaces import boundary, pigment, daylight_medium


def rejected(fn):
    try:
        fn()
    except (ValueError, FileExistsError):
        return
    raise AssertionError("Accepted invalid input")


def swatch():
    ramp = np.array([0, .018, .18, .3, .5, 1, 2, 4, 8, 16], dtype="f")
    linear = np.broadcast_to(ramp[None,:,None], (2,len(ramp),3)).copy()
    def grade(**kw):
        return np.asarray(finish(linear, dict(vignette=0, black=0, **kw)))
    result = grade()
    assert np.all(result[...,0] == result[...,2])
    assert np.all(np.diff(result[0,:,0].astype(int)) > 0)
    assert result[0,0,0] == 0 and 127 <= result[0,2,0] <= 130
    assert grade(warmth=.8)[0,2,0] > grade(warmth=.8)[0,2,2]
    assert grade(tint=-.8)[0,2,1] > grade(tint=-.8)[0,2,0]
    assert grade(rolloff=.2)[0,5,0] < grade(rolloff=.6)[0,5,0]
    assert grade(contrast=1.7)[0,1,0] < result[0,1,0]
    assert grade(exposureEV=-1)[0,6,0] == result[0,5,0]
    linear[1,-1] = [92,.05,3.2]
    assert np.all(grade()[0]==result[0])  # A bright neighbor cannot alter exposure.
    assert np.ptp(grade(saturation=0)[1,-1]) == 0 and linear[1,-1,0] == 92
    for setting in (dict(exposureEV=5),dict(tint=True),dict(saturation=float("nan")),dict(script=0)):
        rejected(lambda: controls(setting))
    return linear


def reopen(folder, linear):
    path = folder/"000003.linear.pfm"
    save_linear(path, linear)
    settings = dict(exposureEV=-.3, rolloff=.39)
    image, before, stats = compare(linear, settings, .03)
    before.save(folder/"000003.neutral.png")
    image.save(folder/"000003.png")
    row = dict(frame=3, linear=digest(path), neutral=digest(folder/"000003.neutral.png"),
               png=digest(folder/"000003.png"), grade=stats, layers=[dict(look=dict(bloom=.03))])
    data = dict(width=10,height=2,start=3,stop=4,world=dict(grade=settings),filmSha256="f"*64,
                frames=[row],denoise=False)
    (folder/"receipt.json").write_text(json.dumps(data), encoding="ascii")
    replay(folder, folder/"copy", 3, {})
    replay(folder, folder/"revision", 3, dict(warmth=.5))
    assert digest(folder/"copy/graded.png")==row["png"]!=digest(folder/"revision/graded.png")
    assert digest(folder/"revision/original.png")==row["png"]
    assert digest(folder/"revision/neutral.png")==row["neutral"] and digest(path)==row["linear"]
    assert np.array_equal(linear, pixels(path,10,2))
    rejected(lambda: replay(folder, folder/"copy", 3, {}))
    rejected(lambda: replay(folder, folder/"bad", 4, {}))
    row["grade"]["settings"]["warmth"] = .5
    (folder/"receipt.json").write_text(json.dumps(data), encoding="ascii")
    rejected(lambda: replay(folder, folder/"bad", 3, {}))
    row["grade"]["settings"]["warmth"] = 0
    (folder/"receipt.json").write_text(json.dumps(data), encoding="ascii")
    path.write_bytes(path.read_bytes()[:-1])
    rejected(lambda: replay(folder, folder/"bad", 3, {}))
    assert not (folder/"bad").exists()


def precision(folder):
    # Denoising can promote arrays. Playback after serialization must match
    # the exact pre- and post-grade display on both sides of the conversion.
    raw = np.random.default_rng(0).random((128,384,3),dtype="f")
    linear = filter_frame(raw,32)
    path = folder/"denoised.pfm"
    save_linear(path,linear)
    before = compare(linear,{},.01)
    after = compare(pixels(path,384,128),{},.01)
    assert all(np.array_equal(before[i],after[i]) for i in (0,1))


def material():
    spec = dict(seed=37,cycles=7)
    plain = pigment(spec,64,64)
    assert np.allclose(pigment(dict(spec, angle=90),64,64),np.rot90(plain),atol=1e-7)
    tiled = pigment(dict(spec,tiles=[2,1]),64,64)
    assert np.allclose(tiled[:,:32], tiled[:,32:])
    shape = ET.Element("shape")
    cutout = dict(width=2,height=2,values=[0,.5,.75,1])
    maps = dict(cutout=cutout, relief=dict(**spec, angle=31, scale=.0001))
    interface = boundary(shape,maps,2)
    assert shape.find("bsdf").get("type") == "mask" and interface.get("type")=="bumpmap"
    assert interface.find("texture/transform/rotate").get("angle")=="31"
    assert np.array_equal(pixels(Path("coverage2.pfm"),2,2)[...,0].flatten(),cutout["values"])
    rejected(lambda: boundary(shape,dict(cutout=dict(cutout,values=[0,0,1,2])),3))


def atmosphere():
    rays, area = _sphere(128)
    world = dict(sunYaw=90,sunPitch=37,power=.7,turbidity=2,sky=0)
    sharp, direction, direct = _day(world,rays,area)
    soft, _, remaining = _day(dict(world,sunRadius=3),rays,area)
    incident = (area*np.maximum(rays @ -direction,0))[...,None]
    assert np.allclose((sharp*incident).sum(axis=(0,1))+direct, (soft*incident).sum(axis=(0,1))+remaining)
    assert np.all(remaining<direct) and np.count_nonzero(soft>.01)>np.count_nonzero(sharp>.01)
    source = np.zeros((1,3,3),dtype="f")
    tint = [.7,.3,.1]
    aerial = air(source,np.array([[0,1,10]]),50,.15,1,tint)
    assert np.all(aerial[0,0]==0) and np.all(aerial[0,2]>aerial[0,1])
    assert aerial[0,2,0] > aerial[0,2,2]
    scene = ET.Element("scene")
    daylight_medium(scene, ET.Element("sensor"), dict(eye=[0,0,1],center=[0,0,0],radius=2),.15,tint)
    assert scene.find("medium/rgb[@name='albedo']").get("value")=="0.7,0.3,0.1"


with TemporaryDirectory() as temp:
    root = Path(temp)
    reopen(root,swatch())
    precision(root)
    cwd = Path.cwd()
    try:
        os.chdir(root)
        material()
    finally:
        os.chdir(cwd)
    atmosphere()
print("Grade, Gamut, replay, stale evidence, local UV channels, mask coverage, sun energy and haze passed.")
