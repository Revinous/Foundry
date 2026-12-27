"""Compile one private film pose into local mesh groups and explicit exceptions."""
from collections import Counter, defaultdict
from hashlib import sha256
import json
import numpy as np


# Mitsuba 3.9.1 win_amd64, checked against the wheel's 100 plugin RECORD
# entries. Discovery does not imply that a plugin has run on either backend.
PLUGIN_SET = "b2de3d2e83c77b4cdf498bd225f40f732005678a1f37b18092c5adce28ee7a55"


def plugin_identity(binary):
    folder = binary.parent / "plugins"
    plugins = {}
    for path in folder.glob("*.dll"):
        if path.is_symlink() or not path.is_file():
            raise ValueError("Invalid renderer plugin")
        plugins[path.stem] = sha256(path.read_bytes()).hexdigest()
    data = json.dumps(plugins, sort_keys=True, separators=(",", ":")).encode()
    if sha256(data).hexdigest() != PLUGIN_SET:
        raise ValueError("Missing or unqualified renderer plugin")
    return plugins


def compile_pose(frame):
    """Resolve only compiler-issued prototype indices. Never reuse world-space vertices."""
    groups = defaultdict(list)
    expanded = Counter()
    parts = frame["parts"]
    sources = frame.get("prototypes", [])
    roles, maps, mm = frame["roles"], frame["maps"], frame["pathsMM"]
    for i, part in enumerate(parts):
        if "prototype" not in part:
            expanded["unique"] += 1
            continue
        key = part["prototype"]
        if type(key) is not int or not 0 <= key < len(sources):
            raise ValueError("Missing local prototype")
        if set(part) - {"prototype", "index", "matrix", "positions"}:
            raise ValueError("Unexpected prototype override")
        source = sources[key]
        maps[i] = source["maps"]
        parts[i] = {**source, **part}
        basis = np.asarray(part["matrix"], dtype=float).reshape(4, 4).T[:3, :3]
        det = np.linalg.det(basis)
        if not np.isfinite(det) or det == 0:
            raise ValueError("Invalid placement")
        if "positions" in part:
            if "normals" in source:
                parts[i].update(rest=source["positions"], deformed=True)
            expanded["deformed"] += 1
        elif det < 0:
            expanded["mirrored"] += 1
        elif any(source["emission"]):
            expanded["emitter"] += 1
        elif mm[i] or roles[i] == "water" or frame["world"].get("airVolume"):
            # An instance has no shape-specific medium boundary in this backend.
            expanded["medium"] += 1
        else:
            groups[key, roles[i]].append(i)

    keep = [True] * len(parts)
    placements = {}
    for indices in groups.values():
        if len(indices) < 2:
            expanded["singleton"] += 1
            continue
        first = indices[0]
        placements[first] = [dict(node=parts[i]["index"], matrix=parts[i]["matrix"]) for i in indices]
        parts[first] = dict(parts[first], matrix=np.eye(4).flatten().tolist())
        for i in indices[1:]:
            keep[i] = False

    selected = [i for i, ok in enumerate(keep) if ok]
    for key in ("parts", "roles", "maps", "pathsMM"):
        frame[key] = [frame[key][i] for i in selected]
    frame["placements"] = [placements.get(i, []) for i in selected]
    frame.pop("prototypes", None)
    return dict(visibleCopies=len(parts), submittedMeshes=sum("indices" in p for p in frame["parts"]),
                sharedGroups=len(placements),
                nativeInstances=sum(map(len, placements.values())), expanded=dict(expanded),
                realizedTriangles=sum(len(p.get("indices", []))//3 for p in parts),
                submittedTriangles=sum(len(p.get("indices", []))//3 for p in frame["parts"]),
                realizedCurves=sum(len(p.get("curves", [])) for p in parts),
                submittedCurves=sum(len(p.get("curves", [])) for p in frame["parts"]),
                submittedCurveSegments=sum(len(s)-1 for p in frame["parts"] for s in p.get("curves", [])))


CUDA_INSTANCE_LIMIT = 64
# Soft target for the binary input buffers, excluding file headers. Leave
# room for parser copies, merged meshes, OptiX and the frame under the 2 GiB
# worker cap. The measured payload is not an estimate of peak RAM or VRAM.
CUDA_BATCH_TARGET = 128 * 1024**2


def mesh_bytes(part):
    return (sum(len(part.get(k, ())) for k in ("positions", "normals", "uv")) * 4
            + len(part.get("indices", ()))//3 * 13)


def bound_cuda(frame, metrics):
    """Bound OptiX instance dispatch without changing the scalar submission.

    Keep the USD prototypes. Batch small placements in a streamed PLY, but
    reserve dispatch slots for geometry that would be expensive to duplicate.
    """
    if metrics["nativeInstances"] <= CUDA_INSTANCE_LIMIT:
        return
    batches = [bool(copies and "indices" in p)
               for p, copies in zip(frame["parts"], frame["placements"], strict=True)]
    copies = sum(len(c) for batch, c in zip(batches, frame["placements"]) if batch)
    vertices = sum(len(p.get("positions", []))//3 * (len(c) if batch else 1)
                   for batch, p, c in zip(batches, frame["parts"], frame["placements"]))
    slots = CUDA_INSTANCE_LIMIT - (metrics["nativeInstances"] - copies)
    if slots < 0:
        raise ValueError("Too many CUDA spline instances")
    if max(vertices, metrics["realizedTriangles"]) > 8_000_000:
        raise ValueError("CUDA mesh batching exceeds 8 million vertices or triangles")
    # Rank whole groups by bytes saved per instance, reserving spline slots
    # first. Never bake an already transformed mesh back into a prototype.
    sizes = [mesh_bytes(p) for p in frame["parts"]]
    counts = [len(c) for c in frame["placements"]]
    expanded = sum(size * max(1, n) for size, n in zip(sizes, counts))
    saved = 0
    triangles = metrics["realizedTriangles"]
    if expanded > CUDA_BATCH_TARGET:
        order = sorted((i for i, batch in enumerate(batches) if batch),
                       key=lambda i: sizes[i]*(counts[i]-1)/counts[i], reverse=True)
        for i in order:
            n = counts[i]
            benefit = sizes[i]*(n-1)
            if n > slots or benefit < 1024**2:
                continue
            batches[i] = False
            copies -= n
            slots -= n
            saved += benefit
            triangles -= len(frame["parts"][i]["indices"])//3 * (n-1)
    frame["batchMeshes"] = batches
    metrics.update(batchedCopies=copies, batchedMeshes=sum(batches),
                   sharedGroups=metrics["sharedGroups"]-sum(batches),
                   nativeInstances=metrics["nativeInstances"]-copies,
                   prototypeTriangles=metrics["submittedTriangles"],
                   submittedTriangles=triangles, expandedMeshBytes=expanded, submittedMeshBytes=expanded-saved)
