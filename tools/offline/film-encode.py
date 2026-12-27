"""Stream checked offline exposures through Foundry's existing WebCodecs encoder."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import tempfile

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ORIGIN = "https://foundry.invalid/"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def checked(path, expected):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"Missing regular file {path.name}")
    data = path.read_bytes()
    if sha(data) != expected:
        raise ValueError(f"Stale {path.name}")
    return data


def verify(folder, film, world):
    receipt = (folder / "receipt.json").read_bytes()
    data = json.loads(receipt)
    source = checked(film, data["filmSha256"])
    binding = dict(filmSha256=data["filmSha256"], world=data["world"])
    if (world and json.loads(world.read_bytes()) != binding) or (not world and data["world"]):
        raise ValueError("World does not match the receipt")
    cut = json.loads(source)["cut"]
    if (cut["revision"] != data["revision"] or cut["fps"] != data["fps"]
            or sum(shot["frames"] for shot in cut["shots"]) != data["length"]
            or not 0 <= data["start"] < data["stop"] <= data["length"]):
        raise ValueError("Changed production")
    frames = data["frames"]
    if len(frames) != data["stop"] - data["start"]:
        raise ValueError("Incomplete film")
    shots = [s["id"] for s in cut["shots"] for _ in range(s["frames"])]
    for i, row in enumerate(frames, data["start"]):
        if row["frame"] != i or row["shot"] != shots[i] or not row["layers"]:
            raise ValueError("Broken shot or frame sequence")
        checked(folder / f"{i:06}.png", row["png"])
        if "grade" in data["world"]:
            checked(folder / f"{i:06}.linear.pfm", row["linear"])
            checked(folder / f"{i:06}.neutral.png", row["neutral"])
            if data["denoise"]:
                checked(folder / f"{i:06}.raw.pfm", row["unfiltered"])
        for k, layer in enumerate(row["layers"]):
            log = checked(folder / f"{i:06}-{k}.log", layer["log"])
            if data["variant"].encode() not in log or b"Rendering finished." not in log:
                raise ValueError("Missing trace evidence")
    return data, sha(receipt)


def encode(args):
    data, receipt = verify(args.folder, args.film, args.world)
    if args.output.exists() or args.output.is_symlink():
        raise FileExistsError("Choose a new delivery folder")
    rows = data["frames"]
    def read(index):
        if type(index) is not int or not 0 <= index < len(rows):
            raise ValueError("Unknown frame")
        n = index + data["start"]
        frame = checked(args.folder / f"{n:06}.png", rows[index]["png"])
        return base64.b64encode(frame).decode("ascii")

    def local(route):
        url = route.request.url
        if url == ORIGIN:
            return route.fulfill(content_type="text/html", body="<canvas></canvas>")
        for name in ("video.js", "mp4.js"):
            if url == ORIGIN + name:
                return route.fulfill(content_type="text/javascript",
                                     body=(HERE.parent.parent / "dist" / name).read_bytes())
        return route.abort()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        page = browser.new_page(service_workers="block")
        page.route("**/*", local)
        page.goto(ORIGIN)
        page.expose_function("readFrame", read)
        settings = {k: data[k] for k in ("fps", "width", "height")}
        result = page.evaluate("""async ({fps,width,height,shots})=>{
          const {exportMP4}=await import('/video.js');
          const canvas=document.querySelector('canvas');
          canvas.width=width;canvas.height=height;
          const ctx=canvas.getContext('2d');
          const film={fps,frames:shots.length,sample:i=>({frame:i,shot:shots[i]})};
          const movie=await exportMP4(film,{width,height,async draw({frame}){
            const bytes=Uint8Array.from(atob(await readFrame(frame)),c=>c.charCodeAt(0));
            const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
            if(image.width!==width||image.height!==height)throw Error('Wrong image size');
            ctx.drawImage(image,0,0);image.close();return canvas;
          }});
          return await new Promise((ok,fail)=>{
            const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);
            r.onerror=fail;r.readAsDataURL(movie);
          });
        }""", dict(settings, shots=[row["shot"] for row in rows]))
        movie = base64.b64decode(result, validate=True)
        version = browser.version
        browser.close()
    if sha((args.folder/"receipt.json").read_bytes()) != receipt:
        raise ValueError("Trace changed during encoding")
    info = dict(settings, frames=len(rows), start=data["start"], filmSha256=data["filmSha256"],
                movie=sha(movie), traceReceipt=receipt, browser=version)
    with tempfile.TemporaryDirectory(dir=args.output.resolve().parent) as tmp:
        ready = Path(tmp)/"ready"
        ready.mkdir()
        (ready/"film.mp4").write_bytes(movie)
        (ready/"delivery.json").write_text(json.dumps(info), encoding="ascii")
        ready.rename(args.output)
    print(json.dumps(info))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for key in ("film", "folder", "output", "--world"):
        parser.add_argument(key, type=Path)
    encode(parser.parse_args())
