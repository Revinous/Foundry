"""Pinned CPU transport qualification. Run with the offline environment and -I -B."""
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OFFLINE = ROOT / "tools" / "offline"
sys.path.insert(0, str(OFFLINE))
from native import compile_pose, plugin_identity
from render import run


def render(root, name, count=1, **controls):
    folder = root / name
    folder.mkdir()
    run([shutil.which("node"), ROOT/"test/native-fixture.mjs", json.dumps(controls)], folder, 15, "author")
    command = [sys.executable, "-I", "-B", OFFLINE/"film.py", "film.json", "render",
               "--world", "world.json", "--samples", "12", "--steps", "1", "--count", str(count),
               "--width", "128", "--timeout", "30", "--checkpoints", "cache"]
    def trace():
        return subprocess.run(command, cwd=folder, timeout=35, check=True, stdout=subprocess.PIPE,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), text=True).stdout
    trace()
    receipt = json.loads((folder/"render/receipt.json").read_bytes())
    assert receipt["variant"] == "scalar_rgb"
    assert all(k in receipt["plugins"] for k in ("instance","shapegroup","principledthin","mask","bsplinecurve"))
    images = []
    for i in range(count):
        with Image.open(folder/f"render/{i:06}.png") as image:
            images.append(np.asarray(image, dtype=float))
    if count > 1 and name == "shared":
        next((folder/"cache").glob("*/000001.png")).write_bytes(b"damaged")
        command[5] = "reopen"
        log = trace()
        assert "Verified checkpoint 0" in log and "Frame 1 spp" in log and "Verified checkpoint 1" not in log
        assert (folder/"render/000000.png").read_bytes() == (folder/"reopen/000000.png").read_bytes()
        assert (folder/"render/000001.png").read_bytes() == (folder/"reopen/000001.png").read_bytes()
    return [r["layers"][0]["native"] for r in receipt["frames"]], images


def exceptions():
    # Negative scale is forbidden by the scene author. Exercise the numeric
    # transport boundary directly, alongside deformation and emitter exclusions.
    source = dict(positions=[0,0,0,1,0,0,0,1,0], indices=[0,1,2], normals=[0,0,1]*3,
                  emission=[0,0,0], maps={})
    parts = [dict(index=i, prototype=0, matrix=np.eye(4).flatten().tolist()) for i in range(6)]
    parts[2]["matrix"][0] = -1
    parts[3]["positions"] = [0,0,0,2,0,0,0,1,0]
    parts[4]["prototype"] = 1
    pose = dict(parts=parts, roles=[None]*5+["skin"], pathsMM=[0]*5+[1], maps=[None]*6,
                world={}, prototypes=[source, dict(source, emission=[1,0,0])])
    metrics = compile_pose(pose)
    assert metrics["nativeInstances"] == 2
    assert metrics["expanded"] == dict(mirrored=1, deformed=1, emitter=1, medium=1)
    assert pose["parts"][2]["rest"] == source["positions"] and pose["parts"][2]["deformed"]


def first_hit(root, beauty):
    spec = importlib.util.spec_from_file_location("inspection", OFFLINE/"native-depth.py")
    inspection = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(inspection)
    for name in ("shared", "expanded", "curves"):
        folder = root/name
        inspection.measure(folder/"film.json", folder/"depth", folder/"world.json", width=128)
    shared = root/"shared/depth"
    z = np.fromfile(shared/"depth.f32", "<f4").reshape(72,128)
    hit = np.fromfile(shared/"coverage.u8", "u1").reshape(72,128)
    receipt = json.loads((shared/"receipt.json").read_bytes())
    camera = receipt["camera"]
    assert np.array_equal(hit,z>0) and receipt["hits"]==hit.sum()
    assert np.array_equal(hit,np.fromfile(root/"expanded/depth/coverage.u8","u1").reshape(hit.shape))
    assert abs(z[36,64]-(camera["eye"][2]-.001*camera["radius"])) < .001
    foreground = np.abs(beauty[:,:,1]-beauty[:,:,0])>20
    overlap = (hit & foreground).sum()/(hit | foreground).sum()
    assert overlap > .8
    print("First-hit overlap with 12-sample beauty:", overlap)
    assert 0 < sum((root/"curves/depth/coverage.u8").read_bytes()) < hit.sum()
    with np.testing.assert_raises_regex(ValueError, "requires opaque"):
        folder = root/"cutout"
        inspection.measure(folder/"film.json", folder/"depth", folder/"world.json", width=128)
    assert not (folder/"depth").exists()
    with np.testing.assert_raises_regex(ValueError, "plugin"):
        plugin_identity(root/"missing.exe")


def check(root):
    exceptions()
    shared, images = render(root, "shared", 2)
    expanded, control = render(root, "expanded", 2, expanded=True)
    assert [s["nativeInstances"] for s in shared] == [4, 3]
    assert [s["submittedTriangles"] for s in shared] == [4, 4]
    assert [s["submittedTriangles"] for s in expanded] == [10, 8]
    assert shared[0]["plyBytes"] < expanded[0]["plyBytes"]
    errors = [np.abs(a-b).mean() for a,b in zip(images,control)]
    print("Expanded vs shared mean absolute RGB errors:", errors)
    assert max(errors) < .25
    assert images[0][36,22,1] > images[1][36,22,1] + 50
    assert images[0][36,106,0] > images[0][36,106,1] + 50
    assert np.abs(images[0][:,53:75]-images[1][:,53:75]).mean() > 5
    _, leaf = render(root, "leaf", leaf=True)
    _, masked = render(root, "cutout", leaf=True, cutout=True)
    assert np.abs(leaf[0][:,:88]-masked[0][:,:88]).mean() > 3
    assert np.allclose(leaf[0][:,97:], masked[0][:,97:])
    curves, splines = render(root, "curves", curves=True)
    assert curves[0]["realizedCurves"] == 10 and curves[0]["submittedCurves"] == 4
    assert curves[0]["submittedTriangles"] == 0
    assert (splines[0][:,:,1]-splines[0][:,:,0] > 20).sum() > 200
    first_hit(root, images[0])
    print("CPU comparison, visibility, independent motion, override, selective rebuild, leaves and splines passed.")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        check(Path(tmp))
