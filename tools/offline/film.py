"""Path-trace an editable Foundry film. Run via the pinned offline interpreter."""
import argparse
import json
from pathlib import Path
import shutil
import sys
import tempfile
import time

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from render import CUDA, digest, display, imaging, pixels, probe_cuda, run, runtime
import film_tiles
import checkpoint
import grade
from native import plugin_identity


def write(path, obj):
    path.write_text(json.dumps(obj, allow_nan=False, separators=(",", ":")), encoding="ascii")


def air(data, z, lens, haze, sky, tint=None):
    # Optical depth is along a ray, not along camera Z. Preserve empty sky.
    h, w = z.shape
    y, x = np.ogrid[:h, :w]
    distance = z * np.sqrt(1 + ((24 / (h * lens)) ** 2) *
                          ((x + .5 - w / 2) ** 2 + (y + .5 - h / 2) ** 2))
    transmittance = np.exp(-haze * np.where(np.isfinite(distance) & (distance>0), distance, 0))[..., None]
    return (data * transmittance + sky * (1 - transmittance) * (tint or [.34, .46, .63])).astype("f")


def filter_frame(raw, samples, transmission=None, concentrated=False, chromatic=False):
    # Reject isolated bright Monte Carlo paths while retaining connected specular
    # lines. Mix the bilateral estimate back into the center for fine textures.
    peak = raw.max(axis=2)
    padded = np.pad(peak, 1, mode="edge")
    neighbors = np.stack([padded[y:y+len(peak), x:x+peak.shape[1]]
                          for y in range(3) for x in range(3) if (x, y) != (1, 1)])
    neighbors.sort(axis=0)
    median = .5*(neighbors[3]+neighbors[4])
    # Use chromaticity from adjacent samples for a rejected impulse. Merely
    # limiting radiance leaves vividly coloured single-channel path noise.
    spike = peak > np.maximum(1.55*neighbors[6]+.006, median+2.5*(neighbors[5]-neighbors[2]))
    if concentrated:
        # A small emitter can land on just one sample of a rough surface.
        # Require isolation from *all* neighbours and compare with the
        # spread of the local linear signal. Preserve connected reflections.
        spread = neighbors[6]-neighbors[1]
        spike |= (peak > neighbors[7]+.008) & (peak > median+np.maximum(.027+median*.09,2.1*spread))
    if chromatic:
        # Rare paths through coloured media can spike only one channel.
        # Compare each channel to its own neighborhood on flat patches.
        # Keep coherent edges, two-pixel highlights and high-contrast detail.
        for channel in np.moveaxis(raw, 2, 0):
            border = np.pad(channel, 1, mode="edge")
            nearby = np.stack([border[y:y+len(peak), x:x+peak.shape[1]]
                               for y in range(3) for x in range(3) if (x, y) != (1, 1)])
            nearby.sort(axis=0)
            center = .5*(nearby[3]+nearby[4])
            gap = nearby[6]-nearby[1]
            spike |= ((gap < .055+.11*center) &
                      (channel > nearby[7]+.011+.026*center) &
                      (channel > center+np.maximum(.022+.106*center, 1.95*gap)))
    clean = raw.copy()
    if spike.any():
        y, x = np.where(spike)
        border = np.pad(raw, ((1,1),(1,1),(0,0)), mode="edge")
        clean[y,x] = np.median(np.stack([border[y+j,x+i] for j in range(3)
                                        for i in range(3) if (j,i)!=(1,1)]), axis=0)
    estimate = imaging.denoise(clean, samples)
    # Protect supported boundaries rather than preserving all large residuals.
    contrast = (neighbors[6]-neighbors[1])/(.14+median)
    blend = np.clip(1.06-1.22*contrast, .1, .96)
    # Separate highly variable paths through water from surface detail on
    # opaque objects using the primary ray pass, independent of scene colours.
    solid = blend * np.clip(4.5 / np.sqrt(samples), .2, .9)
    blend = solid if transmission is None else np.where(transmission, blend, solid)
    return clean + (estimate - clean) * blend[..., None]


