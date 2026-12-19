"""Read the private frame stage back into a standalone scalar RGB job."""
import math
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np
from PIL import Image
from pxr import Usd, UsdGeom, UsdShade

add = ET.SubElement


def xyz(v):
    return ",".join(str(float(n)) for n in v)


def prop(parent, kind, name, value):
    add(parent, kind, name=name, value=xyz(value) if kind == "rgb" else str(value))


def ply(mesh, filename):
    arrays = [np.asarray(mesh.GetPointsAttr().Get())]
    fields = ["x", "y", "z"]
    normals = mesh.GetNormalsAttr().Get()
    if normals is not None:
        arrays.append(np.asarray(normals))
        fields += ["nx", "ny", "nz"]
    st = UsdGeom.PrimvarsAPI(mesh).GetPrimvar("st")
    if st:
        # USD st grows upward. Mitsuba's PLY loader consumes top-origin bitmap UVs.
        texcoords = np.array(st.Get())
        texcoords[:, 1] = 1 - texcoords[:, 1]
        arrays.append(texcoords)
        fields += ["u", "v"]
    vertices = np.hstack(arrays).astype("<f4")
    indices = np.asarray(mesh.GetFaceVertexIndicesAttr().Get()).reshape(-1, 3)
    faces = np.empty(len(indices), dtype=[("count", "u1"), ("indices", "<i4", 3)])
    faces["count"], faces["indices"] = 3, indices
    if not np.isfinite(vertices).all():
        raise ValueError("Invalid vertex")
    header = ["ply", "format binary_little_endian 1.0", f"element vertex {len(vertices)}"]
    header += ["property float " + key for key in fields]
    header += [f"element face {len(faces)}", "property list uchar int vertex_indices", "end_header"]
    with open(filename, "xb") as out:
        out.write(("\n".join(header) + "\n").encode("ascii"))
        vertices.tofile(out)
        faces.tofile(out)



def finish(shape, mesh, index):
    material, _ = UsdShade.MaterialBindingAPI(mesh).ComputeBoundMaterial()
    shader = material.ComputeSurfaceSource()[0]
    bsdf = add(shape, "bsdf", type="principled")
    for key in ("metallic", "roughness"):
        prop(bsdf, "float", key, shader.GetInput(key).Get())
    base = shader.GetInput("diffuseColor")
    if base.HasConnectedSource():
        tex = UsdShade.Shader(base.GetConnectedSource()[0].GetPrim())
        source = f"color{index}.png"
        if tex.GetInput("file").Get().path != source:
            raise ValueError("Unexpected texture source")
        # Fold the linear factor into a float texture. Foundry PNG has a top-left origin.
        rgb = np.array(Image.open(source), dtype=float) / 255
        rgb = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4)
        rgb *= np.array(tex.GetInput("scale").Get())[:3]
        name = f"color{index}.pfm"
        with open(name, "xb") as target:
            target.write(f"PF\n{rgb.shape[1]} {rgb.shape[0]}\n-1\n".encode("ascii"))
            rgb[::-1].astype("<f4").tofile(target)
        bitmap = add(bsdf, "texture", type="bitmap", name="base_color")
        prop(bitmap, "string", "filename", name)
        prop(bitmap, "string", "wrap_mode", "repeat")
    else:
        prop(bsdf, "rgb", "base_color", base.Get())
    emission = shader.GetInput("emissiveColor").Get()
    if any(emission):
        prop(add(shape, "emitter", type="area"), "rgb", "radiance", emission)


def studio(scene, camera, light):
    center = np.array(camera["center"])
    radius = camera["radius"]
    # Two broad softboxes, with the viewport's key and rim directions.
    for direction, size, radiance in [
        ([3 * math.sin(light), 4, 3 * math.cos(light)], (1.8, 1.25), (12, 10.8, 9.6)),
        ([2, 2, -3], (.85, 1.7), (7.2, 9, 12)),
    ]:
        shape = add(scene, "shape", type="rectangle")
        transform = add(shape, "transform", name="to_world")
        add(transform, "scale", x=str(size[0]*radius), y=str(size[1]*radius))
        add(transform, "lookat", origin=xyz(center + np.array(direction)*radius),
            target=xyz(center), up="0,1,0")
        prop(add(shape, "emitter", type="area"), "rgb", "radiance", radiance)
    prop(add(scene, "emitter", type="constant"), "rgb", "radiance", [.49, .54, .64])
    floor = add(scene, "shape", type="rectangle")
    transform = add(floor, "transform", name="to_world")
    add(transform, "scale", value=str(40*radius))
    add(transform, "rotate", x="1", angle="-90")
    add(transform, "translate", x=str(center[0]), y=str(camera["floor"]), z=str(center[2]))
    prop(add(floor, "bsdf", type="diffuse"), "rgb", "reflectance", [.060, .074, .098])


def translate(info, spp, mask=False):
    stage = Usd.Stage.Open("frame.usdc")
    if stage.GetDefaultPrim().GetCustomDataByKey("revision") != info["revision"]:
        raise ValueError("Stage revision mismatch")
    scene = ET.Element("scene", version="3.0.0")
    integrator = add(scene, "integrator", type="path")
    prop(integrator, "integer", "max_depth", 1 if mask else 6)
    sensor = add(scene, "sensor", type="orthographic")
    cam = UsdGeom.Camera.Get(stage, "/Frame/Camera").GetCamera(0)
    eye = np.array(cam.transform.ExtractTranslation())
    transform = add(sensor, "transform", name="to_world")
    half = str(cam.horizontalAperture / 20)
    add(transform, "scale", x=half, y=half)
    add(transform, "lookat", origin=xyz(eye), target=xyz(eye - np.array(cam.transform[2][:3])),
        up=xyz(cam.transform[1][:3]))
    prop(sensor, "float", "near_clip", cam.clippingRange.min)
    prop(sensor, "float", "far_clip", cam.clippingRange.max)
    prop(add(sensor, "sampler", type="independent"), "integer", "sample_count", spp)
    film = add(sensor, "film", type="hdrfilm")
    for dim in ("width", "height"):
        prop(film, "integer", dim, info["camera"][dim])
    prop(film, "string", "file_format", "pfm")
    prop(film, "string", "component_format", "float32")
    add(film, "rfilter", type="box")
    if not mask:
        studio(scene, info["camera"], info["light"])
    for i in range(info["count"]):
        mesh = UsdGeom.Mesh.Get(stage, f"/Frame/Part{i}")
        filename = f"part{i}.ply"
        shape = add(scene, "shape", type="ply")
        prop(shape, "string", "filename", filename)
        if not mask:
            ply(mesh, filename)
        if mesh.GetNormalsAttr().Get() is None:
            prop(shape, "boolean", "face_normals", "true")
        if mask:
            prop(add(shape, "emitter", type="area"), "rgb", "radiance", [1, 1, 1])
        else:
            finish(shape, mesh, i)
    ET.ElementTree(scene).write("mask.xml" if mask else "beauty.xml")
