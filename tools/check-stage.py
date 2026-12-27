"""End-to-end staging and editorial checks on the local Playground."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=4173)
args = parser.parse_args()
url = f"http://127.0.0.1:{args.port}/"
with sync_playwright() as pw, TemporaryDirectory() as tmp:
    browser = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 1280, "height": 850}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
    page.set_default_timeout(20000)
    page.goto(url)

    def download(selector, name):
        with page.expect_download(timeout=60000) as event:
            page.click(selector)
        path = Path(tmp, name)
        event.value.save_as(path)
        return path

    page.click("[data-model=kinetic]")
    expect(page.locator("[data-model=kinetic]")).to_have_attribute("aria-pressed", "true")
    page.click("#stage-open")
    page.click("#s-duplicate")
    expect(page.locator("#s-actor option")).to_have_count(2)
    assert float(page.input_value("#s-x")) > 0
    page.locator("#s-color").fill("#ca0000")
    page.locator("#s-color").dispatch_event("change")
    expect(page.locator("#s-reset")).to_be_enabled()
    page.locator("#s-phase").fill("320")
    page.locator("#s-phase").dispatch_event("change")
    expect(page.locator("#s-clock")).to_be_enabled()
    saved = download("#s-save", "pair.stage.json")
    draft = json.loads(saved.read_bytes())["draft"]
    a, b = draft["instances"]
    assert b["clock"]["phaseMs"] == 320 and "clock" not in a
    assert len(draft["assets"]) == 1 and a["assetId"] == b["assetId"]
    assert "overrides" not in a and len(b["overrides"]) == 1
    assert a["clip"] == b["clip"]
    page.reload()
    expect(page.locator("#stage-open")).to_be_enabled()
    page.set_input_files("#file", saved)
    expect(page.locator("#s-actor option")).to_have_count(2)
    assert download("#s-save", "reopened.stage.json").read_bytes() == saved.read_bytes()
    page.click("#s-apply")
    expect(page.locator("#f-save")).to_be_enabled()
    film = download("#f-save", "pair.film.json")
    project = json.loads(film.read_bytes())
    assert project["cut"]["shots"][0]["clip"] == "assembly"
    assert len(project["scene"]["meshes"]) == len(draft["assets"][0]["source"]["meshes"])
    mesh_nodes = [n for n in project["scene"]["nodes"] if "meshId" in n]
    assert len(mesh_nodes) == 2 * len(project["scene"]["meshes"])
    page.click("#f-close")
    page.click("#stage-open")
    expect(page.locator("#s-actor option")).to_have_count(2)
    assert not errors, errors
    browser.close()
    print("Stage passed · asset reuse, local finish, save/reopen, animated cut and round trip")
