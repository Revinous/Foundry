"""Read the private frame stage back into a standalone scalar RGB job."""
import copy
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


def ply(mesh, filename, batch=None):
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
    count = len(batch) if batch else 1
    header = ["ply", "format binary_little_endian 1.0", f"element vertex {len(vertices)*count}"]
    header += ["property float " + key for key in fields]
    header += [f"element face {len(faces)*count}", "property list uchar int vertex_indices", "end_header"]
    with open(filename, "xb") as out:
        out.write(("\n".join(header) + "\n").encode("ascii"))
        if not batch:
            vertices.tofile(out)
            faces.tofile(out)
            return
        # PLY stores all vertices before all triangles. Reuse one placement's
        # scratch arrays for the entire group, including the UV seams.
        buffer = vertices.copy()
        for matrix in batch:
            basis = matrix[:3, :3]
            buffer[:, :3] = vertices[:, :3] @ basis.T + matrix[:3, 3]
            if normals is not None:
                n = vertices[:, 3:6] @ np.linalg.inv(basis)
                buffer[:, 3:6] = n / np.linalg.norm(n, axis=1, keepdims=True)
            if not np.isfinite(buffer).all():
                raise ValueError("Invalid batched placement")
            buffer.tofile(out)
        for i in range(count):
            faces["indices"] = indices + len(vertices)*i
            faces.tofile(out)



def skin_transport(path_mm, pigment, spec):
    """Mix absorption and reduced scattering per mm before deriving albedo."""
    measured = np.asarray(spec["coefficients"], dtype=float)
    w = spec["weight"]
    if (measured.shape != (6,) or not np.all(np.isfinite(measured)) or
            np.any(measured <= 0) or not 0 < w <= 1 or not .01 <= path_mm <= 100):
        raise ValueError("Invalid skin optical measurement")
    scatter = (1-w)*pigment/path_mm + w*measured[:3]
    absorb = (1-w)*(1-pigment)/path_mm + w*measured[3:]
    total = scatter + absorb
    return total/total.max(), float(1000*total.max()), scatter/total


def tissue_grid(bounds, sigma, scale, albedo, regions, resolution=96):
    """Local sample centers in mm, RGB extinction in inverse metres."""
    low, high = np.asarray(bounds, dtype=float)
    extent = high-low
    if not np.isfinite(extent).all() or extent.min() <= 0 or not 1 <= len(regions) <= 64:
        raise ValueError("Invalid tissue bounds")
    count = np.maximum(4, np.ceil((extent/extent.max())*resolution).astype(int))
    x, y, z = [(low[k]+(np.arange(n)+.5)*extent[k]/n)*1000 for k, n in enumerate(count)]
    total = np.zeros((len(z),len(y),len(x)), dtype=np.float32)
    change = np.zeros((*total.shape, 6), dtype=np.float32)
    for region in regions:
        c, r, s, a = np.array([region[k] for k in ("centerMm","radiiMm","scatter","absorb")], dtype=float)
        if (c.shape != (3,) or not np.isfinite([c,r,s,a]).all() or
                (r < 1).any() or (r > 1000).any() or (s < .1).any() or
                (s > 3).any() or (a < .1).any() or (a > 5).any()):
            raise ValueError("Invalid tissue field")
        dist = sum((((v-c[k])/r[k])**2).reshape(tuple(-1 if j==2-k else 1 for j in range(3)))
                   for k,v in enumerate((x,y,z)))
        weight = np.square(np.maximum(0,1-dist)).astype(np.float32)
        if not weight.any():
            raise ValueError("Unresolved tissue region")
        total += weight
        change += weight[...,None]*(np.r_[s,a]-1)
    gains = 1 + change/np.maximum(1,total[...,None])
    extinction = np.asarray(sigma)*scale
    scatter = gains[...,:3]*(extinction*albedo)
    absorb = gains[...,3:]*(extinction*(1-albedo))
    density = scatter+absorb
    return density, scatter/density


