"""Explicit local qualification command. Never imported by the production adapter."""
import argparse
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import time
from importlib.metadata import distribution
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import imaging
from xml.etree import ElementTree as ET

ENGINE = "900c66650202f3eb5224789da5359bacb0c172c557aed5c63890918fa96d542e"
CUDA = "cuda_ad_rgb"


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def runtime(device):
    if device not in ("scalar_rgb", CUDA):
        raise ValueError("Unavailable device")
    versions = {}
    for line in (HERE / "requirements-win.txt").read_text().splitlines():
        if not line or line.startswith("#"):
            continue
        package, version = line.split()[0].split("==")
        versions[package] = distribution(package).version
        if versions[package] != version:
            raise RuntimeError("Unexpected local dependency version for " + package)
    binary = Path(distribution("mitsuba").locate_file("mitsuba/mitsuba.exe")).resolve()
    if digest(binary) != ENGINE:
        raise RuntimeError("Unqualified local renderer")
    if device == CUDA:
        for path, expected in (
            (binary.parent / "mitsuba.dll", "5e56ca8efba74fb4251d3db6b4dd0f891fec2391d2b57d08ed3ae9959bcbe773"),
            (binary.parent.parent / "drjit" / "drjit-core.dll", "97df7d02ae78c17217c2fdab297fde90576fe2b40d8094edd47a98b1a2cb220b"),
            (binary.parent.parent / "drjit" / "drjit-extra.dll", "642d372cd4d7fea170c73ce5c311cf552fb191891016d839e5a7130f7af8723d"),
        ):
            if digest(path) != expected:
                raise RuntimeError("Unqualified CUDA library " + path.name)
    return binary, versions


def cuda_identity():
    # Mitsuba selects its own CUDA device. Only attribute a frame when unambiguous.
    import ctypes as c
    driver = c.WinDLL("nvcuda.dll", winmode=0x800)  # LOAD_LIBRARY_SEARCH_SYSTEM32

    def check(code):
        if code:
            raise RuntimeError(f"CUDA driver failed ({code})")

    count, device, version = c.c_int(), c.c_int(), c.c_int()
    name = c.create_string_buffer(256)
    check(driver.cuInit(0))
    check(driver.cuDeviceGetCount(c.byref(count)))
    if count.value != 1:
        raise RuntimeError("CUDA requires one visible device")
    check(driver.cuDeviceGet(c.byref(device), 0))
    check(driver.cuDeviceGetName(name, len(name), device))
    check(driver.cuDriverGetVersion(c.byref(version)))
    return dict(variant=CUDA, model=name.value.decode("utf8"), driver=version.value, engine=ENGINE)


