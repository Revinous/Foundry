"""A hand-authored kinetic enamel study built through Foundry MCP. No model calls."""

import argparse
import asyncio
import json
import subprocess
from pathlib import Path

from check import ROOT, connect

origin = [0, 0, 0]
up = [0, 1, 0]


def ring(name, finish, profile):
    return [name, finish, ["revolve", origin, profile, 96]]


def foot():
    palette = {
        "ink": ["#10152a", 0.5, 0.34],
        "gold": ["#edaf5c", 0.86, 0.29],
        "shell": ["#edf4de", 0.19, 0.2, [], {"clearcoat": 0.7}],
        "reef": ["#027573", 0.42, 0.22, [], {"clearcoat": 0.87}],
        "lake": ["#113475", 0.47, 0.21, [], {"clearcoat": 0.85}],
        "cyan": ["#0aa6ac", 0.47, 0.24, [], {"clearcoat": 0.76}],
        "sun": [
            "#ff9257",
            0.20,
            0.20,
            [],
            {"emission": "#f57322", "emissionStrength": 0.5},
        ],
    }
    base = ring(
        "plinth",
        "ink",
        [
            [0, 0],
            [23, 0],
            [24, 1],
            [24, 3],
            [23, 4],
            [21, 4],
            [20, 9],
            [18, 10],
            [0, 10],
        ],
    )
    rim = ring(
        "foot",
        "gold",
        [[23, 1], [24.3, 1], [24.5, 1.4], [24.5, 2.4], [24, 2.8], [23, 2.8]],
    )
    stem = ring(
        "stem",
        "gold",
        [
            [0, 10],
            [14, 10],
            [14, 12],
            [10, 13],
            [8, 15],
            [6, 19],
            [5, 26],
            [5.4, 30],
            [7, 34],
            [12, 38],
            [12, 39],
            [0, 39],
        ],
    )
    collar = ring(
        "lapis",
        "reef",
        [
            [5, 16],
            [8, 16],
            [8, 17],
            [7, 20],
            [6.3, 27],
            [6.6, 30],
            [7.5, 33],
            [7, 34],
            [5, 34],
        ],
    )
    rail = ring(
        "trim", "gold", [[16, 9], [19, 9], [19.3, 9.8], [18.5, 10.6], [16, 10.6]]
    )
    rib = [
        "rib",
        "gold",
        [
            "stack",
            [
                "tube",
                [
                    [0, 16, 7.7, 0.49],
                    [0, 20, 6.9, 0.32],
                    [0, 27, 6.25, 0.4],
                    [0, 33, 7.3, 0.45],
                ],
            ],
            [["radial", 16, origin, up]],
        ],
    ]
    tooth = [
        "reed",
        "gold",
        [
            "stack",
            ["box", [0, 6.65, 20.62], [0.75, 3.6, 0.82], 0.18, [-10, 0, 0]],
            [["radial", 64, origin, up]],
        ],
    ]
    boss = ring(
        "seat", "ink", [[0, 38], [11, 38], [13, 39], [13, 42], [10, 45], [0, 45]]
    )
    return {
        "version": 1,
        "materials": palette,
        "parts": [base, rim, stem, collar, rail, rib, tooth, boss],
        "joints": [],
    }


def petal(index, y, length, height, width, finish, n, start):
    rows = []
    for z, h, w in zip(
        [0.115, 0.4, 0.73, 1], [0, -0.08, 0.32, 1], [0.12, 0.72, 1, 0.047]
    ):
        rows.append(
            [
                [
                    round(x * w * width, 3),
                    round(y + h * height + (x * x - 0.35) * w * 3, 3),
                    round(z * length, 3),
                ]
                for x in (-1, -0.34, 0.34, 1)
            ]
        )

    def wire(col):
        points = []
        for i in range(11):
            t = i / 10
            a = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t**3]
            points.append(
                [
                    round(sum(a[k] * rows[k][col][j] for k in range(4)), 3)
                    for j in range(3)
                ]
                + [0.32]
            )
        return ["tube", points]

    def repeat(s):
        return ["stack", s, [["rotate", start, origin, up], ["radial", n, origin, up]]]

    return [
        [index, finish, repeat(["patch", rows, [12, 15], 0.54])],
        [index + "L", "gold", repeat(wire(0))],
        [index + "R", "gold", repeat(wire(3))],
    ]


async def run(out, trace):
    out.mkdir(parents=True, exist_ok=False)
    db = out / "iris.db"
    receipts = []
    async with connect(db, trace, modeling=True) as call:

        async def write(name, **data):
            result = await call(
                name, base=len(receipts), request=f"iris-{len(receipts)}", **data
            )
            receipts.append(result)

        await write("create", recipe=foot())
        await write(
            "add",
            parts=[
                ["heart", "sun", ["ellipsoid", [0, 54, 0], [9, 11, 9]]],
                ["pearl", "shell", ["ellipsoid", [0, 53, 10], [1.35, 1.35, 1.35]]],
                ring(
                    "cup",
                    "gold",
                    [
                        [0, 42],
                        [8, 42],
                        [10, 46],
                        [10, 50],
                        [9.4, 51],
                        [8.4, 51],
                        [8, 46],
                        [0, 46],
                    ],
                ),
            ],
        )
        await write(
            "pattern",
            id="pearl",
            copies=[f"pearl{i}" for i in range(1, 16)],
            angle=22.5,
        )
        for i, (length, height, width, finish, count) in enumerate(
            [(49, 17, 12, "lake", 9), (37, 28, 9, "reef", 9), (23, 32, 6, "cyan", 9)]
        ):
            group = petal(
                "layer" + str(i),
                39 + 2.5 * i,
                length,
                height,
                width,
                finish,
                count,
                2 + 20 * i,
            )
            await write("add", parts=group)
            await write(
                "animate",
                id="spindle" + str(i),
                parts=[r[0] for r in group],
                pivot=origin,
                axis=up,
                period=16,
                track={
                    "kind": "rotor",
                    "easing": "linear",
                    "keys": [[0, 0], [1, 360 * (-1) ** i]],
                },
            )
        await write("edit", id="pearl", finish=["#ffc058", 0.84, 0.21])

        async def snapshot(name, **args):
            r = await call(name, **args)
            assert r["scene"] == receipts[-1]["scene"]
            return r

        shots = [
            await snapshot(
                "preview",
                size=912,
                yaw=-19,
                pitch=26,
                timeMs=1200,
                light=-54,
                zoom=1.19,
                save=out / "iris.png",
            ),
            await snapshot(
                "preview",
                size=640,
                part="layer1",
                isolated=True,
                pitch=43,
                yaw=10,
                save=out / "petals.png",
            ),
        ]
        if trace:
            shots.append(
                await snapshot("trace", size=256, samples=24, save=out / "sheet.png")
            )
    async with connect(db) as call:
        assert (await call("history"))["head"] == len(receipts)
        assert (await call("inspect"))["scene"] == receipts[-1]["scene"]
    for ext in ("glb", "json"):
        result = await asyncio.to_thread(
            subprocess.check_output,
            [
                "node",
                str(ROOT / "export.mjs"),
                str(db),
                str(len(receipts)),
                str(out / ("iris." + ext)),
            ],
        )
        assert json.loads(result)["scene"] == receipts[-1]["scene"]
    (out / "receipts.json").write_text(
        json.dumps({"edits": receipts, "images": shots}, indent=2)
    )
    print(len(receipts), "revisions, verified reopen and export", receipts[-1]["scene"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--trace", type=Path)
    args = parser.parse_args()
    asyncio.run(run(args.output.resolve(), args.trace))
