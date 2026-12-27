"""Numeric material maps and deformation frames for offline organic surfaces."""
import math
from xml.etree import ElementTree as ET
import numpy as np
from PIL import Image
from imaging import save_linear

add = ET.SubElement


def reframe(item, normals):
    """Rotate each corner normal with its face and weld only matching smooth seams."""
    rest = np.asarray(item["rest"], dtype=float).reshape(-1, 3)
    p = np.asarray(item["positions"], dtype=float).reshape(-1, 3)
    t = np.asarray(item["indices"]).reshape(-1, 3)

    def frame(points):
        a, b, c = points[t[:, 0]], points[t[:, 1]], points[t[:, 2]]
        u = b - a
        n = np.cross(u, c-a)
        weight = np.linalg.norm(n, axis=1)
        u /= np.maximum(np.linalg.norm(u, axis=1)[:, None], 1e-30)
        n /= np.maximum(weight[:, None], 1e-30)
        return np.stack([u, np.cross(n, u), n], axis=-1), weight
    old, w = frame(rest)
    new, area = frame(p)
    if np.any((w > 1e-16) & (area < w*1e-9)):
        raise ValueError("Collapsed surface during deformation")
    transformed = new @ old.transpose(0, 2, 1)
    out = np.zeros_like(normals, dtype=float)
    for j in range(3):
        ids = t[:, j]
        vec = np.einsum('ijk,ik->ij', transformed, normals[ids])
        np.add.at(out, ids, vec*area[:, None])
    keys = np.round(np.column_stack((rest, p, normals)), 9)
    _, weld = np.unique(keys, axis=0, return_inverse=True)
    merged = np.zeros_like(out)
    np.add.at(merged, weld, out)
    out = merged[weld]
    mag = np.linalg.norm(out, axis=1)
    use = mag > 1e-24
    out[~use] = normals[~use]
    out[use] /= mag[use, None]
    return out


def field(spec, size):
    """Periodic value noise. Independent of vertex order, camera, frame and sampling rate."""
    gen = np.random.default_rng(spec["seed"])
    tiles = spec["cycles"]
    acc = np.zeros((size, size))
    for i in range(4):
        lut = gen.standard_normal((tiles, tiles))
        u = (np.arange(size) + .5) * tiles / size
        a = u.astype(int)
        b = (a + 1) % tiles
        x = u - a
        x = x*x*(3-2*x)
        row = lut[:, a]*(1-x) + lut[:, b]*x
        acc += (row[a]*(1-x[:, None]) + row[b]*x[:, None]) * (.48**i)
        tiles *= 2
        if tiles > size//2:
            break
    return np.clip(acc*.52, -1, 1)


def texture(parent, name, data, filename, spec=None):
    if data.ndim == 2:
        data = np.repeat(data[:, :, None], 3, axis=2)
    save_linear(filename, data)
    tex = add(parent, "texture", type="bitmap", name=name)
    add(tex, "string", name="filename", value=filename)
    add(tex, "boolean", name="raw", value="true")
    add(tex, "string", name="wrap_mode", value="repeat")
    if spec and ("tiles" in spec or spec.get("angle")):
        u, v = spec.get("tiles", (1, 1))
        frame = add(tex, "transform", name="to_uv")
        if spec.get("angle"):
            add(frame, "rotate", z="1", angle=str(spec["angle"]))
        add(frame, "scale", x=str(u), y=str(v))


def boundary(shape, maps, index):
    coverage = maps.get("cutout")
    if coverage:
        pixels = np.asarray(coverage["values"], dtype="f").reshape(coverage["height"], coverage["width"])
        if not np.isfinite(pixels).all() or pixels.min()<0 or pixels.max()>1:
            raise ValueError("Expected linear coverage in [0,1]")
        shape = add(shape, "bsdf", type="mask")
        texture(shape, "opacity", pixels, f"coverage{index}.pfm")
    spec = maps.get("relief")
    if not spec:
        return shape
    layer = add(shape, "bsdf", type="bumpmap")
    if "response" in spec:
        chart = spec["response"]
        height = np.asarray(chart["values"], dtype=np.float32).reshape(chart["height"],chart["width"])/255
        if not np.isfinite(height).all() or height.min()<0 or height.max()>1:
            raise ValueError("Invalid UV height")
    else:
        height = .5 + .5*field(spec, 512)
    texture(layer, "texture", height, f"height{index}.pfm", spec)
    add(layer, "float", name="scale", value=str(spec["scale"]))
    return layer


def moisture(spec, h, w):
    """One UV field controls darkening and gloss without moving the colour atlas."""
    amount = spec["strength"]
    v = np.clip((pigment(spec, h, w) + 2*amount-1)*4+.5, 0, 1)
    return v*v*(3-2*v)


