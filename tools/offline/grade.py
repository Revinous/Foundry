"""Scene-linear finishing and replay. Inputs are camera-exposed linear RGB."""
import argparse
import json
from pathlib import Path
import sys
import tempfile
import time

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from render import digest, display, imaging, pixels


RANGES = dict(exposureEV=(-4, 4, 0), warmth=(-1, 1, 0), tint=(-1, 1, 0),
              contrast=(.5, 1.8, 1.08), saturation=(0, 2, 1), rolloff=(.15, .85, .4),
              black=(0, .05, .002), vignette=(0, .6, .1))
LUMA = np.array([.2126, .7152, .0722])


def controls(values):
    if not isinstance(values, dict) or set(values) - RANGES.keys():
        raise ValueError("Unknown grade control")
    settings = {}
    for name, (minimum, maximum, default) in RANGES.items():
        x = values.get(name, default)
        if type(x) not in (int, float) or not minimum <= x <= maximum:
            raise ValueError("Invalid grade " + name)
        settings[name] = x
    return settings


def finish(linear, values, bloom=0):
    """White balance in relative stops. Luminance shoulder with a continuous slope.

    Saturation is limited by the distance to both display gamut boundaries.
    This scales chroma jointly, preserving hue across bright edges. No frame
    statistics drive the transform, including for very dark or sparse shots.
    """
    cfg = controls(values)
    if not np.isfinite(linear).all() or linear.min() < 0 or not 0 <= bloom <= 1:
        raise ValueError("Invalid grade input")
    h, w, _ = linear.shape
    warm, tint = .42*cfg["warmth"], .34*cfg["tint"]
    gain = np.exp2([warm, -tint, -warm])
    rgb = linear * (gain * (2**cfg["exposureEV"] / (gain @ LUMA)))
    if bloom:
        rgb = imaging.bloom(rgb, bloom)
    if cfg["vignette"]:
        y, x = np.ogrid[:h, :w]
        r2 = ((2*x+1-w)**2 + (2*y+1-h)**2) / (w*w+h*h)
        rgb *= (1 - cfg["vignette"]*r2**2)[..., None]
    lum = rgb @ LUMA
    # Middle grey maps near the legacy neutral exposure. Gradually compress
    # above the knee instead of clipping individual channels to white.
    pivot = .18
    target = .218 * (lum/pivot)**cfg["contrast"]
    knee = cfg["rolloff"]
    excess = np.maximum(target-knee, 0.)
    tone = np.minimum(target, knee) + (1-knee)*excess/(1-knee+excess)
    chroma = rgb / np.maximum(lum, 1e-30)[..., None] - 1
    limit = np.minimum(tone*cfg["saturation"], tone/np.maximum(-chroma.min(axis=2), 1e-12))
    limit = np.minimum(limit, (1-tone)/np.maximum(chroma.max(axis=2), 1e-12))
    out = tone[..., None] + chroma * limit[..., None]
    out = cfg["black"] + (1-cfg["black"])*np.clip(out, 0, 1)
    srgb = np.where(out <= .0031308, 12.92*out, 1.055*out**(1/2.4) - .055)
    return Image.fromarray(np.rint(srgb*255).astype("uint8"))


def compare(linear, values, bloom):
    # The denoiser can promote to float64. Compare at the retained PFM
    # precision so even values on a quantization boundary replay exactly.
    linear = np.asarray(linear, dtype="<f4")
    start = time.monotonic()
    image = finish(linear, values, bloom)
    elapsed = time.monotonic()-start
    neutral = display(linear, 1)
    before, after = (np.asarray(i) for i in (neutral, image))
    y, x = (n//2 for n in linear.shape[:2])
    evidence = dict(settings=controls(values), bloom=bloom, milliseconds=round(elapsed*1000, 3),
                    display="sRGB", neutral="legacy ACES, no bloom", peak=float(linear.max()),
                    center=dict(linear=linear[y,x].tolist(), before=before[y,x].tolist(),
                                after=after[y,x].tolist()),
                    meanDifference=float(np.abs(after.astype("i2")-before).mean()),
                    clippedBefore=int((before==255).any(axis=2).sum()),
                    clippedAfter=int((after==255).any(axis=2).sum()))
    return image, neutral, evidence


def replay(folder, output, frame, overrides):
    """Create a comparison derivative, never a replacement trace receipt."""
    if output.exists() or output.is_symlink():
        raise FileExistsError("Choose a fresh comparison folder")
    receipt = folder/"receipt.json"
    original = digest(receipt)
    data = json.loads(receipt.read_bytes())
    if "grade" not in data["world"] or not data["start"] <= frame < data["stop"]:
        raise ValueError("Unknown graded frame")
    row = data["frames"][frame-data["start"]]
    source = folder/f"{frame:06}.linear.pfm"
    w, h = data["width"], data["height"]
    if (row["frame"] != frame or source.is_symlink() or not source.is_file()
            or not 0 < w <= 3840 or not 0 < h <= 2160 or source.stat().st_size > w*h*12+64
            or digest(source) != row["linear"]):
        raise ValueError("Stale linear source")
    for suffix, key in [(".png","png"), (".neutral.png","neutral"), (".raw.pfm","unfiltered")]:
        if key == "unfiltered" and not data["denoise"]:
            continue
        asset = folder/f"{frame:06}{suffix}"
        if asset.is_symlink() or not asset.is_file() or digest(asset) != row[key]:
            raise ValueError("Stale comparison input")
    bloom = sum(layer["look"]["bloom"] for layer in row["layers"])/len(row["layers"])
    settings = controls(data["world"]["grade"])
    if settings != row["grade"]["settings"] or bloom != row["grade"]["bloom"]:
        raise ValueError("Stale grade settings")
    linear = pixels(source,w,h)
    image, neutral, evidence = compare(linear, settings | overrides, bloom)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        dest = Path(temp)/"comparison"
        dest.mkdir()
        image.save(dest/"graded.png")
        neutral.save(dest/"neutral.png")
        if overrides:
            finish(linear, settings, bloom).save(dest/"original.png")
        if (digest(dest/"neutral.png") != row["neutral"]
                or digest(dest/("original.png" if overrides else "graded.png")) != row["png"]
                or digest(receipt) != original or digest(source) != row["linear"]):
            raise ValueError("Source or display changed")
        evidence.update(frame=frame, filmSha256=data["filmSha256"], inputReceipt=original,
                        originalPng=row["png"],
                        linear=row["linear"], neutralHash=row["neutral"], gradeModule=digest(Path(__file__)),
                        png=digest(dest/"graded.png"))
        (dest/"comparison.json").write_text(json.dumps(evidence, allow_nan=False), encoding="ascii")
        dest.rename(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Compare a saved frame with a revised grade")
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--frame", type=int, default=0)
    for name in RANGES:
        parser.add_argument("--"+name, type=float)
    args = parser.parse_args()
    replay(args.folder, args.output, args.frame, {k:v for k,v in vars(args).items() if k in RANGES and v is not None})