def run(cmd, work, timeout, name, native=False):
    # Direct child, never a shell or a scene-selected executable.
    env = {k: os.environ[k] for k in ("SystemRoot", "TEMP", "TMP", "WINDIR") if k in os.environ}
    env["PATH"] = os.path.join(env.get("SystemRoot", ""), "System32")
    if native:
        base = cmd[0].parent
        env["PATH"] = os.pathsep.join(map(str, [base, base.parent / "drjit"]))
    start = time.perf_counter()
    result = subprocess.run(cmd, cwd=work, env=env, stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            timeout=timeout, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    log = result.stdout.decode("utf-8", "replace")
    (work / (name + ".log")).write_text(log, encoding="utf8")
    if result.returncode or any(word in log.lower() for word in ("warn", "error", "failed")):
        raise RuntimeError(f"{name} refused ({result.returncode}): {log[-1600:]}")
    if native:
        variant = cmd[2]
        required = ["Mitsuba version 3.9.1", f'Rendering using the "{variant}" variant.',
                    f'Loading XML file "{name}.xml"', "Rendering finished.", f'Developing "{name}.pfm"']
        if variant == CUDA:
            required.append("OptiX ready.")
        if not all(token in log for token in required):
            raise RuntimeError(f"Renderer did not confirm {variant} execution for {name}")
    return round(time.perf_counter() - start, 4)


def pixels(path, width, height):
    with path.open("rb") as f:
        if [f.readline().strip() for _ in range(3)] != [b"PF", f"{width} {height}".encode(), b"-1"]:
            raise ValueError("Invalid frame header")
        data = np.fromfile(f, "<f4").reshape(height, width, 3)[::-1]
    if not np.isfinite(data).all() or data.min() < 0:
        raise ValueError("Non-finite or negative radiance")
    return data


def probe_cuda(work):
    # Test the same isolated binary, integrator and film as the real passes.
    engine, _ = runtime(CUDA)
    identity = cuda_identity()
    (work / "probe.xml").write_text("""<scene version="3.0.0">
      <integrator type="path"><integer name="max_depth" value="1"/></integrator>
      <sensor type="orthographic">
        <sampler type="independent"><integer name="sample_count" value="2"/></sampler>
        <film type="hdrfilm">
          <integer name="width" value="8"/><integer name="height" value="8"/>
          <string name="file_format" value="pfm"/><string name="component_format" value="float32"/>
          <rfilter type="box"/>
        </film>
      </sensor>
      <shape type="sphere"><point name="center" x="0" y="0" z="2"/>
        <float name="radius" value="0.5"/><emitter type="area"/>
      </shape>
    </scene>""", encoding="ascii")
    run([engine, "-m", CUDA, "-t", "4", "-o", "probe.pfm", "probe.xml"], work, 30, "probe", True)
    frame = pixels(work / "probe.pfm", 8, 8)
    if not (np.allclose(frame[3:5, 3:5], 1) and np.allclose(frame[0], 0)):
        raise RuntimeError("CUDA probe pixels failed")
    return identity


def display(data, exposure):
    # Three.js r187 ACES filmic fit (adapted for CPU arrays, see THREE-LICENSE.txt and LTC-LICENSE.txt).
    x = (data * (exposure / .6)) @ np.array([
        [.59719, .07600, .02840], [.35458, .90834, .13383], [.04823, .01566, .83777]])
    x = (x*(x + .0245786) - .000090537) / (x*(.983729*x + .432951) + .238081)
    x = np.clip(x @ np.array([
        [1.60475, -.10208, -.00327], [-.53108, 1.10813, -.07276], [-.07367, -.00605, 1.07602]]), 0, 1)
    x = np.where(x <= .0031308, 12.92*x, 1.055 * x**(1/2.4) - .055)
    return Image.fromarray(np.rint(x * 255).astype("uint8"))


def render(source, output, settings, samples, timeout, device, *, profile=None, hdr=None, on_progress=None):
    cfg = imaging.controls({} if profile is None else profile)
    if cfg["rotation"] and not hdr:
        raise ValueError("Rotation requires an HDR map")
    preview = cfg["previewSamples"]
    if type(samples) is not int or preview >= samples:
        raise ValueError("Expected a final sample budget larger than the preview")
    start = time.perf_counter()
    if output.exists() or output.is_symlink():
        raise FileExistsError("Choose a new output directory")
    if not math.isfinite(timeout) or timeout <= 0 or samples < 1:
        raise ValueError("Expected a positive deadline and sample count")
    engine, versions = runtime(device)
    gpu = cuda_identity() if device == CUDA else None
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node required")
    seconds = {}
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        work = Path(tmp)

        def step(name, cmd, native=False):
            remaining = timeout - (time.perf_counter() - start)
            if remaining <= 0:
                raise TimeoutError(name)
            seconds[name] = run(cmd, work, remaining, name, native)

        # Freeze the input once. Generated job files contain no paths into the source project.
        frozen = work / "input.glb"
        shutil.copyfile(source, frozen)
        source_hash = digest(frozen)
        (work / "scatter.json").write_bytes(json.dumps(cfg["scatter"]).encode("ascii"))
        step("prepare", [node, HERE / "prepare.mjs", frozen, json.dumps(settings)])
        (work / "scatter.json").unlink()
        frozen.unlink()
        if profile is not None or hdr:
            frame = work / "frame.json"
            meta = json.loads(frame.read_bytes())
            meta["optics"] = {k: v for k, v in cfg.items() if k != "scatter"}
            if hdr:
                imaging.environment(hdr, work / "radiance.pfm")
                meta["environmentHash"] = digest(work / "radiance.pfm")
            frame.write_bytes(json.dumps(meta).encode("ascii"))
        step("convert", [sys.executable, "-I", "-B", "-W", "error", HERE / "worker.py", str(samples)])
        info = json.loads((work / "info.json").read_bytes())
        width, height = info["camera"]["width"], info["camera"]["height"]
        batches = []
        if preview:
            raw = None
            total = 0
            for seed, count in enumerate((preview, samples - preview)):
                doc = ET.parse(work / "beauty.xml")
                sampler = doc.find(".//sampler")
                sampler.find("integer[@name='sample_count']").set("value", str(count))
                ET.SubElement(sampler, "integer", name="seed", value=str(seed))
                name = f"pass{seed}"
                doc.write(work / (name + ".xml"))
                step(name, [engine, "-m", device, "-t", "4", "-o", name + ".pfm", name + ".xml"], True)
                batch = pixels(work / (name + ".pfm"), width, height)
                raw = imaging.accumulate(raw, batch, total, count)
                total += count
                batches.append(dict(seed=seed, samples=count, total=total))
                if total < samples:
                    display(raw, info["exposure"]).save(work / "preview.png")
                    if on_progress:
                        on_progress(total, work / "preview.png")
            imaging.save_linear(work / "beauty.pfm", raw)
        else:
            step("beauty", [engine, "-m", device, "-t", "4", "-o", "beauty.pfm", "beauty.xml"], True)
            batches.append(dict(seed=0, samples=samples, total=samples))
        for name in ("beauty", "mask"):
            if name == "mask":
                step(name, [engine, "-m", device, "-t", "4", "-o", name + ".pfm", name + ".xml"], True)
            data = pixels(work / (name + ".pfm"), width, height)
            if name == "mask":
                image = Image.fromarray((data[:, :, 0] >= .5).astype("uint8") * 255)
                if image.getbbox() is None:
                    raise ValueError("No visible geometry")
            else:
                if cfg["denoise"] or cfg["bloom"]:
                    display(data, info["exposure"]).save(work / "raw.png")
                if cfg["denoise"]:
                    data = imaging.denoise(data, samples)
                if cfg["bloom"]:
                    data = imaging.bloom(data, cfg["bloom"])
                image = display(data, info["exposure"])
            image.save(work / (name + ".png"))
        # A single box-filtered primary sample cannot blend two different indices.
        step("ids", [engine, "-m", device, "-t", "4", "-o", "ids.pfm", "ids.xml"], True)
        raw = pixels(work / "ids.pfm", width, height)
        ids = np.rint(raw[:, :, 0])
        if ids.max() > min(info["count"], 65535) or np.max(abs(raw - ids[:, :, None])) > .005:
            raise ValueError("Invalid primary surface index")
        Image.fromarray(ids.astype("uint16")).save(work / "ids.png")
        hashes = {p.name: digest(p) for p in work.iterdir() if p.is_file()}
        adapter = {p.name: digest(p) for p in HERE.iterdir() if p.suffix in (".mjs", ".py", ".txt")}
        info.update(sourceSha256=source_hash, versions=versions, rendererSha256=ENGINE,
                    runtime="Mitsuba 3.9.1 Windows x64, scalar RGB, OpenUSD 26.11",
                    librarySha256={p.name: digest(p) for p in (HERE.parents[1] / "dist").glob("*.js")},
                    adapterSha256=adapter, device=device, environment="studio-v2+hdr" if hdr else "studio-v2",
                    samples=samples, maskSamples=4, threads=4, batches=batches, denoiser="bilateral-v1" if cfg["denoise"] else None,
                    color="linear RGB / Three r187 ACES fit / sRGB", hashes=hashes, seconds=seconds)
        if gpu:
            info.update(runtime="Mitsuba 3.9.1 Windows x64, CUDA AD RGB, OpenUSD 26.11", gpu=gpu)
        seconds["total"] = round(time.perf_counter() - start, 4)
        (work / "receipt.json").write_text(json.dumps(info, indent=2), encoding="utf8")
        if time.perf_counter() - start >= timeout:
            raise TimeoutError("Publishing deadline exceeded")
        work.rename(output)
    return info


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--diagnostic", action="store_true", required=True)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--device", default="scalar_rgb")
    parser.add_argument("--timeout", type=float, default=120)
    parser.add_argument("--samples", type=int, default=64)
    parser.add_argument("--width", type=int, default=640)
    parser.add_argument("--height", type=int, default=480)
    parser.add_argument("--clip-index", type=int, default=-1)
    parser.add_argument("--revision")
    parser.add_argument("--emitter", nargs=4, action="append", default=[], metavar=("NODE", "R", "G", "B"))
    parser.add_argument("--ms", type=float, default=0)
    parser.add_argument("--yaw", type=float, default=.42)
    parser.add_argument("--pitch", type=float, default=.27)
    parser.add_argument("--zoom", type=float, default=1)
    parser.add_argument("--light", type=float, default=-.75)
    parser.add_argument("--exposure", type=float, default=1)
    args = parser.parse_args()
    settings = {k: getattr(args, k) for k in ("width", "height", "yaw", "pitch", "zoom", "light", "exposure")}
    settings.update(clipIndex=args.clip_index, timeMs=args.ms)
    if args.revision:
        settings["expectedRevision"] = args.revision
    settings["emission"] = [dict(nodeId=node, rgb=list(map(float, rgb))) for node, *rgb in args.emitter]
    receipt = render(args.source, args.output, settings, args.samples, args.timeout, args.device)
    print(receipt["revision"], receipt["seconds"])