def roughness(surface, value, maps, index):
    spec = maps.get("roughnessMap")
    if "wetFilm" in maps:
        r = np.full((512,512), value)
        if spec:
            r *= 1 + pigment(spec,512,512)*spec["strength"]
        mask = moisture(maps["wetFilm"],512,512)
        texture(surface, "roughness", np.clip(r*(1-mask)+np.minimum(r,np.maximum(.10,.66*r))*mask,.01,1),
                f"rough{index}.pfm")
    elif spec:
        base = value
        size = 512
        if "response" in spec:
            # Linear UV atlas. A texel of 128 retains the material roughness.
            chart = spec["response"]
            pixels = np.asarray(chart["values"], dtype=np.float32).reshape(chart["height"],chart["width"])
            if not np.isfinite(pixels).all() or pixels.min() < 0 or pixels.max() > 255:
                raise ValueError("Invalid roughness response")
            size = max(size, *pixels.shape)
            if size > 1024:
                raise ValueError("Oversize roughness response")
            if pixels.shape != (size, size):
                pixels = np.asarray(Image.fromarray(pixels).resize((size,size), Image.Resampling.BILINEAR))
            base = value * pixels / 128
        r = np.clip(base * (1 + field(spec, size)*spec["strength"]), .01, 1)
        texture(surface, "roughness", r, f"rough{index}.pfm", spec)
    else:
        add(surface, "float", name="roughness", value=str(value))


def pigment(spec, h, w):
    """Map attached variation separately so an atlas never rotates or repeats."""
    size = min(1024, max(w,h))
    variation = field(spec, size)
    if spec.get("angle") or "tiles" in spec:
        u, v = spec.get("tiles", (1,1))
        a = math.radians(spec.get("angle",0))
        c, s = math.cos(a), math.sin(a)
        # Process in strips even on a large imported atlas.
        out = np.empty((h,w), dtype="f")
        x = (np.arange(w)+.5)/w
        for start in range(0,h,128):
            y = (np.arange(start,min(h,start+128))[:,None]+.5)/h
            px = (((c*x-s*y)*u)%1)*size-.5
            py = (((s*x+c*y)*v)%1)*size-.5
            i, j = np.floor(px).astype(int), np.floor(py).astype(int)
            fx, fy = px-i, py-j
            lower = variation[j,i]*(1-fx) + variation[j,(i+1)%size]*fx
            upper = variation[(j+1)%size,i]*(1-fx) + variation[(j+1)%size,(i+1)%size]*fx
            out[start:start+128] = lower*(1-fy)+upper*fy
        return out
    if (h,w) != variation.shape:
        variation = np.array(Image.fromarray(variation.astype("f")).resize((w,h),Image.Resampling.BILINEAR))
    return variation


def color(surface, base, maps, index):
    spec = maps.get("pigment")
    if base.HasConnectedSource():
        from pxr import UsdShade
        tex = UsdShade.Shader(base.GetConnectedSource()[0].GetPrim())
        source = f"color{index}.png"
        if tex.GetInput("file").Get().path != source:
            raise ValueError("Unexpected texture source")
        with Image.open(source) as bitmap:
            rgb = np.array(bitmap, dtype=float)/255
        rgb = np.where(rgb <= .04045, rgb / 12.92, ((rgb+.055)/1.055)**2.4)
        rgb *= np.array(tex.GetInput("scale").Get())[:3]
    elif spec or "wetFilm" in maps:
        rgb = np.broadcast_to(np.array(base.Get()), (512,512,3)).copy()
    else:
        value = np.array(base.Get())
        add(surface, "rgb", name="base_color", value=",".join(map(str, value)))
        return value
    if spec:
        h, w = rgb.shape[:2]
        variation = pigment(spec,h,w)
        rgb *= 1 + spec["strength"] * variation[..., None]
    if "wetFilm" in maps:
        rgb *= 1-.26*moisture(maps["wetFilm"],*rgb.shape[:2])[...,None]
    scalp = maps.get("skinOptics", {}).get("scalp")
    if scalp:
        coverage = np.asarray(scalp["values"], dtype=np.float32).reshape(scalp["height"], scalp["width"])
        h,w = rgb.shape[:2]
        mask = np.asarray(Image.fromarray(coverage).resize((w,h), Image.Resampling.BILINEAR))/255
        # Replace the captured hair contribution in linear reflectance, before
        # light transport. The new groom has its own geometry and material.
        rgb += mask[...,None] * (np.asarray(scalp["albedo"]) - rgb)
    rgb = np.clip(rgb, 0, 1)
    texture(surface, "base_color", rgb, f"color{index}.pfm")
    return rgb.mean(axis=(0,1))


def daylight_medium(scene, sensor, camera, density, tint=None):
    """Finite fog boundary shared by camera and secondary paths."""
    fog = add(scene, "medium", type="homogeneous", id="aerial")
    add(fog, "rgb", name="sigma_t", value="1, 1, 1")
    add(fog, "float", name="scale", value=str(density))
    add(fog, "rgb", name="albedo", value=",".join(map(str,tint or [.75,.82,.91])))
    phase = add(fog, "phase", type="hg")
    add(phase, "float", name="g", value="0.35")
    add(sensor, "ref", id="aerial", name="medium")
    shell = add(scene, "shape", type="sphere")
    add(shell, "point", name="center", **dict(zip("xyz",map(str,camera["eye"]))))
    add(shell, "float", name="radius", value=str(camera["radius"]*2.5+math.dist(camera["eye"],camera["center"])))
    add(shell, "bsdf", type="null")
    add(shell, "ref", id="aerial", name="interior")
