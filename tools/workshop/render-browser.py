"""Headless preview worker. The page and its static module imports stay local."""

import json
import re
import sys
from pathlib import Path

from playwright.sync_api import Error, sync_playwright

BASE = Path(__file__).resolve().parents[2]
ORIGIN = "https://foundry.invalid/"
HTML = '<canvas></canvas><script type="module" src="/render-page.mjs"></script>'


def local(route):
    url = route.request.url
    if route.request.method != "GET" or not url.startswith(ORIGIN):
        return route.abort()
    name = url[len(ORIGIN) :]
    if not name:
        return route.fulfill(content_type="text/html", body=HTML)
    if name in ("three.module.js", "three.core.js"):
        path = BASE / "node_modules/three/build" / name
    elif name == "render-page.mjs":
        path = Path(__file__).with_name(name)
    elif re.fullmatch(r"dist/(?:[a-z-]+|mp4)\.js|viewer/(three|resources|motion|cinema)\.mjs", name):
        path = BASE / name
    else:
        return route.abort()
    return route.fulfill(content_type="text/javascript", body=path.read_bytes())


def serve(pw):
    args = ["--enable-gpu"]
    if sys.platform == "win32":
        args.append("--use-angle=d3d11")
    browser = pw.chromium.launch(headless=True, args=args)
    try:
        page = browser.new_page(service_workers="block", device_scale_factor=1)
        page.route("**/*", local)
        page.goto(ORIGIN)
        page.wait_for_function("typeof window.render === 'function'", timeout=12000)
        for line in sys.stdin.buffer:
            try:
                result = page.evaluate(
                    "value => window.render(JSON.parse(value))", line.decode("utf8")
                )
                result["browser"] = browser.version
            except (ValueError, Error, OSError) as exc:
                result = {"error": str(exc).splitlines()[0][:240]}
            print(json.dumps(result, separators=(",", ":")), flush=True)
    finally:
        browser.close()


if __name__ == "__main__":
    with sync_playwright() as worker:
        serve(worker)
