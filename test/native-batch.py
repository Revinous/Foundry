"""Exercise CUDA submission without a GPU, renderer launch or device fallback."""
from copy import deepcopy
import json
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OFFLINE = ROOT / "tools" / "offline"
sys.path.insert(0, str(OFFLINE))
from film import convert, write
import native
from native import bound_cuda, compile_pose
from render import run


def hybrid_budget():
    # Use compact size descriptors, so this regression doesn't allocate a
    # whole forest. Ineligible curves have dibs on the shared dispatch limit.
    copies = [70, 24, 32, 12, 8]
    parts = [dict(positions=range(3*n), normals=range(3*n), uv=range(2*n), indices=range(3*n))
             for n in (18_000, 75_000, 90_000, 54_000)]
    parts.append(dict(curves=[[]]))
    frame = dict(parts=parts, placements=[range(n) for n in copies])
    metrics = dict(realizedTriangles=sum(n*len(p.get("indices", []))//3 for n,p in zip(copies, parts)),
                   nativeInstances=sum(copies), sharedGroups=5, submittedTriangles=237_000)
    bound_cuda(frame, metrics)
    assert frame["batchMeshes"] == [True,False,False,True,False]
    assert metrics["nativeInstances"] == 64 and metrics["batchedCopies"] == 82
    assert metrics["sharedGroups"] == 3 and metrics["batchedMeshes"] == 2
    assert metrics["submittedTriangles"] == 70*18_000+75_000+90_000+12*54_000
    assert metrics["submittedMeshBytes"] == metrics["submittedTriangles"]*45
    assert metrics["expandedMeshBytes"] == metrics["realizedTriangles"]*45


def check(work):
    node = shutil.which("node")
    run([node, ROOT/"test/native-fixture.mjs"], work, 15, "author")
    options = dict(width=128, height=72, start=0, count=1, steps=1)
    run([node, OFFLINE/"film-plan.mjs", json.dumps(options)], work, 15, "plan")
    plan = json.loads((work/"plan.json").read_bytes())
    pose = convert(plan, json.loads((work/"0.json").read_bytes())[0], {}, 0, 1)
    base = pose["parts"][0]
    proto = pose["prototypes"][0]
    proto["normals"] = [0,0,1]*4
    for i in range(100):
        part = dict(base, index=100+i, matrix=base["matrix"].copy())
        part["matrix"][12] = i*.5
        pose["parts"].append(part)
        for name in ("maps", "roles", "pathsMM"):
            pose[name].append(pose[name][0])
    control = deepcopy(pose)
    original = compile_pose(control)
    assert original["nativeInstances"] == 104 and original["submittedTriangles"] == 4
    with np.testing.assert_raises_regex(ValueError, "8 million"):
        bound_cuda(control, dict(original, realizedTriangles=8_000_001))
    write(work/"frame.json", pose)
    run([sys.executable, "-I", "-B", "-W", "error", OFFLINE/"film-worker.py",
         "1", "cuda_ad_rgb"], work, 15, "convert")
    receipt = json.loads((work/"native.json").read_bytes())
    assert receipt["nativeInstances"] == 0 and receipt["batchedCopies"] == 104
    assert receipt["prototypeTriangles"] == 4 and receipt["submittedTriangles"] == 210
    assert receipt["submittedMeshBytes"] == receipt["expandedMeshBytes"]
    xml = ET.parse(work/"beauty.xml")
    assert [x.get("type") for x in xml.findall("shape")] == ["ply", "ply"]
    _, data = (work/"part0.ply").read_bytes().split(b"end_header\n")
    vertices = np.frombuffer(data, dtype="<f4", count=104*4*8).reshape(-1, 4, 8)
    faces = np.frombuffer(data[vertices.nbytes:], dtype=[("count","u1"), ("indices","<i4",3)])
    assert np.all(faces["count"] == 3)
    indices = np.array(proto["indices"])
    for i, part in enumerate(p for p in pose["parts"] if "prototype" in p):
        matrix = np.array(part["matrix"]).reshape(4,4).T
        expected = np.array(proto["positions"]).reshape(4,3) @ matrix[:3,:3].T + matrix[:3,3]
        assert np.allclose(vertices[i,:,:3], expected)
        assert np.allclose(vertices[i,:,3:6], [0,0,1])
        assert np.allclose(vertices[i,:,6:].flatten(), proto["uv"])
        assert np.array_equal(faces["indices"][i*2:(i+1)*2].flatten(), indices + 4*i)
    print("CUDA conversion only. 104 placements streamed into one mesh plus independent override.")

    # Lower the soft target for a small, real USD-to-PLY conversion. Retain
    # independent transforms on a high-detail group and batch the tiny one.
    import os
    import bridge
    import stage
    high = {}
    for k in ("positions", "normals", "uv"):
        high[k] = proto[k]*1024
    high["indices"] = [4*i+j for i in range(1024) for j in proto["indices"]]
    pose["prototypes"].append(dict(proto, **high))
    for i in range(10):
        part = dict(base, index=200+i, prototype=1, matrix=base["matrix"].copy())
        part["matrix"][12] = i*.25
        pose["parts"].append(part)
        for name in ("maps", "roles", "pathsMM"):
            pose[name].append(pose[name][0])
    metrics = compile_pose(pose)
    limit = native.CUDA_BATCH_TARGET
    try:
        native.CUDA_BATCH_TARGET = 1024**2
        bound_cuda(pose, metrics)
    finally:
        native.CUDA_BATCH_TARGET = limit
    assert metrics["nativeInstances"] == 10 and metrics["batchedCopies"] == 104
    assert metrics["submittedTriangles"] == 210+2048
    assert metrics["realizedTriangles"] == 210+20480
    hybrid = work/"hybrid"
    hybrid.mkdir()
    prior = Path.cwd()
    try:
        os.chdir(hybrid)
        stage.write(pose)
        pose["count"] = len(pose.pop("parts"))
        bridge.translate(pose, 1)
    finally:
        os.chdir(prior)
    tree = ET.parse(hybrid/"beauty.xml")
    assert len(tree.findall('shape[@type="ply"]')) == 2
    assert len(tree.findall('shape[@type="shapegroup"]/shape[@type="ply"]')) == 1
    placements = tree.findall('shape[@type="instance"]')
    assert len(placements) == 10
    for i, element in enumerate(placements):
        transform = np.fromstring(element.find("transform/matrix").get("value"), sep=" ").reshape(4,4)
        assert transform[0,3] == i*.25
    payloads = [path.read_bytes().split(b"end_header\n")[1] for path in hybrid.glob("part*.ply")]
    assert sum(map(len,payloads)) == metrics["submittedMeshBytes"]
    print("Hybrid USD submission preserves 10 individual transforms and 104 streamed copies.")


if __name__ == "__main__":
    hybrid_budget()
    with TemporaryDirectory() as scratch:
        check(Path(scratch))
