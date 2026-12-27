"""Isolated conversion of a freshly generated Foundry snapshot only."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bridge import translate
from stage import write

write()
info = json.loads(Path("frame.json").read_bytes())
parts = info.pop("parts")
info["count"] = len(parts)
info["triangles"] = sum(len(p["indices"]) // 3 for p in parts)
translate(info, int(sys.argv[1]))
translate(info, 4, mask=True)
translate(info, 1, mask=True, ids=True)
Path("info.json").write_text(json.dumps(info), encoding="ascii")