def regional_medium(medium, index, part, regions, sigma, scale, albedo):
    import struct
    if part.get("deformed"):
        raise ValueError("Deformed tissue field")
    local = np.asarray(part["positions"],dtype=float).reshape(-1,3)
    low, high = local.min(axis=0), local.max(axis=0)
    pose = np.asarray(part["matrix"],dtype=float).reshape(4,4).T
    placement = np.diag([*(high-low),1.])
    placement[:3,3] = low
    matrix = pose @ placement
    density, color = tissue_grid((low,high),sigma,scale,albedo,regions)
    majorant = float(density.max())
    medium.set("type","heterogeneous")
    prop(medium, "float", "scale", majorant)
    for name, data in (("sigma_t",density/majorant),("albedo",color)):
        filename = f"tissue{index}-{name}.vol"
        with open(filename,"xb") as f:
            f.write(struct.pack("<4s5i6f", b"VOL\x03",1,*data.shape[2::-1],3,0,0,0,1,1,1))
            np.asarray(data,dtype="<f4").tofile(f)
        volume = add(medium, "volume", type="gridvolume", name=name)
        prop(volume,"string","filename",filename)
        prop(volume,"boolean","raw","true")
        prop(volume,"string","wrap_mode","clamp")
        transform = add(volume,"transform",name="to_world")
        add(transform,"matrix",value=" ".join(map(str,matrix.ravel())))


