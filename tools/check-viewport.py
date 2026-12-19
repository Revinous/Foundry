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
    p.click("#sculpt")
    expect(p.locator("#brushes")).to_be_visible()
    assert p.evaluate("document.documentElement.scrollWidth<=390")
    c.press("Escape")
    expect(p.locator("#brushes")).to_be_hidden()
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
    p.get_by_text("Lighting", exact=True).first.click()
    with p.expect_download(timeout=45000) as photo:
        p.click("#still", timeout=45000)
    png = photo.value.path().read_bytes()
    assert png[:8] == b"\x89PNG\r\n\x1a\n" and int.from_bytes(png[16:20], "big") == 1600
    p.get_by_text("Lighting", exact=True).first.click()
    assert p.locator("#mesh-target").count() == p.locator("#target").count() == 1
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
    for model, part, offset in [("fox", "head", 0), ("kinetic", "counterweight", 88)]:
        p.click(f'[data-model="{model}"]')
        p.click(f'[data-id="{part}"]')
        if offset:
            p.click("#high")
        p.click("#isolate")
        p.click("#focus")
        p.click("#sculpt")
        expect(p.locator("#topology")).to_contain_text("0 open edges")
        start = p.inner_text("footer code")
        box = c.bounding_box()
        x, y = box["x"] + box["width"]/2, box["y"] + box["height"]/2
        p.mouse.click(box["x"]+35, y)
        expect(p.locator("#brush-state")).to_contain_text("Draw directly")
        assert p.inner_text("footer code") == start
        p.mouse.move(x+offset-16, y)
        p.mouse.down()
        p.mouse.move(x+offset+16, y, steps=6)
        p.mouse.up()
        expect(p.locator("#brush-state")).to_contain_text("1 stroke")
        changed = p.inner_text("footer code")
        assert changed != start
        if offset:
            expect(p.locator("#seek")).to_have_value("3000")
        p.click("#back-stroke")
        expect(p.locator("footer code")).to_have_text(start)
        p.click("#next-stroke")
        expect(p.locator("footer code")).to_have_text(changed)
        if not offset:
            p.select_option("#brush", "refine")
            p.mouse.click(x, y)
            expect(p.locator("#brush-state")).to_contain_text("2 strokes")
            expect(p.locator("#topology")).to_contain_text("0 open edges")
            p.click("#back-stroke")
            expect(p.locator("footer code")).to_have_text(changed)
        p.click("#done-sculpt")
        with p.expect_download() as brushed:
            p.click("#export")
        out = Path(scratch) / f"{model}-edited.glb"
        brushed.value.save_as(out)
        p.click("#restore")
        expect(p.locator("footer code")).to_have_text(start)
        p.set_input_files("#file", out)
        expect(p.locator("#title")).to_have_text(out.name)
        # GLB rounds generated normals to float32. Compare both saved files at interchange precision.
        with p.expect_download() as repeated:
            p.click("#export")
        assert repeated.value.path().read_bytes() == out.read_bytes()
    p.set_viewport_size({"width": 1160, "height": 800})
    p.click('[data-model="mochi"]')
    expect(p.locator("#title")).to_have_text("Mochi")
    p.click("#sculpt")
    start = p.inner_text("footer code")
    for brush in ["inflate", "carve", "detail", "pinch", "smooth", "refine"]:
        p.select_option("#brush", brush)
        # Forehead, above the two black glass eyes.
        p.mouse.click(430, 328)
        expect(p.locator("#brush-state")).to_contain_text("1 stroke")
        expect(p.locator("#topology")).to_contain_text("0 open edges · 0 defects")
        p.click("#back-stroke")
        expect(p.locator("footer code")).to_have_text(start)
    p.click("#done-sculpt")
    p.set_viewport_size({"width": 1280, "height": 850})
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
