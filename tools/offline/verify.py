"""Run the optional CPU calibration and negative checks without any client scenes."""
from xml.etree import ElementTree as ET
from pathlib import Path
import sys
import tempfile
import numpy as np
import subprocess
import shutil
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from render import HERE, render, pixels, run, runtime, digest

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    subprocess.run([shutil.which("node"), HERE / "cards.mjs"], check=True, cwd=root)
    settings = dict(yaw=0, pitch=.22, width=128, height=128, clipIndex=-1)
    images = {}
    for name in ("plain", "tilt", "metal", "emission", "texture", "glow"):
        folder = root / name
        source = root / (("plain" if name == "emission" else name) + ".glb")
        opts = settings.copy()
        if name == "emission":
            opts["emission"] = [dict(nodeId="tile", rgb=[2, 0, 0])]
        render(source, folder, opts, 64, 45, "scalar_rgb")
        images[name] = pixels(folder / "beauty.pfm", 128, 128)
        print(name, images[name][43:85, 43:85].mean(axis=(0, 1)),flush=True)
    quad = [images["texture"][y-6:y+6, x-6:x+6].mean(axis=(0, 1)) for y in (40, 88) for x in (40, 88)]
    print("quadrants", quad)

    def require(value, message):
        if not value:
            raise RuntimeError(message)

    for i, rgb in enumerate(quad[:3]):
        require(rgb[i] > .25 and max(np.delete(rgb, i)) < .04, "UV orientation or channel error")
    require(min(quad[-1]) > .25, "Missing white quadrant")
    center = {k: v[43:85, 43:85].mean(axis=(0, 1)) for k, v in images.items()}
    require(center["tilt"].mean() < .8 * center["plain"].mean(), "Normals lost")
    require(center["metal"].mean() < .6 * center["plain"].mean(), "Metal response lost")
    require(np.allclose(center["emission"] - center["plain"], [2,0,0], atol=.08), "Emission lost")

    require(np.allclose(center["glow"], center["emission"], atol=.02), "Authored strength lost")

    # Aim through the rim panel. A rear-facing tile may be dark, but the studio
    # floor outside its silhouette must not be hidden behind the softbox.
    rear = root / "rear"
    render(root / "rear.glb", rear, dict(settings, yaw=np.arctan2(2.,-3.), pitch=.48), 16, 45, "scalar_rgb")
    background = np.asarray(Image.open(rear / "mask.png")) == 0
    visible = pixels(rear / "beauty.pfm",128,128).mean(axis=2)[background]
    require(np.mean(visible > .001) > .96, "Studio light blocked the camera")

    # Same camera, lights, sampler and receiver with just the blocker removed.
    folder = root / "plain"
    xml = ET.parse(folder / "beauty.xml")
    xml.getroot().remove(xml.find("shape[@type='ply']"))
    xml.write(folder / "receiver.xml")
    binary, _ = runtime("scalar_rgb")
    cmd = [binary, "-m", "scalar_rgb", "-t", "4", "-o", "receiver.pfm", "receiver.xml"]
    run(cmd, folder, 30, "receiver", True)
    reference = pixels(folder / "receiver.pfm", 128, 128).mean(axis=2)
    receiver = np.asarray(Image.open(folder / "mask.png")) == 0
    drop = reference - images["plain"].mean(axis=2)
    shadow = (receiver & (drop > .025)).sum()
    print("shadow area", shadow)
    require(shadow > 64, "Missing contact shadow")
    before = digest(root / "plain.glb")
    try:
        runtime("cuda")
    except ValueError:
        pass
    else:
        raise AssertionError("Unexpected device fallback")
    try:
        run(cmd, folder, .00001, "expired", True)
    except subprocess.TimeoutExpired:
        pass
    else:
        raise AssertionError("Expected renderer timeout")
    try:
        render(root / "plain.glb", root / "expired", settings, 64, .00001, "scalar_rgb")
    except (TimeoutError, subprocess.TimeoutExpired):
        pass
    else:
        raise AssertionError("Expired job committed")
    require(not (root / "expired").exists() and digest(root / "plain.glb") == before,
            "A failed render published a job or changed the source")
    print("PASS CPU probes, missing device, process timeout and atomic failure")
