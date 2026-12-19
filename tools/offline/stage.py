"""Write a numeric, baked USD frame. Only open stages made in this job."""
import json
from pathlib import Path

import numpy as np
from pxr import Gf, Sdf, Usd, UsdGeom, UsdShade, Vt

T = Sdf.ValueTypeNames


def vectors(a):
    return Vt.Vec3fArray.FromNumpy(np.ascontiguousarray(a, dtype=np.float32))


def bind(stage, mesh, item, index, uv):
    path = f"/Frame/Finish{index}"
    material = UsdShade.Material.Define(stage, path)
    surface = UsdShade.Shader.Define(stage, path + "/Surface")
    surface.CreateIdAttr("UsdPreviewSurface")
    material.CreateSurfaceOutput().ConnectToSource(surface.CreateOutput("surface", T.Token))
    surface.CreateInput("metallic", T.Float).Set(item["metallic"])
    surface.CreateInput("roughness", T.Float).Set(item["roughness"])
    surface.CreateInput("emissiveColor", T.Color3f).Set(Gf.Vec3f(*item["emission"]))
    base = surface.CreateInput("diffuseColor", T.Color3f)
    base.Set(Gf.Vec3f(*item["baseColor"]))
    if "baseColorPng" in item:
        if uv is None:
            raise ValueError("Missing texture coordinates")
        filename = f"color{index}.png"
        Path(filename).write_bytes(bytes(item["baseColorPng"]))
        st = UsdShade.Shader.Define(stage, path + "/Coords")
        st.CreateIdAttr("UsdPrimvarReader_float2")
        st.CreateInput("varname", T.String).Set("st")
        tex = UsdShade.Shader.Define(stage, path + "/Texture")
        tex.CreateIdAttr("UsdUVTexture")
        tex.CreateInput("st", T.Float2).ConnectToSource(st.CreateOutput("result", T.Float2))
        tex.CreateInput("file", T.Asset).Set(Sdf.AssetPath(filename))
        tex.CreateInput("sourceColorSpace", T.Token).Set("sRGB")
        tex.CreateInput("scale", T.Float4).Set(Gf.Vec4f(*item["baseColor"], 1))
        for name in ("wrapS", "wrapT"):
            tex.CreateInput(name, T.Token).Set("repeat")
        base.ConnectToSource(tex.CreateOutput("rgb", T.Float3))
    UsdShade.MaterialBindingAPI.Apply(mesh.GetPrim()).Bind(material)


def write():
    data = json.loads(Path("frame.json").read_bytes())
    stage = Usd.Stage.CreateNew("frame.usdc")
    UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y)
    UsdGeom.SetStageMetersPerUnit(stage, 1)
    root = UsdGeom.Xform.Define(stage, "/Frame").GetPrim()
    stage.SetDefaultPrim(root)
    root.SetCustomDataByKey("revision", data["revision"])
    c = data["camera"]
    camera = UsdGeom.Camera.Define(stage, "/Frame/Camera")
    camera.CreateProjectionAttr("orthographic")
    camera.CreateHorizontalApertureAttr(20 * c["halfWidth"])
    camera.CreateVerticalApertureAttr(20 * c["halfWidth"] * c["height"] / c["width"])
    camera.CreateClippingRangeAttr(Gf.Vec2f(.01 * c["radius"], 16 * c["radius"]))
    view = Gf.Matrix4d().SetLookAt(Gf.Vec3d(*c["eye"]), Gf.Vec3d(*c["center"]), Gf.Vec3d(0, 1, 0))
    camera.AddTransformOp().Set(view.GetInverse())
    for i, item in enumerate(data["parts"]):
        mesh = UsdGeom.Mesh.Define(stage, f"/Frame/Part{i}")
        matrix = np.asarray(item["matrix"], dtype=float).reshape(4, 4).T
        basis = matrix[:3, :3]
        points = np.asarray(item["positions"]).reshape(-1, 3) @ basis.T + matrix[:3, 3]
        faces = np.asarray(item["indices"], dtype=np.int32).reshape(-1, 3)
        if np.linalg.det(basis) < 0:
            faces = faces[:, [0, 2, 1]]
        mesh.CreateSubdivisionSchemeAttr("none")
        mesh.CreatePointsAttr(vectors(points))
        mesh.CreateFaceVertexCountsAttr(Vt.IntArray(len(faces), 3))
        mesh.CreateFaceVertexIndicesAttr(Vt.IntArray.FromNumpy(faces.flatten()))
        if "normals" in item:
            normals = np.asarray(item["normals"]).reshape(-1, 3) @ np.linalg.inv(basis)
            normals /= np.linalg.norm(normals, axis=1, keepdims=True)
            mesh.CreateNormalsAttr(vectors(normals))
            mesh.SetNormalsInterpolation("vertex")
        uv = item.get("uv")
        if uv is not None:
            st = np.array(uv, dtype=np.float32).reshape(-1, 2)
            st[:, 1] = 1 - st[:, 1]
            UsdGeom.PrimvarsAPI(mesh).CreatePrimvar("st", T.TexCoord2fArray, "vertex").Set(
                Vt.Vec2fArray.FromNumpy(st))
        bind(stage, mesh, item, i, uv)
    stage.GetRootLayer().Save()
