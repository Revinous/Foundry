"""Local Chromium and independent decoder qualification. Run after npm run demo."""
import argparse
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import imageio_ffmpeg
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=4173)
args = parser.parse_args()
url = f"http://127.0.0.1:{args.port}/"

with sync_playwright() as pw, TemporaryDirectory() as tmp:
    browser = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 1280, "height": 850}, reduced_motion="reduce")
    errors, outside, downloads = [], [], []
    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url)
               else (outside.append(r.request.url), r.abort()))
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("download", lambda item: downloads.append(item.suggested_filename))
    page.goto(url)
    page.set_default_timeout(20000)
    page.click("#film-open")
    expect(page.locator("#f-export")).to_be_enabled(timeout=20000)

    def edit(name, value):
        field = page.locator("#f-" + name)
        field.fill(str(value))
        field.press("Tab")

    def pixels():
        return page.locator("#f-image").evaluate("c=>c.toDataURL()")

    def download(name):
        with page.expect_download(timeout=90000) as event:
            page.click("#f-" + name)
        path = Path(tmp, event.value.suggested_filename)
        event.value.save_as(path)
        return path

    frame_zero = pixels()
    page.click("#f-next")
    page.click("#f-a")
    page.click("#f-next")
    page.click("#f-b")
    page.click("#f-loop")
    expect(page.locator("#f-loop")).to_have_attribute("aria-pressed", "true")
    page.click("#f-play")
    page.wait_for_function("""() => document.querySelector('#f-seek').value === '1'""")
    page.wait_for_function("""() => document.querySelector('#f-seek').value === '2'""")
    page.wait_for_function("""() => document.querySelector('#f-seek').value === '1'""")
    page.click("#f-play")
    expect(page.locator("#f-play")).to_have_text("Play")
    assert page.input_value("#f-seek") in ("1", "2")
    page.click("#f-loop")
    page.locator("#f-seek").press("Home")
    assert pixels() == frame_zero
    page.click("#f-look-tab")
    edit("look-exposure", 1.3)
    assert pixels() != frame_zero
    page.click("#f-next")
    edit("look-shutter", 90)
    expect(page.locator("#f-look-remove")).to_be_enabled()
    page.click("#f-look-remove")
    expect(page.locator("#f-look-shutter")).to_have_value("0")
    page.click("#f-look-reset")
    expect(page.locator("#f-look-state")).to_have_text("Off")
    page.click("#f-camera-tab")
    page.locator("#f-seek").press("Home")
    assert pixels() == frame_zero
    edit("lens", 65)
    assert pixels() != frame_zero
    page.click("#f-undo")
    assert pixels() == frame_zero
    page.click("#f-next")
    page.click("#f-key")
    page.click("#f-remove")
    page.click("#f-back")
    page.click("#f-export")
    page.click("#f-cancel")
    expect(page.locator("#f-note")).to_contain_text("cancelled", timeout=10000)
    assert not downloads and pixels() == frame_zero

    edit("frames", 24)
    page.click("#f-add")
    edit("lens", 59)
    page.click("#f-earlier")
    page.click("#f-later")
    page.click("#f-delete")
    page.click("#f-undo")
    saved = download("save")
    model = json.loads(saved.read_text(encoding="utf8"))
    assert len(model["cut"]["shots"]) == 2
    page.click("#f-close")
    page.reload()
    page.wait_for_selector("#film-open:enabled")
    page.set_input_files("#file", saved)
    page.wait_for_selector("#f-export:enabled:visible")
    assert pixels() == frame_zero
    assert json.loads(download("save").read_text(encoding="utf8")) == model
    for w, h in [(1280, 850), (390, 790)]:
        page.set_viewport_size({"width": w, "height": h})
        for i in [23, 24, 47, 0]:
            page.click(f'#f-keys button[data-frame="{i}"]')
            expect(page.locator("#f-seek")).to_have_value(str(i))
        assert page.locator("#f-edit").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        assert page.locator("#film").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.select_option("#f-res", "640")
    path = download("export")
    stream = imageio_ffmpeg.read_frames(str(path))
    meta = next(stream)
    assert meta["codec"] == "h264" and meta["size"] == (640, 360)
    assert meta["fps"] == 24 and meta["duration"] == 2
    frames = [hashlib.sha256(f).digest() for f in stream]
    assert len(frames) == len(set(frames)) == 48
    # Distinguish camera movement from subject movement. Removing the last
    # camera key freezes the lens while the rock clip keeps playing.
    page.set_viewport_size({"width": 1280, "height": 850})
    page.click("#f-delete")
    page.click('#f-keys button[data-frame="23"]')
    page.click("#f-remove")
    page.click("#f-back")
    subject = pixels()
    page.click("#f-next")
    assert pixels() != subject
    page.select_option("#f-clip", "")
    static = pixels()
    page.click("#f-back")
    assert pixels() == static
    page.click("#f-next")
    edit("yaw", 75)
    assert pixels() != static
    edit("frames", 6)
    page.select_option("#f-res", "1920")
    full = download("export")
    stream = imageio_ffmpeg.read_frames(str(full))
    assert next(stream)["size"] == (1920, 1080)
    assert len(set(hashlib.sha256(f).digest() for f in stream)) == 6
    assert not errors and not outside, (errors, outside)
    print("Passed lens, keys, undo, cuts, narrow, cancel, reopen and 48 + 6 decoded frames", browser.version)
    browser.close()