def finish(shape, mesh, index, path_mm, role=None, maps=None, part=None):
    material, _ = UsdShade.MaterialBindingAPI(mesh).ComputeBoundMaterial()
    shader = material.ComputeSurfaceSource()[0]
    interface = shape
    if maps is not None:
        import surfaces
        interface = surfaces.boundary(shape, maps, index)
    if role in ("cornea", "aqueous"):
        # Outward normals. Each boundary handles both incident directions.
        # Schematic visible-light indices, without spectral dispersion.
        outer, inner = (1.000277, 1.376) if role == "cornea" else (1.376, 1.336)
        # Optional air/tear interface. Keep the same refraction indices and
        # internal boundary. Legacy films use the original smooth interface.
        alpha = (maps or {}).get("cornealFilm")
        if alpha is not None and (role != "cornea" or not .001 <= alpha <= .05):
            raise ValueError("Invalid corneal film")
        cover = add(interface, "bsdf", type="roughdielectric" if alpha is not None else "dielectric")
        if alpha is not None:
            prop(cover, "float", "alpha", alpha)
        prop(cover, "float", "ext_ior", outer)
        prop(cover, "float", "int_ior", inner)
        return
    if role == "thinOptics":
        # Two crossings of a thin closed cover. Use a lower effective contrast
        # per sheet and allow direct illumination through to the surface below.
        # This approximation preserves light-dependent Fresnel without lens power.
        cover = add(interface, "bsdf", type="thindielectric")
        prop(cover, "float", "int_ior", 1.17)
        return
    if role == "water":
        dielectric = add(interface, "bsdf", type="roughdielectric")
        prop(dielectric, "float", "int_ior", 1.333)
        prop(dielectric, "float", "alpha", max(.001, shader.GetInput("roughness").Get() ** 2))
        if "absorption" in maps:
            medium = add(shape, "medium", name="interior", type="homogeneous")
            prop(medium, "rgb", "sigma_t", maps["absorption"])
            prop(medium, "rgb", "albedo", [0,0,0])
        return
    if path_mm:
        color = np.clip(shader.GetInput("diffuseColor").Get(), 0, 1)
        if role == "skin":
            # Keep the outer pigmented layer and the subsurface lobe separate.
            # Only transmitted paths enter the scattering volume.
            interface = add(interface, "bsdf", type="blendbsdf")
            optics = (maps or {}).get("skinOptics")
            if optics and "entry" in optics:
                chart = optics["entry"]
                amount = np.asarray(chart["values"], dtype=np.float32).reshape(chart["height"], chart["width"])
                if not np.isfinite(amount).all() or amount.min() < 0 or amount.max() > 255:
                    raise ValueError("Invalid tissue entry fraction")
                surfaces.texture(interface, "weight", amount/255, f"entry{index}.pfm")
            else:
                prop(interface, "float", "weight", .17)
            outer = add(interface, "bsdf", type="principled")
            color = surfaces.color(outer, shader.GetInput("diffuseColor"), maps, index)
            surfaces.roughness(outer, shader.GetInput("roughness").Get(), maps, index)
            if optics and "reflection" in optics:
                # The principled shader accepts only scalar specular.
                # Blend identical textured lobes with different strengths.
                chart = optics["reflection"]
                samples = np.asarray(chart["values"], dtype=np.float32).reshape(chart["height"], chart["width"])
                if not np.isfinite(samples).all() or samples.min() < 0 or samples.max() > 255:
                    raise ValueError("Invalid skin reflection")
                interface.remove(outer)
                layer = add(interface, "bsdf", type="blendbsdf")
                surfaces.texture(layer, "weight", samples / 255, f"reflection{index}.pfm")
                strong = copy.deepcopy(outer)
                prop(outer, "float", "specular", .01)
                prop(strong, "float", "specular", 1.)
                layer.extend([outer, strong])
            else:
                prop(outer, "float", "specular", .28)
        boundary = add(interface, "bsdf", type="roughdielectric")
        prop(boundary, "float", "alpha", max(.01, shader.GetInput("roughness").Get() ** 2))
        medium = add(shape, "medium", name="interior", type="homogeneous")
        # The spectrum is a unit coefficient. Scale it in inverse metres.
        sigma, scale = [1, 1, 1], 1000 / path_mm
        if role == "skin":
            # Approximate inversion of diffuse reflectance into single-scattering
            # albedo. Keep the dielectric highlight independent of pigmentation.
            color = np.minimum(.999, 4 * color / (1 + color) ** 2)
            if optics:
                sigma, scale, color = skin_transport(path_mm, color, optics)
            prop(boundary, "float", "int_ior", 1.4 - (.1*optics["weight"] if optics else 0))
        if role == "skin" and optics and optics.get("regions"):
            regional_medium(medium,index,part,optics["regions"],sigma,scale,color)
            return
        prop(medium, "rgb", "sigma_t", sigma)
        prop(medium, "float", "scale", scale)
        prop(medium, "rgb", "albedo", color)
        return
    bsdf = add(interface, "bsdf", type="principledthin" if role == "leaf" else "principled")
    if role == "innerOptics":
        # The corneal interface already reflects the room. A second
        # glossy surface on the pupil washes out iris/pupil contrast.
        prop(bsdf, "float", "specular", .25)
    if role == "leaf":
        prop(bsdf, "float", "diff_trans", maps["leaf"])
    else:
        prop(bsdf, "float", "metallic", shader.GetInput("metallic").Get())
    if maps is not None:
        surfaces.roughness(bsdf, shader.GetInput("roughness").Get(), maps, index)
    else:
        prop(bsdf, "float", "roughness", shader.GetInput("roughness").Get())
    if shader.GetInput("clearcoat").Get():
        prop(bsdf, "float", "clearcoat", shader.GetInput("clearcoat").Get())
        prop(bsdf, "float", "clearcoat_gloss", 1 - shader.GetInput("clearcoatRoughness").Get())
    anisotropy = shader.GetInput("anisotropy").Get()
    if role in ("hair", "fabric"):
        prop(bsdf, "float", "sheen", .32 if role == "hair" else .65)
        prop(bsdf, "float", "sheen_tint", .65)
        if role == "hair" and not anisotropy:
            anisotropy = .7
    if anisotropy:
        prop(bsdf, "float", "anisotropic", anisotropy)
    if shader.GetInput("transmission").Get():
        prop(bsdf, "float", "spec_trans", shader.GetInput("transmission").Get())
    base = shader.GetInput("diffuseColor")
    if maps is not None:
        surfaces.color(bsdf, base, maps, index)
    elif base.HasConnectedSource():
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


