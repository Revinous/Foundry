"""Optional offline browser qualification. Start npm run demo first."""
import argparse
import json
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=4173)
parser.add_argument("--frames", type=int, default=0)
parser.add_argument("files", nargs="*", type=Path)
args = parser.parse_args()
url = f"http://127.0.0.1:{args.port}/"

with sync_playwright() as pw, tempfile.TemporaryDirectory() as scratch:
    browser = pw.chromium.launch(headless=True, args=[
        "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--enable-precise-memory-info"])
    p = browser.new_page(viewport={"width": 1280, "height": 850}, reduced_motion="reduce")
    errors, outside = [], []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url)
            else (outside.append(r.request.url), r.abort()))
    p.set_default_timeout(15000)
    p.goto(url)
    p.wait_for_selector('#copper[aria-pressed="true"]')
    c = p.locator("canvas")
    assert p.inner_text("#play") == "Play"
    pixels = lambda: c.evaluate("el=>el.toDataURL()")
    original = pixels()
    c.press("ArrowRight")
    orbited = pixels()
    assert original != orbited
    c.press("Shift+ArrowDown")
    assert pixels() != orbited
    c.press("Home")
    assert pixels() == original
    p.click('[data-id="arm"]')
    c.press("ArrowRight")
    prior = pixels()
    p.click("#jade")
    p.wait_for_selector('#jade[aria-pressed="true"]')
    assert p.inner_text("#component") == "arm"
    assert prior != pixels()
    p.click("#copper")
    p.wait_for_selector('#copper[aria-pressed="true"]')
    assert pixels() == prior
    p.click("#reset")
    p.click("#high")
    high = pixels()
    p.click("#low")
    assert high != pixels()
    p.click("#play")
    expect(p.locator("#seek")).not_to_have_value("4500")
    p.click("#play")
    assert p.inner_text("#play") == "Play"
    p.locator("#seek").press("Home")
    assert p.inner_text("output") == "0.00 s"
    with p.expect_download() as saved:
        p.click("#export")
    path = Path(scratch) / "check.glb"
    saved.value.save_as(path)
    p.reload()
    p.wait_for_selector('#copper[aria-pressed="true"]')
    p.set_input_files("#file", path)
    expect(p.locator("#title")).to_have_text("check.glb")
    assert p.inner_text("#component") == "arm"
    before = pixels()
    revision = p.inner_text("code")
    p.set_input_files("#file", {"name": "bad.glb", "mimeType": "model/gltf-binary", "buffer": b"broken"})
    p.wait_for_selector("#alert")
    assert revision in p.inner_text("#alert") and before == pixels()
    p.set_viewport_size({"width": 390, "height": 844})
    p.evaluate("document.documentElement.style.fontSize='150%'")
    p.locator('[data-id="arm"]').press("ArrowDown")
    assert p.inner_text("#component") == "pivot-cap"
    p.click("#isolate")
    p.click("#focus")
    assert p.evaluate("document.documentElement.scrollWidth<=390")
    p.goto(url)
    p.wait_for_selector('#copper[aria-pressed="true"]')
    p.click("#motion")
    assert p.evaluate("document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth")
    p.select_option("#driver", "event")
    p.fill("#max", "0.1")
    p.click("#apply")
    expect(p.locator("#problem")).to_contain_text("limits")
    p.fill("#max", "0.25")
    p.click("#apply")
    expect(p.locator("#editor")).not_to_be_visible()
    p.click("#motion")
    p.fill("#keys", "0, 0\n1200, 0.17")
    p.select_option("#ease", "smootherstep")
    p.click("#apply")
    expect(p.locator("#seek")).to_have_attribute("max", "1200")
    with p.expect_download() as saved:
        p.click("#export")
    saved.value.save_as(path)
    p.reload()
    p.wait_for_selector('#copper[aria-pressed="true"]')
    p.set_input_files("#file", path)
    expect(p.locator("#title")).to_have_text("check.glb")
    p.select_option("#clip", "movement1")
    expect(p.locator("#hint")).to_contain_text("moving part")
    p.click('[data-id="arm"]')
    expect(p.locator("#seek")).to_have_value("0")
    p.click("#clear")
    p.emulate_media(reduced_motion="no-preference")
    p.click('[data-id="base"]')
    p.click("#clear")
    rest = pixels()
    p.click('[data-id="arm"]')
    expect(p.locator("#seek")).to_have_value("1200")
    p.click("#clear")
    assert rest != pixels()
    expect(p.locator("#seek")).to_have_value("0")
    assert rest == pixels()
    p.emulate_media(reduced_motion="reduce")
    p.goto(url)
    p.wait_for_selector('#copper[aria-pressed="true"]')
    p.set_viewport_size({"width": 1280, "height": 850})
    p.click('[data-model="iris"]')
    expect(p.locator("#title")).to_have_text("Iris")
    expect(p.locator("#count")).to_have_text("24")
    start = p.inner_text("footer code")
    p.click("#shape")
    p.fill("#taper", "0")
    p.click("#apply-shape")
    expect(p.locator("#shape-problem")).to_contain_text("positive")
    assert p.inner_text("footer code") == start
    p.fill("#taper", "1.35")
    p.fill("#twist", "30")
    p.select_option("#subdivision", "loop")
    p.click("#apply-shape")
    expect(p.locator("#shape-editor")).to_be_hidden()
    changed = p.inner_text("footer code")
    assert changed != start
    p.click("#code")
    expect(p.locator("#snippet")).to_contain_text("modifyGeometry")
    p.click("#dismiss")
    with p.expect_download() as edited:
        p.click("#export")
    sculpture = Path(scratch) / "iris.glb"
    edited.value.save_as(sculpture)
    p.click('[data-model="kinetic"]')
    expect(p.locator("#title")).to_have_text("Kinetic Sculpture")
    p.click('[data-model="iris"]')
    expect(p.locator("footer code")).to_have_text(changed)
    p.click("#shape")
    expect(p.locator("#subdivision")).to_have_value("loop")
    p.click("#shape-defaults")
    p.click("#apply-shape")
    expect(p.locator("footer code")).to_have_text(start)
    p.set_input_files("#file", sculpture)
    expect(p.locator("#title")).to_have_text("iris.glb")
    expect(p.locator("#clip")).to_have_value("bloom")
    p.click('[data-model="balance"]')
    expect(p.locator("#title")).to_have_text("Balance")
    p.evaluate("""() => {
      const i=document.createElement('input');
      i.type='file';i.multiple=true;i.id='models';document.body.append(i);
    }""")
    p.set_input_files("#models", [f.resolve() for f in args.files])
    probe = Path(__file__).with_name("viewport-probe.js").read_text(encoding="utf8")
    metrics = p.evaluate(probe, {"frames": args.frames})
    assert not errors and not outside, (errors, outside)
    print(json.dumps({"chromium": browser.version, "UI": "passed", **metrics}, indent=2))
    browser.close()
