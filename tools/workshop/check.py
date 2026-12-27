"""Optional integration check. Real MCP client and local renderers, no model or network."""

import argparse
import asyncio
import base64
import hashlib
import json
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

ROOT = Path(__file__).resolve().parent


@asynccontextmanager
async def connect(db, trace=None, *, modeling=False):
    args = [str(ROOT / "mcp.mjs")]
    if modeling:
        args.append("--allow-modeling")
    args.extend([str(db), sys.executable])
    if trace:
        args.extend([str(trace.resolve(strict=True)), str(db.parent / "cache")])
    server = StdioServerParameters(command=which("node"), args=args)
    async with stdio_client(server) as streams, ClientSession(*streams) as client:
        await client.initialize()
        tools = {tool.name for tool in (await client.list_tools()).tools}
        assert {"preview", "discover", "history", "simulate"} <= tools
        assert ("create" in tools) == modeling
        if not modeling:
            from mcp.shared.exceptions import McpError

            assert tools <= {
                "preview",
                "trace",
                "discover",
                "history",
                "simulate",
                "source",
                "inspect",
            }
            try:
                await client.call_tool(
                    "restore", {"base": 2, "revision": 1, "request": "bypass"}
                )
            except McpError as error:
                assert "unavailable" in str(error)
            else:
                raise AssertionError("Read-only connection exposed a mutation")
        assert ("trace" in tools) == bool(trace)

        async def call(tool, expect_error=False, save=None, **args):
            result = await client.call_tool(tool, args)
            assert bool(result.isError) == expect_error, result.content[0].text
            if expect_error:
                return result.content[0].text
            data = json.loads(result.content[0].text)
            if tool in ("preview", "trace", "simulate"):
                assert result.content[1].mimeType == "image/png"
                image = base64.b64decode(result.content[1].data, validate=True)
                assert hashlib.sha256(image).hexdigest() == data["image"]
                if save:
                    with save.open("xb") as stream:
                        stream.write(image)
            return data

        yield call


async def check(root, trace):
    db = root / "draft.db"
    async with connect(db, trace, modeling=True) as call:
        assert (await call("history"))["head"] == 0
        recipe = (await call("discover", query="ellipsoid"))[0]["example"]
        start = await call("create", request="start", base=0, recipe=recipe)
        stroke = {
            "request": "dent",
            "base": 1,
            "part": "piece",
            "brush": "inflate",
            "points": [[6, 10, 8]],
            "radius": 4,
            "strength": 0.15,
            "symmetry": "x",
            "refine": True,
        }
        edit = await call("sculpt", **stroke)
        assert edit["scene"] != start["scene"]
        await call("sculpt", **dict(stroke, request="different"), expect_error=True)
        assert (await call("inspect", id="piece"))["topology"]["boundaryEdges"] == 0
        frame = await call("preview", revision=2, part="piece", isolated=True, size=256)
        assert frame["scene"] == edit["scene"]
        print("WebGL", frame["device"], frame["image"])
        if trace:
            sheet = await call("trace", revision=2, size=96, samples=2)
            assert sheet["glb"] == frame["glb"] and sheet["views"] == 6
            print("Trace", sheet["backend"], sheet["image"])
    async with connect(db) as call:
        assert (await call("history"))["head"] == 2
        print("Reconnect is read-only, direct write refused")
    async with connect(db, modeling=True) as call:
        assert (await call("sculpt", **stroke))["replayed"]
        assert (await call("history"))["head"] == 2
        restored = await call("restore", revision=1, request="restore", base=2)
        assert restored["scene"] == start["scene"]
        await call(
            "pattern",
            id="piece",
            copies=["pair"],
            offset=[25, 0, 0],
            request="copies",
            base=3,
        )
        await call(
            "edit", id="pair", finish=["#0e3156", 0.8, 0.3], base=4, request="color"
        )
        assert (await call("inspect", id="piece"))["finish"] == recipe["materials"][
            "bronze"
        ]
        print("Restart, retry, restore, pattern and local finish passed")
    for kind in ("rigid", "cloth"):
        async with connect(root / (kind + ".db"), modeling=True) as call:
            example = (await call("discover", query=kind))[0]
            original = await call(
                "create", base=0, request="sim", recipe=example["recipe"]
            )
            a = await call("simulate", spec=dict(example["spec"], timeMs=0), size=192)
            b = await call("simulate", spec=example["spec"], size=192)
            assert a["image"] != b["image"] and b["baseScene"] == original["scene"]
            assert (await call("history"))["head"] == 1
            baked = await call("bake", base=1, request="pose", **example["spec"])
            assert b["scene"] == baked["scene"]
            print(kind, "scrub and bake matched", b["glb"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--trace", type=Path)
    with TemporaryDirectory(prefix="workshop-check-") as directory:
        asyncio.run(check(Path(directory), parser.parse_args().trace))