def studio(scene, camera, light, optics, hdr):
    center = np.array(camera["center"])
    radius = camera["radius"]
    # Keep the whole area emitter outside the sphere containing the orthographic
    # sensor. Move its plane and scale its rectangle together so its angular size
    # at the subject stays fixed. Moving the near clip instead cuts off the floor.
    half = camera["halfWidth"]
    diagonal = math.hypot(half, half * camera["height"] / camera["width"])
    sensor = math.hypot(np.linalg.norm(np.asarray(camera["eye"]) - center), diagonal)
    for direction, size, radiance in [
        ([3 * math.sin(light), 4, 3 * math.cos(light)], (1.8, 1.25), (12, 10.8, 9.6)),
        ([2, 2, -3], (.85, 1.7), (7.2, 9, 12)),
    ]:
        extent = max(radius, (sensor + .1 * radius) / np.linalg.norm(direction))
        shape = add(scene, "shape", type="rectangle")
        transform = add(shape, "transform", name="to_world")
        add(transform, "scale", x=str(size[0]*extent), y=str(size[1]*extent))
        add(transform, "lookat", origin=xyz(center + np.array(direction)*extent),
            target=xyz(center), up="0,1,0")
        prop(add(shape, "emitter", type="area"), "rgb", "radiance", radiance)
    power = optics.get("environmentPower", 1)
    if hdr:
        env = add(scene, "emitter", type="envmap")
        prop(env, "string", "filename", "radiance.pfm")
        prop(env, "float", "scale", power)
        add(add(env, "transform", name="to_world"), "rotate", y="1", angle=str(optics["rotation"]))
    else:
        prop(add(scene, "emitter", type="constant"), "rgb", "radiance", np.array([.49, .54, .64])*power)
    floor = add(scene, "shape", type="rectangle")
    transform = add(floor, "transform", name="to_world")
    add(transform, "scale", value=str(40*radius))
    add(transform, "rotate", x="1", angle="-90")
    add(transform, "translate", x=str(center[0]), y=str(camera["floor"]), z=str(center[2]))
    prop(add(floor, "bsdf", type="diffuse"), "rgb", "reflectance", [.060, .074, .098])


