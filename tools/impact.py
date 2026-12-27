"""Local diagnostic for verified Studio captures. Never feeds the blind grading sheet."""

import hashlib
import json
import struct
import sys
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image


def require(ok):
    if not ok:
        raise ValueError("Unmatched Studio evidence")


def checked(path, digest):
    data = path.read_bytes()
    require(hashlib.sha256(data).hexdigest() == digest)
    return data


def capture(root, parts, archive=None):
    data = json.loads((root / "visual.json").read_bytes())
    glb = checked(root / "input.glb", data["glb"])
    checked(root / "sheet.png", data["sha"])
    doc = json.loads(glb[20 : 20 + struct.unpack_from("<I", glb, 12)[0]])
    names = [n["extras"]["foundry"]["id"] for n in doc["nodes"] if "mesh" in n]
    require(names == data["components"] and len(set(names)) == len(names))
    require(parts and len(set(parts)) == len(parts) and set(parts) <= set(names))
    keys = [names.index(p) + 1 for p in parts]
    size = data["spec"]["size"]
    # Recover legacy pixels only from an identical trace recipe and geometry.
    if archive:
        old = json.loads((archive / "visual.json").read_bytes())
        require(old["glb"] == data["glb"] and old["views"] == data["views"])
        checked(archive / "sheet.png", old["sha"])
        data["sha"] = old["sha"]
    frames = []
    require(len(data["views"]) == len(data["frames"]) == 6)
    for i, f in enumerate(data["frames"]):
        folder = root / str(i)
        r = json.loads(checked(folder / "receipt.json", f["receipt"]))
        require(
            f["index"] == i
            and r["count"] == len(names)
            and r["sourceSha256"] == data["glb"]
        )
        require(
            r["timeMs"] == f["timeMs"]
            and r["hashes"]["ids.png"] == f["ids"]
            and r["hashes"]["beauty.png"] == f["image"]
        )
        ids = np.asarray(Image.open(BytesIO(checked(folder / "ids.png", f["ids"]))))
        pixels = checked(folder / "beauty.png", f["image"])
        if archive:
            original = archive / str(i)
            saved = old["frames"][i]
            prior = json.loads(checked(original / "receipt.json", saved["receipt"]))
            require(
                all(
                    prior[k] == r[k]
                    for k in (
                        "sourceSha256",
                        "revision",
                        "camera",
                        "timeMs",
                        "count",
                        "rendererSha256",
                        "samples",
                        "exposure",
                        "denoiser",
                        "color",
                        "batches",
                    )
                )
            )
            for key in ["beauty.xml", *[f"part{n}.ply" for n in range(len(names))]]:
                require(prior["hashes"][key] == r["hashes"][key])
            require(prior["hashes"]["beauty.png"] == saved["image"])
            pixels = checked(original / "beauty.png", saved["image"])
        rgb = np.asarray(Image.open(BytesIO(pixels)).convert("RGB"))
        require(
            ids.shape == (size, size)
            and ids.max() <= len(names)
            and rgb.shape == (size, size, 3)
        )
        frames.append(
            (
                rgb,
                np.isin(ids, keys),
                r["camera"],
                [int((ids == k).sum()) for k in keys],
            )
        )
    return data, frames


def measure(before, parts, output, after=None, archive=None):
    a, frames = capture(before, parts, archive)
    info = {
        "basis": a["glb"],
        "image": a["sha"],
        "parts": parts,
        "pixels": a["spec"]["size"] ** 2,
        "frames": [],
    }
    if after:
        b, other = capture(after, parts)
        require(a["spec"] == b["spec"] and a["views"] == b["views"])
        info.update(candidate=b["glb"], candidateImage=b["sha"])
    tiles = []
    for i, (rgb, mask, camera, counts) in enumerate(frames):
        row = {"index": i, "visible": counts, "ids": a["frames"][i]["ids"]}
        info["frames"].append(row)
        if after:
            dest, new, cam, updated = other[i]
            union = mask | new
            delta = abs(dest.astype(np.int16) - rgb).max(axis=2)
            row.update(
                updated=updated,
                newIds=b["frames"][i]["ids"],
                matched=camera == cam,
                union=int(union.sum()),
                changed=int((union & (delta >= 8)).sum()),
                whole=int((delta >= 8).sum()),
                anyDelta=int((union & (delta > 0)).sum()),
            )
        elif mask.any():
            y, x = np.where(mask)
            pad = 10
            box = (
                max(0, x.min() - pad),
                max(0, y.min() - pad),
                min(mask.shape[1], x.max() + 1 + pad),
                min(mask.shape[0], y.max() + 1 + pad),
            )
            # One context and one primary-visible-only tile. No invented hidden surfaces.
            tiles.append((i, box, int(mask.sum())))
    if tiles:
        views = []
        for tile in sorted(tiles, key=lambda t: -t[2]):
            if all(a["views"][v[0]][:2] != a["views"][tile[0]][:2] for v in views):
                views.append(tile)
            if len(views) == 3:
                break
        sheet = Image.new("RGB", (768, 320 * len(views)), (39, 40, 43))
        for line, (i, box, _) in enumerate(views):
            rgb, mask = frames[i][:2]
            for col, arr in enumerate([rgb, np.where(mask[:, :, None], rgb, 80)]):
                tile = Image.fromarray(arr).crop(tuple(map(int, box)))
                scale = min(368 / tile.width, 304 / tile.height)
                tile = tile.resize(
                    (round(tile.width * scale), round(tile.height * scale)),
                    Image.Resampling.NEAREST,
                )
                sheet.paste(
                    tile,
                    (
                        col * 384 + (384 - tile.width) // 2,
                        line * 320 + (320 - tile.height) // 2,
                    ),
                )
        sheet.save(output.with_suffix(".png"))
        info.update(
            rows=[v[0] for v in views],
            detail=hashlib.sha256(output.with_suffix(".png").read_bytes()).hexdigest(),
        )
    output.write_text(json.dumps(info), encoding="ascii")
    return info


if __name__ == "__main__":
    measure(
        Path(sys.argv[1]),
        json.loads(Path(sys.argv[2]).read_bytes()),
        Path(sys.argv[3]),
        Path(sys.argv[4]) if len(sys.argv) > 4 and sys.argv[4] else None,
        Path(sys.argv[5]) if len(sys.argv) > 5 else None,
    )
