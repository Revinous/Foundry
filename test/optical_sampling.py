"""Run with the offline interpreter. Only the native retest launches a tracer."""
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "offline"))
import numpy as np
from film import optical_region, filter_frame


class OpticalSampling(unittest.TestCase):
    def setUp(self):
        self.part = dict(matrix=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], prototype=0)
        self.data = dict(world=dict(opticalSampling=True), camera=dict(
            width=800, height=450, eye=[0,0,1], center=[0,0,0], radius=.45),
            optics=dict(focus=1, lens=48, aperture=0), seed=2, roles=["thinOptics"],
            prototypes=[dict(positions=[-.01, 0, 0, .01, .02, 0])], parts=[self.part])

    def test_sample_transform_and_deformation_follow_lens(self):
        box = optical_region(self.data,128)
        self.assertEqual([box[k] for k in ("x","y","width","height")], [386,202,28,28])
        self.assertNotEqual(box["seed"], self.data["seed"])
        self.part["matrix"][12] = .1
        self.assertEqual(optical_region(self.data,128)["x"], 476)
        self.part["positions"] = [0,0,0, .2,.1,0]
        box = optical_region(self.data,128)
        self.assertEqual(box["x"], 485)
        self.assertLessEqual(box["samples"]*box["width"]*box["height"], 800*450*128/3)
        self.assertGreater(box["samples"], 0)

    def test_single_specular_impulse_and_supported_reflection(self):
        image = np.full((21,21,3),.2, dtype=np.float32)
        image[3,3] = .27
        image[11:15,11:15] = .95
        clean = filter_frame(image,128,concentrated=True)
        self.assertAlmostEqual(float(clean[3,3,0]),.2,places=4)
        self.assertGreater(clean[12,12,0],.89)

    def test_skip_preview_disabled_offscreen_oversize_and_non_optical(self):
        self.assertIsNone(optical_region(self.data,16))
        for delta in [dict(world={}),dict(roles=["skin"])]:
            self.assertIsNone(optical_region({**self.data, **delta},128))
        for positions in [[1,1,0], [0,0,2], [-1,-1,0, 1,1,0]]:
            self.part["positions"] = positions
            self.assertIsNone(optical_region(self.data,128))


if __name__ == "__main__":
    unittest.main()
