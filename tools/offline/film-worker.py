"""One local, numeric pose. Isolation and resource deadline owned by film.py."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import stage
import bridge
import native

if __name__ == "__main__":
    info = json.loads(Path("frame.json").read_bytes())
    metrics = native.compile_pose(info)
    if len(sys.argv) > 2 and sys.argv[2] == "cuda_ad_rgb":
        native.bound_cuda(info, metrics)
    stage.write(info)
    info["count"] = len(info["parts"])
    bridge.translate(info, int(sys.argv[1]))
    metrics["plyBytes"] = sum(p.stat().st_size for p in Path().glob("part*.ply"))
    Path("native.json").write_text(json.dumps(metrics), encoding="ascii")
