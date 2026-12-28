"""Enroll authorized camera pairs in a trusted local Capture-v1 installation."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import tempfile


def digest(path):
    if not path.is_file() or path.resolve() != path:
        raise ValueError("Expected an ordinary local capture file")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def enroll(root, folder, grant, reserve, scan=None):
    images = sorted(folder.glob("*.jpg"))
    if not 4 <= len(images) <= 65 or reserve not in {p.stem for p in images}:
        raise ValueError("Supply 4–65 views and a held-out camera from this capture")
    if not reserve.replace("-", "").replace("_", "").isalnum():
        raise ValueError("Invalid camera")
    files = sorted(images + [p.with_suffix(".xmp") for p in images])
    inputs = {p.name: digest(p) for p in files}
    grant_hash = digest(grant)
    policy = json.loads(grant.read_bytes())
    if not str(policy.get("credit") or "").strip():
        raise ValueError("Missing provenance")
    if (policy["master"] != digest(root / "master.json")
            or policy["probe"] != digest(root / "studio.rgbe")
            or policy.get("scan") != (digest(scan) if scan else None)):
        raise ValueError("Unapproved capture dependencies")
    data = json.dumps(dict(scan=bool(scan), reserve=reserve, files=inputs, grant=grant_hash)).encode()
    key = hashlib.sha256(data).hexdigest()
    parent = root / "captures"
    parent.mkdir(exist_ok=True)
    target = parent / key
    if parent.resolve() != parent or target.exists():
        raise ValueError("Invalid or existing capture destination")
    with tempfile.TemporaryDirectory(dir=parent) as staging:
        job = Path(staging) / "job"
        (job / "images").mkdir(parents=True)
        copies = [(p, job / "images" / p.name, inputs[p.name]) for p in files]
        copies.append((grant, job / "grant.json", grant_hash))
        if scan:
            copies.append((scan, job / "scan.npz", policy["scan"]))
        for source, dest, expected in copies:
            shutil.copyfile(source, dest)
            if digest(dest) != expected:
                raise ValueError("Input changed during enrollment")
        (job / "capture.json").write_bytes(data)
        job.rename(target)
    return key


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("root", "folder", "grant", "ticket"):
        parser.add_argument(name, type=lambda p: Path(p).absolute())
    parser.add_argument("--reserve", required=True)
    parser.add_argument("--scan", type=lambda p: Path(p).absolute())
    args = parser.parse_args()
    if args.ticket.exists():
        parser.error("Choose a new ticket path")
    capture = enroll(args.root, args.folder, args.grant, args.reserve, args.scan)
    with args.ticket.open("x", encoding="utf8") as ticket:
        json.dump(dict(capture=capture), ticket)
