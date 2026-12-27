"""Opt-in opaque first-hit inspection. One ray per pixel at one frame centre."""
import argparse
import json
from pathlib import Path
import shutil
import os
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
from xml.etree import ElementTree as ET

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from film import convert, write
from native import plugin_identity
from render import digest, pixels, run, runtime


def measure(film, output, world=None, frame=0, width=320, timeout=60, channels=False):
    start = time.monotonic()
    if output.exists() or output.is_symlink() or timeout <= 0:
        raise ValueError("Expected a fresh destination and positive deadline")
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node required")
    binary, versions = runtime("scalar_rgb")
    plugins = plugin_identity(binary)
    height = width*9//16
    modules = [HERE/name for name in ("native-depth.py", "film-plan.mjs", "film.py", "film-worker.py",
               "native.py", "stage.py", "bridge.py", "surfaces.py", "daylight.py", "imaging.py", "render.py")]
    if channels:
        modules.append(HERE/'opaque-aov.py')
    hashes = {p.name:digest(p) for p in modules}
    with TemporaryDirectory(dir=output.parent) as scratch:
        work = Path(scratch)
        ready = work/"ready"
        ready.mkdir()

        def step(cmd, name, native=False):
            remaining = timeout - (time.monotonic()-start)
            if remaining <= 0:
                raise TimeoutError("Depth deadline")
            return run(cmd, work, remaining, name, native)

        shutil.copyfile(film, work/"film.json")
        source = digest(work/"film.json")
        binding = json.loads(world.read_bytes()) if world else dict(filmSha256=source, world={})
        if set(binding) != {"filmSha256", "world"} or binding["filmSha256"] != source:
            raise ValueError("Wrong film for this world")
        settings = binding["world"]
        write(work/"world.json", binding)
        options = dict(width=width, height=height, start=frame, count=1, steps=1)
        step([node, HERE/"film-plan.mjs", json.dumps(options)], "plan")
        plan = json.loads((work/"plan.json").read_bytes())
        sample, = json.loads((work/f"{frame}.json").read_bytes())
        # The depth integrator only intersects geometry. It never evaluates the
        # BSDF and would otherwise fill holes or stop at the atmosphere shell.
        if (any(settings.get(k) for k in ("cutout", "water", "skin", "airVolume")) or
                any(settings.get("leaf", {}).values()) or any(p.get("transmission") for p in
                plan["parts"] + plan.get("prototypes", []))):
            raise ValueError("Native first-hit depth requires opaque geometry without cutouts or volumes")
        write(work/"frame.json", convert(plan, sample, settings, 0, 4 if channels else 1))
        step([sys.executable, "-I", "-B", "-W", "error", HERE/"film-worker.py", "1"], "convert")
        tree = ET.parse(work/"beauty.xml")
        root = tree.getroot()
        channel_info = None
        if channels:
            # Preserve the pose and optical model. A box filter and exactly one ray
            # keep indices integral. Refuse ambiguous instance aliases.
            if root.findall(".//shape[@type='instance']"):
                raise ValueError("Unresolved AOV instance identity")
            from copy import deepcopy
            tree2 = deepcopy(tree)
            scene = tree2.getroot()
            original = scene.find("integrator")
            scene.remove(original)
            aov = ET.Element("integrator", type="aov")
            ET.SubElement(aov, "string", name="aovs",
                          value="distance:depth,n:sh_normal,reflect:albedo,object:shape_index")
            original.set("name","image")
            aov.append(original)
            scene.insert(0,aov)
            scene.find(".//film/string[@name='file_format']").set("value","openexr")
            meshes = scene.findall("shape[@type='ply']")
            indices = [p["index"] for p,g in zip(plan["parts"],sample["geometry"], strict=True) if g]
            if len(meshes)!=len(indices) or not meshes:
                raise ValueError("Expected independent mesh parts for diagnostic identities")
            for obj, node in zip(meshes, indices, strict=True):
                obj.set("id","foundry_node_"+str(node))
            tree2.write(work/"channels.xml")
            env = {k:os.environ[k] for k in ("SystemRoot","TEMP","TMP","WINDIR") if k in os.environ}
            env["PATH"] = os.path.join(env.get("SystemRoot",""),"System32")
            result = subprocess.run([sys.executable,"-I","-B",HERE/"opaque-aov.py"],cwd=work,
                stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,env=env,
                timeout=timeout-(time.monotonic()-start),creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
            (ready/"channels.log").write_bytes(result.stdout)
            log = result.stdout.decode("utf8","replace").strip()
            # Scalar Mitsuba can report unavailable optional LLVM at import.
            if result.returncode or log not in ("","jitc_llvm_init(): LLVM API initialization failed .."):
                raise RuntimeError("Native diagnostic refused "+log[-1000:])
            channel_info = json.loads((work/"channels.json").read_bytes())
            if channel_info["size"]!=[height,width,11] or not all(
                    channel_info["shapeTable"].count("foundry_node_"+str(i))==1 for i in indices):
                raise ValueError("Lost native object identity")
            channel_info.update(xml=digest(work/"channels.xml"), index="shape.u32 is one-based into shapeTable, 0 misses. foundry_node_N indexes scene.nodes in the bound film",
                data="little-endian float32, scene linear RGB, world shading normal XYZ, diffuse albedo RGB, primary distance m. Opaque surfaces only")
        root.remove(root.find("integrator"))
        root.insert(0, ET.Element("integrator", type="depth"))
        tree.write(work/"depth.xml")
        elapsed = step([binary, "-m", "scalar_rgb", "-t", "4", "-o", "depth.pfm", "depth.xml"], "depth", True)
        raw = pixels(work/"depth.pfm", width, height)
        if not np.all(raw == raw[:,:,:1]):
            raise ValueError("Expected scalar depth")
        z = raw[:,:,0]
        hit = z > 0
        z.astype("<f4").tofile(ready/"depth.f32")
        hit.astype("u1").tofile(ready/"coverage.u8")
        shutil.copyfile(work/"depth.log", ready/"depth.log")
        if any(digest(p) != hashes[p.name] for p in modules):
            raise RuntimeError("Renderer changed during depth pass")
        write(ready/"receipt.json", dict(version=1, filmSha256=source, world=settings, frame=frame,
              revision=plan["revision"], width=width, height=height, samples=1, shutter="centre",
              variant="scalar_rgb", runtime=versions, engine=digest(binary), plugins=plugins, modules=hashes,
              camera=sample["camera"], optics=sample["optics"], elapsedTraceSeconds=elapsed,
              pose=digest(work/"frame.json"), trace=digest(work/"depth.xml"), raw=digest(work/"depth.pfm"),
              files={p.name:digest(p) for p in ready.iterdir()}, native=json.loads((work/"native.json").read_bytes()),
              rows="top to bottom", depth="little-endian float32 metres along ray from near clip, zero on miss",
              coverage="uint8 0 or 1, one stochastic primary ray, no multisample averaging",
              hits=int(hit.sum()), **({'channels':channel_info} if channels else {})))
        ready.rename(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("film", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--world", type=Path)
    parser.add_argument("--frame", type=int, default=0)
    parser.add_argument("--width", type=int, default=320)
    parser.add_argument("--timeout", type=int, default=60)
    parser.add_argument("--channels", action="store_true")
    measure(**vars(parser.parse_args()))
