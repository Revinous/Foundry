"""Independent matched-view check. Requires the local Foundry demo and Playwright."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

CAPTURE = """async ({info, glb}) => {
  const T = await import('/three.module.js');
  const { sceneDigest, compileSampler, importGLB } = await import('/dist/index.js');
  const { createViewport } = await import('/viewer/three.mjs');
  const { scene } = importGLB(Uint8Array.from(atob(glb), c => c.charCodeAt(0)));
  const revision = await sceneDigest(scene);
  if (revision !== info.revision) throw Error('Mismatched scene');
  const at = compileSampler(scene, scene.clips[info.clipIndex]?.id ?? null);
  const canvas = document.createElement('canvas');
  document.body.replaceChildren(canvas);
  const {width, height, yaw, pitch, zoom} = info.camera;
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:'+width+'px;height:'+height+'px';
  const view = createViewport(T, canvas);
  try {
    if (!await view.replace(scene, revision, at(0)) ||
        !view.show(at(info.timeMs), {yaw, pitch, zoom, exposure:info.exposure, light:info.light}) ||
        canvas.width !== width || canvas.height !== height) throw Error('Invalid preview');
    return canvas.toDataURL().split(',')[1];
  } finally { view.dispose(); }
}"""


def compare(source, folder, port):
    info = json.loads((folder / "receipt.json").read_bytes())
    glb = source.read_bytes()
    if hashlib.sha256(glb).hexdigest() != info["sourceSha256"]:
        raise ValueError("Wrong source")
    for filename in ("mask.png", "beauty.png"):
        if hashlib.sha256((folder / filename).read_bytes()).hexdigest() != info["hashes"][filename]:
            raise ValueError("Mismatched render")
    origin = f"http://127.0.0.1:{port}/"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
        page = browser.new_page(device_scale_factor=1)
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin) else r.abort())
        page.goto(origin)
        page.wait_for_selector('#copper[aria-pressed="true"]')
        image = base64.b64decode(page.evaluate(CAPTURE, dict(info=info, glb=base64.b64encode(glb).decode())))
        version = browser.version
        browser.close()
    original = Image.open(io.BytesIO(image)).convert("RGBA")
    preview = np.asarray(original)
    beauty = np.asarray(Image.open(folder / "beauty.png"))
    mask = np.asarray(Image.open(folder / "mask.png")) > 127
    # Three's contact shadow is at most .34 opaque. Use majority coverage.
    foreground = preview[:, :, 3] > 127
    overlap = foreground & mask
    if not overlap.any():
        raise ValueError("No common foreground")
    iou = overlap.sum() / (foreground | mask).sum()
    delta = np.abs(beauty[overlap].astype(float) - preview[overlap, :3])
    result = dict(revision=info["revision"], chromium=version, silhouetteIoU=float(iou),
                  meanAbsoluteSRGB=float(delta.mean()), previewSha256=hashlib.sha256(image).hexdigest(),
                  beautySha256=info["hashes"]["beauty.png"], maskSha256=info["hashes"]["mask.png"])
    (folder / "viewport.png").write_bytes(image)
    (folder / "comparison.json").write_text(json.dumps(result, indent=2), encoding="utf8")
    print(result)
    if iou < .98:
        raise ValueError("Check projection, winding and pose correspondence")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--port", type=int, default=4173)
    args = parser.parse_args()
    compare(args.source, args.folder, args.port)
