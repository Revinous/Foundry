"""Exercise an off-camera light, visibility, CPU trace and evidence rejection."""
import importlib.util
from pathlib import Path
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent


def check(interpreter):
    spec = importlib.util.spec_from_file_location("delivery", HERE / "film-encode.py")
    delivery = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(delivery)
    with tempfile.TemporaryDirectory() as scratch:
        root = Path(scratch)
        film, trace = root/"mirror.film.json", root/"render"
        subprocess.run(["node", HERE/"check-film.mjs", film], check=True, timeout=30)
        cmd = [interpreter, "-I", "-B", HERE/"film.py", film, trace, "--width", "256", "--samples", "24"]
        subprocess.run(cmd, check=True, timeout=90)
        receipt, _ = delivery.verify(trace, film, None)
        assert receipt["variant"] == "scalar_rgb" and receipt["length"] == 2
        on, off = [np.asarray(Image.open(trace/f"{i:06}.png")) for i in range(2)]
        assert on[72,128,0] > 220 and off[72,128,0] < 25
        assert np.abs(on[0].astype(float)-off[0]).mean() < 3
        for target in (film, trace/"000000-0.log", trace/"000001.png"):
            saved = target.read_bytes()
            target.write_bytes(saved + b"x")
            try:
                delivery.verify(trace, film, None)
            except ValueError:
                pass
            else:
                raise AssertionError("Accepted stale " + target.name)
            target.write_bytes(saved)
        delivery.verify(trace, film, None)
        assert subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10).returncode
        delivery.verify(trace, film, None)
        print("Reflected emitter, off state, altered source, log, pixels and overwrite refusal passed")


if __name__ == "__main__":
    check(sys.argv[1])
