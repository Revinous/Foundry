"""Private six-frame Studio capture. Publish only after checking each final receipt."""
import json
import math
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Lock
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from render import CUDA, render, digest, probe_cuda

lock = Lock()


def capture(root, spec):
    start = time.monotonic()
    source = root / "input.glb"
    sha = digest(source)
    duration, side = spec["duration"], spec["size"]
    device = CUDA if "gpu" in spec else "scalar_rgb"
    poses = [(28, 18, 0), (-36, 29, 0), (150, 20, 0), (0, 7, 0)]
    poses.extend([(0, 7, .25), (0, 7, .75)] if duration else [(88, 9, 0), (-60, 58, 0)])
    sheet = Image.new("RGB", (1800, 1200))

    def take(i):
        yaw, pitch, fraction = poses[i]
        settings = dict(width=side, height=side, clipIndex=0 if duration else -1,
                        timeMs=duration*fraction, yaw=math.radians(yaw), pitch=math.radians(pitch),
                        light=spec["light"], exposure=spec["exposure"], zoom=spec["zoom"])

        def preview(samples, path):
            with lock:
                (root / f"preview{i}.png").write_bytes(path.read_bytes())
                print(json.dumps(dict(index=i, samples=samples)), flush=True)

        folder = root / str(i)
        r = render(source, folder, settings, spec["samples"], spec["timeout"], device,
                   profile=spec["profile"], hdr=root / "sky.pfm" if spec["hdr"] else None,
                   on_progress=preview)
        image = folder / "beauty.png"
        if (r["device"] != device or r.get("gpu") != spec.get("gpu")
                or r["sourceSha256"] != sha or r["hashes"]["beauty.png"] != digest(image)
                or r["batches"][-1]["total"] != spec["samples"]
                or abs(r["timeMs"] - settings["timeMs"]) > .001):
            raise ValueError("Stale or incomplete frame")
        return dict(index=i, image=digest(image), ids=digest(folder / "ids.png"), receipt=digest(folder / "receipt.json"),
                    timeMs=r["timeMs"], seconds=r["seconds"]["total"])

    with ThreadPoolExecutor(max_workers=1 if device == CUDA else 2) as pool:
        frames = list(pool.map(take, range(6)))
    for i in range(6):
        with Image.open(root / str(i) / "beauty.png") as img:
            sheet.paste(img.resize((600, 600), Image.Resampling.LANCZOS), (600*(i%3), 600*(i//3)))
    sheet.save(root / "sheet.png")
    receipt = dict(sha=digest(root / "sheet.png"), glb=sha, duration=duration, views=poses,
                   frames=frames, spec=spec, elapsed=round(time.monotonic()-start, 3))
    (root / "visual.json").write_text(json.dumps(receipt, indent=2), encoding="utf8")


if __name__ == "__main__":
    if sys.argv[1] == "--probe-cuda":
        print(json.dumps(probe_cuda(Path.cwd())))
    else:
        capture(Path.cwd(), json.loads(sys.argv[1]))
