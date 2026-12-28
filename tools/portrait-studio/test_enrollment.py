import json
from pathlib import Path
import tempfile
import unittest
import numpy as np
from enroll_capture import digest, enroll
from face_chart import separate_skin


class Enrollment(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = b = Path(tmp.name).resolve()
        for n in ("master.json", "studio.rgbe", "scan.npz"):
            (b / n).write_bytes(n.encode())
        self.grant = b / "grant.json"
        self.grant.write_text(json.dumps(dict(credit="fixture", master=digest(b / "master.json"),
            probe=digest(b / "studio.rgbe"), scan=digest(b / "scan.npz"))))
        for i in range(4):
            (b / f"C{i}.jpg").write_bytes(bytes([i]))
            (b / f"C{i}.xmp").write_bytes(bytes([i]))
        (b / "orphan.xmp").touch()

    def run_enrollment(self):
        return enroll(self.base, self.base, self.grant, "C0", self.base / "scan.npz")

    def test_pairs_only_and_no_overwrite(self):
        key = self.run_enrollment()
        manifest = self.base / "captures" / key / "capture.json"
        self.assertEqual(digest(manifest), key)
        self.assertEqual(len(json.loads(manifest.read_bytes())["files"]), 8)
        self.assertFalse((manifest.parent / "images/orphan.xmp").exists())
        with self.assertRaises(ValueError):
            self.run_enrollment()

    def test_missing_camera(self):
        (self.base / "C1.xmp").unlink()
        with self.assertRaises(ValueError):
            self.run_enrollment()

    def test_wrong_scan(self):
        (self.base / "scan.npz").write_bytes(b"stale")
        with self.assertRaises(ValueError):
            self.run_enrollment()

    def test_lip_and_cheek_cleanup(self):
        controls = np.zeros((468,2))
        ring = [61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146]
        theta = np.arange(20) * np.pi / 10
        controls[ring] = np.stack([150-50*np.cos(theta),150-15*np.sin(theta)],1)
        img = np.full((240,300,3), 150, dtype=np.float32)
        img[150,95,2] = 210
        img[150,150] = 45
        img[65:110,65] = 30
        result = separate_skin(img, controls)
        self.assertLess(result[150,95,2], 200)
        self.assertGreater(result[80,65,0], 120)
        self.assertEqual(result[150,150,0],45)