def convert(plan, sample, world, seed, bounces):
    parts, roles, mm, maps = [], [], [], []
    for part, instance in zip(plan["parts"], sample["geometry"], strict=True):
        if instance is None:
            continue
        attrs = {**part, **instance}
        if "positions" in instance and "normals" in part:
            attrs["deformed"] = True
            attrs["rest"] = part["positions"]
        maps.append(attrs.pop("maps", None))
        roles.append(attrs.pop("role", None))
        mm.append(attrs.pop("mm"))
        parts.append(attrs)
    return dict(camera=sample["camera"], revision=plan["revision"], world=world,
                prototypes=plan.get("prototypes", []), roles=roles, pathsMM=mm,
                parts=parts, maps=maps, look=sample["look"], seed=seed,
                bounces=bounces, optics=sample["optics"])


def optical_region(data, spp):
    """Project this shutter sample's clear shells. Use only small on-screen regions."""
    if not data["world"].get("opticalSampling") or spp < 32:
        return None
    cam = data["camera"]
    w, h = cam["width"], cam["height"]
    eye = np.asarray(cam["eye"], dtype=float)
    front = np.asarray(cam["center"]) - eye
    focal_depth = np.linalg.norm(front)*data["optics"]["focus"]
    front /= np.linalg.norm(front)
    right = np.cross(front, [0., 1., 0.])
    if np.linalg.norm(right) < 1e-6:
        return None
    right /= np.linalg.norm(right)
    plane = np.stack([right, np.cross(front, right), front], axis=1)
    focal = h*data["optics"]["lens"]/24
    lo, hi = np.array([w,h]), np.array([0,0])
    footprints = []
    for role, part in zip(data["roles"], data["parts"], strict=True):
        if role not in ("thinOptics", "cornea"):
            continue
        source = data["prototypes"][part["prototype"]] if "prototype" in part else part
        xyz = np.asarray(part.get("positions", source.get("positions")), dtype=float).reshape(-1, 3)
        mat = np.asarray(part["matrix"]).reshape(4,4)
        p = (xyz @ mat[:3,:3]+mat[3,:3]-eye) @ plane
        z = p[:,2:]
        if z.min() <= 0:
            return None
        projected = p[:,:2]*(focal/z)+[w/2,h/2]
        blur = focal*cam["radius"]*data["optics"]["aperture"]*np.abs(1/z-1/focal_depth)
        a, b = (projected-blur).min(axis=0), (projected+blur).max(axis=0)
        if np.any(b < 0) or np.any(a >= [w,h]):
            continue
        footprints.append([*((a+b)/2).tolist(), *np.maximum(1,(b-a)/2).tolist()])
        lo = np.minimum(lo, np.floor(a)-5)
        hi = np.maximum(hi, np.ceil(b)+5)
    x, y = np.maximum(lo, 0).astype(int).tolist()
    x1, y1 = np.minimum(hi, [w,h]).astype(int).tolist()
    area = (x1-x)*(y1-y)
    if x1 <= x or y1 <= y:
        return None
    # Spend at most a third as many additional primary rays as the base pass.
    extra = min(spp*15, spp*w*h//(3*area), 2048)
    if extra < spp:
        return None
    return dict(x=x, y=y, width=x1-x, height=y1-y, footprints=footprints, samples=extra, seed=data["seed"]+104729)


def optical_pass(work, region, raw, spp, step, binary, variant):
    # Reuse the same stage, camera, lights and shutter time. Blend in
    # linear space according to each projected shell, independent of colour.
    from xml.etree import ElementTree as ET
    job = ET.parse(work/"beauty.xml")
    sensor = job.find("sensor")
    for field, value in [("sample_count",region["samples"]),("seed",region["seed"])]:
        sensor.find(f"sampler/integer[@name='{field}']").set("value",str(value))
    for field, key in [("offset_x","x"),("offset_y","y"),("width","width"),("height","height")]:
        ET.SubElement(sensor.find("film"),"integer",name="crop_"+field,value=str(region[key]))
    job.write(work/"optical.xml", encoding="utf-8")
    x, y, w, h = [region[k] for k in ("x","y","width","height")]
    if variant == CUDA:
        extra, region["gpuTiles"] = film_tiles.trace(work,"optical",(w,h),region["samples"],step,
            binary,variant,pixels,imaging.save_linear,region["seed"],(x,y))
    else:
        step([binary, "-m", variant, "-t", "4", "-o", "optical.pfm", "optical.xml"], work, "optical", True)
        extra = pixels(work/"optical.pfm", w, h)
    patch = raw[y:y+h, x:x+w]
    # Feather the padding to avoid a visible change in noise at the crop edge.
    yy, xx = np.ogrid[:h,:w]
    fade = np.zeros((h, w))
    for cx, cy, rx, ry in region["footprints"]:
        radius = np.hypot((xx+x+.5-cx)/(rx+5), (yy+y+.5-cy)/(ry+5))
        edge = np.clip((1-radius)*2.45,0,1)
        fade = np.maximum(fade, edge*edge*(3-2*edge))
    patch += (extra-patch)*(fade*region["samples"]/(spp+region["samples"]))[...,None]
    with (work/"beauty.log").open("ab") as out:
        out.write(b"\n"+(work/"optical.log").read_bytes())
    return dict(**region,trace=digest(work/"optical.xml"),raw=digest(work/"optical.pfm"))


def trace(args):
    start = time.monotonic()
    variant = CUDA if args.cuda else "scalar_rgb"
    binary, packages = runtime(variant)
    plugins = plugin_identity(binary)
    output = args.output.resolve()
    width, height = args.width, args.width * 9 // 16
    if output.exists() or args.output.is_symlink():
        raise FileExistsError("Use a fresh destination")
    if min(args.samples, args.steps, args.timeout) <= 0 or not 1 <= args.bounces <= 64:
        raise ValueError("Expected positive budgets and 1–64 bounces")
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node required")
    with tempfile.TemporaryDirectory(dir=output.parent) as path:
        tmp = Path(path)
        ready = tmp / "completed"
        ready.mkdir()
        shutil.copyfile(args.film, tmp / "film.json")
        source = digest(tmp / "film.json")
        binding = json.loads(args.world.read_bytes()) if args.world else dict(filmSha256=source, world={})
        if set(binding) != {"filmSha256", "world"} or binding["filmSha256"] != source:
            raise ValueError("Wrong film for this world")
        world = binding["world"]
        write(tmp / "world.json", binding)
        def step(cmd, folder, name, native=False):
            remaining = args.timeout - (time.monotonic() - start)
            if remaining <= 0:
                raise TimeoutError("Trace deadline")
            run(cmd, folder, remaining, name, native)
        options = dict(width=width, height=height, start=args.start, count=args.count, steps=args.steps)
        step([node, HERE / "film-plan.mjs", json.dumps(options)], tmp, "plan")
        plan = json.loads((tmp / "plan.json").read_bytes())
        gpu = probe_cuda(tmp) if args.cuda else None
        modules = [HERE / x for x in ("film-plan.mjs","film-worker.py","daylight.py","film.py",
                                      "render.py","bridge.py","stage.py","imaging.py","surfaces.py","checkpoint.py",
                                      "grade.py","native.py","film_tiles.py")]
        if world.get("skinOptics"):
            modules.append(HERE.parent.parent / "modeling" / "character" / "measurements.mjs")
        if world.get("groomDynamics"):
            modules.append(HERE.parent.parent / "modeling" / "character" / "dynamics.mjs")
        signature = dict(version=1, filmSha256=source, world=world,
              revision=plan["revision"], runtime=packages, engine=digest(binary), plugins=plugins, variant=variant, gpu=gpu,
              modules={p.name:digest(p) for p in modules}, fps=plan["fps"], length=plan["frames"],
              width=width, height=height, samples=args.samples, steps=args.steps, bounces=args.bounces,
              denoise=args.denoise)
        common = checkpoint.identity([signature, plan["parts"], plan.get("prototypes",[])]) if args.checkpoints else None
        graded = "grade" in world
        receipts = []
        print("Rendering", variant, plan["stop"]-plan["start"], "frames", flush=True)
        for n in range(plan["start"], plan["stop"]):
            samples = json.loads((tmp / f"{n}.json").read_bytes())
            if args.checkpoints:
                key = checkpoint.identity([common, n, samples,
                      *[digest(p) if p.exists() else None for p in (tmp/f"{n}.water", tmp/f"{n}.depth")]])
                saved = checkpoint.recover(args.checkpoints, key, ready, n, samples,
                                           graded=graded, denoise=args.denoise)
                if saved is not None:
                    print("Verified checkpoint", n, flush=True)
                    receipts.append(saved)
                    continue
            z = np.fromfile(tmp / f"{n}.depth", "<f4").reshape(height, width) if world.get("haze") and not world.get("airVolume") else None
            layers = []
            total = None
            for i, sample in enumerate(samples):
                with tempfile.TemporaryDirectory(dir=tmp) as folder:
                    work = Path(folder)
                    # Common random numbers reduce flicker across neighboring frames.
                    data = convert(plan, sample, world, i, args.bounces)
                    write(work / "frame.json", data)
                    step([sys.executable, "-I", "-B", "-W", "error", HERE / "film-worker.py",
                          str(args.samples), variant], work, "convert")
                    tiled = {}
                    if variant == CUDA:
                        raw, tiled["gpuTiles"] = film_tiles.trace(work, "beauty", (width,height), args.samples,
                            step,binary,variant,pixels,imaging.save_linear,i)
                    else:
                        step([binary, "-m", variant, "-t", "4", "-o", "beauty.pfm", "beauty.xml"],
                             work, "beauty", True)
                        raw = pixels(work / "beauty.pfm", width, height)
                    crop = optical_region(data, args.samples)
                    if crop:
                        crop = optical_pass(work, crop, raw, args.samples, step, binary, variant)
                    if z is not None:
                        raw = air(raw, z, sample["optics"]["lens"], world["haze"], world["sky"],
                                  world.get("airTint"))
                    raw *= sample["look"]["exposure"]
                    total = raw if total is None else total + raw
                    log = f"{n:06}-{i}.log"
                    shutil.copyfile(work / "beauty.log", ready / log)
                    layers.append(dict(**tiled, **({"optical": crop} if crop else {}), seed=i, local=sample["local"], camera=sample["camera"],
                                       look=sample["look"], optics=sample["optics"], timeMs=sample["timeMs"],
                                       pose=digest(work/"frame.json"), raw=digest(work/"beauty.pfm"),
                                       trace=digest(work/"beauty.xml"), log=digest(ready/log),
                                       native=json.loads((work/"native.json").read_bytes())))
            total /= len(samples)
            spp = args.samples * len(samples)
            evidence = {}
            if args.denoise:
                if graded:
                    original = ready / f"{n:06}.raw.pfm"
                    imaging.save_linear(original, total)
                    evidence["unfiltered"] = digest(original)
                mask = tmp / f"{n}.water"
                water = np.fromfile(mask, "u1").reshape(height, width) if mask.exists() else None
                total = filter_frame(total, spp, water, world.get("windowFocus",0)>0, bool(world.get("skinOptics")))
            bloom = sum(s["look"]["bloom"] for s in samples) / len(samples)
            if graded:
                linear = ready / f"{n:06}.linear.pfm"
                neutral = ready / f"{n:06}.neutral.png"
                imaging.save_linear(linear, total)
                image, before, stats = grade.compare(total, world["grade"], bloom)
                before.save(neutral)
                evidence.update(linear=digest(linear), neutral=digest(neutral), grade=stats)
            else:
                image = display(imaging.bloom(total, bloom) if bloom else total, 1)
            filename = ready / f"{n:06}.png"
            image.save(filename)
            receipts.append(dict(frame=n, shot=samples[0]["shot"], layers=layers, png=digest(filename), **evidence))
            if args.checkpoints:
                checkpoint.checkpoint(args.checkpoints, key, ready, receipts[-1])
            print("Frame", n, "spp", spp, "elapsed", round(time.monotonic()-start, 2), flush=True)
        if any(digest(p)!=signature["modules"][p.name] for p in modules):
            raise RuntimeError("Renderer changed during trace")
        write(ready / "receipt.json", dict(**signature, start=plan["start"], stop=plan["stop"], frames=receipts))
        ready.rename(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("film", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--world", type=Path)
    parser.add_argument("--checkpoints", type=Path, help="Private local project directory for resumable frames")
    for name, default in [("width",640),("start",0),("count",0),("samples",16),("steps",4),
                          ("bounces",8),("timeout",1800)]:
        parser.add_argument("--"+name, type=int, default=default)
    parser.add_argument("--cuda", action="store_true")
    parser.add_argument("--denoise", action="store_true")
    trace(parser.parse_args())
