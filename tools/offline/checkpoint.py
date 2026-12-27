"""Per-frame checkpoints held in a project-private, trusted working directory.
Only cache opt-in local traces. Never interpret cache entries as instructions.
"""
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import shutil


def identity(data):
    return sha256(json.dumps(data, allow_nan=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def files(n, row):
    names = {f"{n:06}.png": row["png"]}
    for i, layer in enumerate(row["layers"]):
        names[f"{n:06}-{i}.log"] = layer["log"]
    if "linear" in row or "neutral" in row:
        names[f"{n:06}.linear.pfm"] = row["linear"]
        names[f"{n:06}.neutral.png"] = row["neutral"]
    if "unfiltered" in row:
        names[f"{n:06}.raw.pfm"] = row["unfiltered"]
    return names


def sha(path):
    if not path.is_file() or path.is_symlink():
        raise ValueError("Invalid checkpoint file")
    return sha256(path.read_bytes()).hexdigest()


def checkpoint(root, key, folder, row):
    root.mkdir(parents=True, exist_ok=True)
    # New generation alongside previous evidence. Publish only complete commits.
    with TemporaryDirectory(dir=root) as tmp:
        out = Path(tmp) / "record"
        out.mkdir()
        for name in files(row["frame"], row):
            shutil.copyfile(folder/name, out/name)
        (out/"record.json").write_text(json.dumps({"key": key, "frame": row}), encoding="utf8")
        out.rename(root/(key+"-"+Path(tmp).name))


def recover(root, key, folder, n, samples, *, graded=False, denoise=False):
    if not root.exists():
        return None
    for sub in root.glob(key+"-*"):
        if not sub.is_dir() or sub.is_symlink():
            continue
        try:
            record = json.loads((sub/"record.json").read_bytes())
            row = record["frame"]
            if graded and not ("linear" in row and "neutral" in row):
                continue
            if graded and denoise and "unfiltered" not in row:
                continue
            if record["key"] != key or row["frame"] != n or row["shot"] != samples[0]["shot"]:
                continue
            layers = row["layers"]
            if len(layers) != len(samples):
                continue
            for i, (layer, sample) in enumerate(zip(layers, samples)):
                if layer["seed"] != i or any(layer[k] != sample[k] for k in
                        ("camera","local","look","optics","timeMs")):
                    raise ValueError("Checkpoint mismatch")
            names = files(n, row)
            if any(sha(sub/name) != value for name, value in names.items()):
                continue
            for name in names:
                shutil.copyfile(sub/name, folder/name)
            return row
        except (KeyError, ValueError, TypeError, OSError, IndexError):
            continue
    return None
