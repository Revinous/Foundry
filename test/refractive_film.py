"""Test the actual bridge BSDF, plus deterministic mock GPU failures."""
import sys
from pathlib import Path
import tempfile
from unittest import TestCase, main, mock
from xml.etree import ElementTree as ET
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"/"offline"))
import bridge, film_tiles, imaging
from render import pixels


class NativeFilm(TestCase):
    def test_both_interfaces_follow_snell_and_fresnel(self):
        import mitsuba as mi
        mi.set_variant("scalar_rgb")
        for role, outside, inside in (("cornea",1.000277,1.376),("aqueous",1.376,1.336)):
            elem=ET.Element("shape")
            with mock.patch.object(bridge,"UsdShade") as usd:
                usd.MaterialBindingAPI().ComputeBoundMaterial.return_value=(mock.MagicMock(),None)
                bridge.finish(elem,None,0,None,role)
            elem[0].set("version","3.0.0")
            bsdf=mi.load_string(ET.tostring(elem[0],encoding="unicode"))
            si=mi.SurfaceInteraction3f()
            ctx=mi.BSDFContext()
            si.wi=[.6,0,.8]
            sample,_=bsdf.sample(ctx,si,.95,[0,0])
            self.assertLess(sample.wo.z,0)
            self.assertAlmostEqual(sample.wo.x,-.6*outside/inside,places=5)
            si.wi=[0,0,1]
            sample,_=bsdf.sample(ctx,si,0,[0,0])
            self.assertAlmostEqual(sample.pdf,((outside-inside)/(outside+inside))**2,places=6)

    def test_retry_preserves_sensor_and_crop_coordinates(self):
        with tempfile.TemporaryDirectory() as d:
            work=Path(d)
            (work/"beauty.xml").write_text('<scene><sensor><sampler><integer name="seed" value="4"/></sampler>'
                '<film><integer name="width" value="3840"/><integer name="height" value="2160"/>'
                '<integer name="crop_offset_x" value="383"/></film></sensor></scene>')
            calls=[]
            def step(*args):
                data=ET.parse(work/"tile.xml")
                fields={n.get("name"):int(n.get("value")) for n in data.findall("sensor/film/integer")}
                self.assertEqual((fields["width"],fields["height"]),(3840,2160))
                calls.append(fields)
                if len(calls)==1:
                    raise RuntimeError("CUDA_ERROR_ILLEGAL_ADDRESS")
                x,y,w,h=[fields["crop_"+name] for name in ("offset_x","offset_y","width","height")]
                yy,xx=np.indices((h,w))
                imaging.save_linear(work/"tile.pfm",np.stack([xx+x,yy+y,xx*0+1],axis=2).astype("f"))
                (work/"tile.log").write_bytes(b"test")
            def run(fn):
                return film_tiles.trace(work,"beauty",(205,43),48,fn,"test","cuda_ad_rgb",
                                        pixels,imaging.save_linear,4,(383,109))
            a,rec=run(step)
            y,x=np.indices((43,205))
            np.testing.assert_array_equal(a[:,:,0],x+383)
            np.testing.assert_array_equal(a[:,:,1],y+109)
            self.assertEqual(len(rec["recovered"]),1)
            self.assertEqual(len(set(t["seed"] for t in rec["crops"])),2)
            (work/"beauty.pfm").unlink()
            for message in ("other failure","CUDA_ERROR_ILLEGAL_ADDRESS"):
                with self.assertRaises(RuntimeError):
                    run(mock.Mock(side_effect=RuntimeError(message)))
                self.assertFalse((work/"beauty.pfm").exists())


if __name__=="__main__":
    main()
