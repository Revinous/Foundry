import sys, tempfile, subprocess, shutil
from pathlib import Path
import numpy as np
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools/offline"))
from render import render, pixels, digest, HERE
from imaging import controls, save_linear, denoise, bloom, environment
from PIL import Image

scene = """
import {compileStudio} from './dist/studio.js';
import {exportGLB} from './dist/index.js';
import {writeFileSync} from 'node:fs';
const scene = compileStudio({version:1,materials:{wax:["#dc8540",0,.35]},
  parts:[["candle","wax",["ellipsoid",[0,40,0],[40,40,40]]]],joints:[]});
writeFileSync(process.argv[1],exportGLB(scene).bytes);
"""
def directional(d):
    # Same colors, lights, camera, shape and chart. Vary only the BSDF strength.
    metal = scene.replace('["#dc8540",0,.35]', '["#b8843f",.98,.37,[],{anisotropy:Number(process.argv[2])}]')
    response=[]
    masks=set()
    for angle in (-.75, 1.3):
        frames=[]
        for strength in (.001,.94):
            folder=d/f"metal-{angle}-{strength}"
            path=d/f"probe-{angle}-{strength}.glb"
            subprocess.run([shutil.which("node"), "--input-type=module", "-e", metal,
                            str(path), str(strength)],check=True,cwd=HERE.parents[1])
            receipt=render(path,folder,dict(clipIndex=-1,width=96,height=96,light=angle),
                           32,45,"scalar_rgb")
            masks.add(receipt["hashes"]["ids.png"])
            xml=ET.parse(folder/"beauty.xml")
            factor=xml.find("shape/bsdf/float[@name='anisotropic']")
            assert abs(float(factor.get("value"))-strength)<1e-5
            frames.append(pixels(folder/"beauty.pfm",96,96))
        change=frames[1]-frames[0]
        assert np.mean(abs(change))>.001
        response.append(change)
    assert len(masks)==1 and not np.allclose(*response)
    print('Directional highlights changed under both lights with identical coverage')


def main(d):
    directional(d)
    src = d / 'probe.glb'
    subprocess.run([shutil.which("node"), "--input-type=module", "-e", scene, str(src)],
                   check=True, cwd=HERE.parents[1])
    sky = np.full((16,32,3), .06, dtype=np.float32)
    sky[3:7,8:15] = [3,2,1]
    save_linear(d/'sky.pfm', sky)
    settings = dict(clipIndex=-1, width=128, height=128)
    profile = dict(previewSamples=8,denoise=True,bloom=.08,lens=60,focus=1,aperture=.01,rotation=55)
    for tag,scatter in [('opaque',{}),('volume',{'wax':8})]:
        previews = []
        folder = d/tag
        r = render(src,folder,settings,16,45,'scalar_rgb',profile=dict(profile,scatter=scatter),
                   hdr=d/'sky.pfm',on_progress=lambda samples,p:previews.append((samples,digest(p))))
        assert previews==[(8,r["hashes"]["preview.png"])]
        assert r['environmentHash']==digest(d/'sky.pfm')
        assert r["batches"]==[dict(seed=0,samples=8,total=8),dict(seed=1,samples=8,total=16)]
        batches=[pixels(folder/f'pass{i}.pfm',128,128) for i in range(2)]
        assert not np.array_equal(*batches)
        assert np.allclose(pixels(folder/'beauty.pfm',128,128),np.mean(batches,axis=0))
        assert r['hashes']['raw.png']!=r['hashes']['beauty.png']
        xml=ET.parse(folder/'beauty.xml')
        assert xml.find("sensor").get("type")=="thinlens"
        assert xml.find("emitter[@type='envmap']") is not None
        assert bool(scatter)==(xml.find("shape/medium") is not None)
        with Image.open(folder/'mask.png') as img:
            box=img.getbbox()
            assert min(box)>0 and max(box)<128
    a,b=[pixels(d/tag/'beauty.pfm',128,128) for tag in ('opaque','volume')]
    print('Radiance difference', np.mean(abs(a-b)))
    assert np.mean(abs(a-b))>.001
    for invalid in ({"lens":-20},{"aperture":.1},{"denoise":1},{"scatter":{"wax":0}},
                    {"bloom":float("nan")},{"extra":True}):
        try:
            controls(invalid)
        except ValueError:
            continue
        raise AssertionError(invalid)
    for key in ("missing", "open"):
        model = src
        if key == "open":
            subprocess.run([shutil.which("node"), HERE/"cards.mjs"], check=True, cwd=d)
            model = d/"plain.glb"
        try:
            render(model,d/key,settings,4,30,"scalar_rgb",
                   profile={"scatter":{"ink" if key=="open" else "bad":2}})
        except RuntimeError as e:
            assert ("closed" if key=="open" else "Unknown scattering") in str(e)
            assert not (d/key).exists()
        else:
            raise AssertionError("Unqualified scattering surface")
    save_linear(d/"square.pfm", np.ones((8,8,3)))
    try:
        environment(d/"square.pfm", d/"out.pfm")
    except ValueError:
        pass
    else:
        raise AssertionError("Square map accepted")
    sample = np.random.default_rng(0).normal(.15,.025,(64,64,3)).astype("float32")
    sample[:,32:] += 1
    result = denoise(sample,64)
    assert result[:,:31].std() < sample[:,:31].std()*.6
    assert np.max(abs(result[:,31:33]-sample[:,31:33])) < .15
    assert np.min(result[:,32:]) > 1 and np.max(result[:,:32]) < .25
    assert bloom(sample,.4)[:,31].mean() > sample[:,31].mean()
    print("Progressive imaging, HDR, thin lens, scattering and negative controls passed")


with tempfile.TemporaryDirectory() as temp:
    main(Path(temp))
