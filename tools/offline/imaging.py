"""Bounded, linear-light image processing. No scene-selected paths or code."""
import math
from pathlib import Path
import numpy as np


def controls(options):
    defaults = dict(denoise=False, previewSamples=0, bloom=0., lens=0., aperture=0.,
                    focus=1., rotation=0., environmentPower=1., scatter={})
    if not isinstance(options, dict) or set(options) - defaults.keys():
        raise ValueError("Unknown render control")
    cfg = {**defaults, **options}
    if type(cfg["previewSamples"]) is not int or cfg["previewSamples"] < 0 or type(cfg["denoise"]) is not bool:
        raise ValueError("Invalid preview controls")
    for field, lo, hi in [("lens", 0, 300), ("aperture", 0, .2), ("focus", .1, 10),
                          ("bloom", 0, 1), ("rotation", -360, 360), ("environmentPower", 0, 100)]:
        x = cfg[field]
        if type(x) not in (int, float) or not lo <= x <= hi:
            raise ValueError("Invalid " + field)
    if not cfg["aperture"] and cfg["focus"] != 1 or not cfg["lens"] and cfg["aperture"] or 0 < cfg["lens"] < 8:
        raise ValueError("Use a perspective lens and a nonzero aperture for focus")
    if not isinstance(cfg["scatter"], dict):
        raise ValueError("Expected a scattering map")
    for key, mm in cfg["scatter"].items():
        if not isinstance(key, str) or type(mm) not in (float, int) or not .01 <= mm <= 1000:
            raise ValueError("Invalid mean free path")
    return cfg


def save_linear(path, image):
    h, w, channels = image.shape
    if channels != 3 or not np.isfinite(image).all() or image.min() < 0:
        raise ValueError("Invalid linear RGB")
    with Path(path).open("wb") as stream:
        stream.write(f"PF\n{w} {h}\n-1\n".encode("ascii"))
        image[::-1].astype("<f4", copy=False).tofile(stream)


def environment(source, dest):
    # Host-supplied lat-long 32-bit radiance. Re-encode before passing to the renderer.
    with Path(source).open("rb") as stream:
        if stream.readline(16).strip() != b"PF":
            raise ValueError("Expected a linear RGB PFM")
        w, h = map(int, stream.readline(48).split())
        if not (2 <= h <= 2048 and w == 2*h and stream.readline(16).strip() == b"-1"):
            raise ValueError("Expected 2:1 little-endian HDR")
        pixels = np.fromfile(stream, "<f4", count=h*w*3).reshape(h, w, 3)[::-1]
        if stream.read(1):
            raise ValueError("Trailing HDR data")
    save_linear(dest, pixels)


def accumulate(mean, batch, previous, count):
    if mean is None:
        return batch.copy()
    mean += (batch-mean) * (count / (previous+count))
    return mean


def denoise(image, samples):
    # Joint bilateral filter, two spatial scales. Keep the original log RGB guide
    # fixed so an early pass cannot wash a silhouette across later passes.
    guide = np.log1p(image)
    sigma = .055 + .35 / math.sqrt(samples)
    current = image
    for step in (1, 2):
        weighted = current.copy()
        weight = np.ones(image.shape[:2], dtype=np.float32)
        for y, x in ((0,1),(1,0),(1,1),(1,-1)):
            a = (slice(0, -step*y or None), slice(max(-x*step,0), min(-x*step,0) or None))
            b = (slice(y*step,None), slice(max(x*step,0), min(x*step,0) or None))
            d = guide[a]-guide[b]
            w = np.exp(-np.sum(d*d, axis=2)/(6*sigma*sigma)) * (.5 if x*y else .75)
            weighted[a] += current[b]*w[...,None]
            weighted[b] += current[a]*w[...,None]
            weight[a] += w
            weight[b] += w
        current = weighted/weight[...,None]
    return current


def bloom(image, strength):
    bright = np.maximum(image-1, 0)
    # Separable Gaussian blur at a field-relative radius, no wrap at frame edges.
    radius = max(2, round(min(image.shape[:2])*.03))
    kernel = np.exp(-.5*(np.arange(-radius, radius+1)/(radius/3))**2)
    kernel /= kernel.sum()
    for axis in (0, 1):
        src = np.moveaxis(bright, axis, 0)
        padded = np.pad(src, ((radius,radius),(0,0),(0,0)), mode="edge")
        dest = np.zeros_like(src)
        for k, w in enumerate(kernel):
            dest += padded[k:k+len(src)]*np.float32(w)
        bright = np.moveaxis(dest, 0, axis)
    return image + strength*bright