def translate(info, spp, mask=False, ids=False):
    stage = Usd.Stage.Open("frame.usdc")
    if stage.GetDefaultPrim().GetCustomDataByKey("revision") != info["revision"]:
        raise ValueError("Stage revision mismatch")
    scene = ET.Element("scene", version="3.0.0")
    optics = info.get("optics", {})
    paths = info.get("pathsMM", [0]*info["count"])
    atmosphere = info.get("world", {}).get("airVolume", False) and not mask
    volume = (any(paths) or atmosphere or any("absorption" in m for m in info.get("maps", []))) and not mask
    integrator = add(scene, "integrator", type="volpath" if volume else "path")
    film_job = "world" in info
    prop(integrator, "integer", "max_depth", 1 if mask else info.get("bounces", 32 if volume else 6))
    lens = optics.get("lens")
    sensor = add(scene, "sensor", type=("thinlens" if optics.get("aperture") else "perspective")
                 if lens else "orthographic")
    cam = UsdGeom.Camera.Get(stage, "/Frame/Camera").GetCamera(0)
    eye = np.array(cam.transform.ExtractTranslation())
    transform = add(sensor, "transform", name="to_world")
    half = str(cam.horizontalAperture / 20)
    if lens:
        if film_job:
            prop(sensor, "float", "fov", math.degrees(2 * math.atan(12 / lens)))
            prop(sensor, "string", "fov_axis", "y")
        else:
            prop(sensor, "string", "focal_length", f"{lens}mm")
        if optics["aperture"]:
            prop(sensor, "float", "aperture_radius", optics["aperture"]*info["camera"]["radius"])
            prop(sensor, "float", "focus_distance",
                 optics["focus"]*np.linalg.norm(eye-np.asarray(info["camera"]["center"])))
    else:
        add(transform, "scale", x=half, y=half)
    add(transform, "lookat", origin=xyz(eye), target=xyz(eye - np.array(cam.transform[2][:3])),
        up=xyz(cam.transform[1][:3]))
    prop(sensor, "float", "near_clip", .001 * info["camera"]["radius"] if film_job else cam.clippingRange.min)
    prop(sensor, "float", "far_clip", info["camera"].get("far", cam.clippingRange.max))
    sampler = add(sensor, "sampler", type="independent")
    prop(sampler, "integer", "sample_count", spp)
    if film_job:
        prop(sampler, "integer", "seed", info["seed"])
    film = add(sensor, "film", type="hdrfilm")
    for dim in ("width", "height"):
        prop(film, "integer", dim, info["camera"][dim])
    prop(film, "string", "file_format", "pfm")
    prop(film, "string", "component_format", "float32")
    add(film, "rfilter", type="box")
    if not mask:
        if film_job:
            from daylight import light_scene
            light_scene(scene, info)
            if atmosphere:
                from surfaces import daylight_medium
                tint = info["world"].get("airTint")
                daylight_medium(scene, sensor, info["camera"], info["world"]["haze"],
                                **({"tint": tint} if tint is not None else {}))
        else:
            studio(scene, info["camera"], info["light"], optics, info.get("environmentHash"))
    for i in range(info["count"]):
        copies = info["placements"][i] if "placements" in info else []
        batch = [] if "batchMeshes" in info and info["batchMeshes"][i] else None
        parent = scene
        path = f"/Frame/Part{i}"
        if copies:
            if mask:
                raise ValueError("An emitter mask cannot represent instance identities")
            name = f"group{i}"
            if batch is None:
                parent = add(scene, "shape", type="shapegroup", id=name)
            for copy in copies:
                instance = f"/Frame/Instance{copy['node']}"
                xform = UsdGeom.Xform.Get(stage, instance)
                if not xform.GetPrim().IsInstance():
                    raise ValueError("Lost stage instance")
                matrix = np.asarray(xform.GetLocalTransformation()).T
                path = instance + "/Mesh"
                if batch is not None:
                    batch.append(matrix)
                    continue
                shape = add(scene, "shape", type="instance", id=f"node{copy['node']}")
                add(shape, "ref", id=name)
                transform = add(shape, "transform", name="to_world")
                add(transform, "matrix", value=" ".join(map(str, matrix.flat)))
        mesh = UsdGeom.BasisCurves.Get(stage, path)
        if mesh:
            filename = f"part{i}.curves"
            points = np.asarray(mesh.GetPointsAttr().Get())
            radii = np.asarray(mesh.GetWidthsAttr().Get()) * .5
            counts = np.asarray(mesh.GetCurveVertexCountsAttr().Get())
            if not np.isfinite(points).all() or np.any(radii<=0):
                raise ValueError("Invalid native curve")
            with open(filename, "x", encoding="ascii") as handle:
                for strand in np.split(np.column_stack((points,radii)), np.cumsum(counts)[:-1]):
                    np.savetxt(handle, strand, fmt="%.9g")
                    handle.write("\n")
            shape = add(parent, "shape", type="bsplinecurve")
        else:
            mesh = UsdGeom.Mesh.Get(stage, path)
            filename = f"part{i}.ply"
            shape = add(parent, "shape", type="ply")
            if not mask:
                ply(mesh, filename, batch)
            if mesh.GetNormalsAttr().Get() is None:
                prop(shape, "boolean", "face_normals", "true")
        prop(shape, "string", "filename", filename)
        if mask:
            prop(add(shape, "emitter", type="area"), "rgb", "radiance", [i + 1 if ids else 1] * 3)
        else:
            if atmosphere:
                add(shape, "ref", id="aerial", name="exterior")
            finish(shape, mesh, i, paths[i], info["roles"][i] if film_job else None,
                   info["maps"][i] if film_job else None, info["parts"][i] if film_job else None)
    ET.ElementTree(scene).write("ids.xml" if ids else "mask.xml" if mask else "beauty.xml")
