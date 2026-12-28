import unittest
from calibrated import calibration, triangulate, np
from defusedxml.common import DefusedXmlException

XML = b"""<root><Description DistortionModel="brown3" CalibrationPrior="exact"
PosePrior="locked" Coordinates="absolute" Skew="0" AspectRatio="1"
PrincipalPointU="0" PrincipalPointV="0" FocalLength35mm="36">
<Rotation>1 0 0 0 1 0 0 0 1</Rotation>
<Position>0 0 0</Position>
<DistortionCoeficients>0 0 0 0 0 0</DistortionCoeficients></Description></root>"""


class TestRig(unittest.TestCase):
    def test_reject_unlocked_and_reflected(self):
        for invalid in [XML.replace(b"locked",b"unknown"), XML.replace(b"brown3",b"unknown"),
                        XML.replace(b"0 0 1</Rotation",b"0 0 -1</Rotation"),
                        XML.replace(b"0 0 0</Position", b"nan 0 0</Position")]:
            with self.assertRaises(ValueError):
                calibration(invalid,500,300)
        with self.assertRaises(DefusedXmlException):
            calibration(b'<!DOCTYPE test [<!ENTITY bad "bad">]>'+XML,500,300)

    def test_third_camera_cannot_move_point(self):
        cam,_=calibration(XML,500,300)
        cams=[dict(cam,eye=[x,0,0]) for x in [-.1,.1,.2]]
        points=np.array([[[275.,150.]],[[225.,150.]],[[200.,150.]]])
        a,_=triangulate(cams,points)
        np.testing.assert_allclose(a[0]["xyz"],[0,0,2],atol=1e-9)
        points[2,0,0]+=.5
        b,_=triangulate(cams,points)
        self.assertEqual(a[0]["xyz"],b[0]["xyz"])
        points[2,0,0]+=1
        self.assertEqual(triangulate(cams,points),([],1))
        self.assertEqual(triangulate([cam]*3,points)[0],[])


    def test_angular_width(self):
        from fit_lobe import fit
        c=np.array([.71,.85,.95,.99])[:,None,None]*np.ones((4,2,2))
        truth=np.array([[.34,.49],[.68,.81]])
        y=.005/(1+(truth**4-1)*c**2)**2
        recovered,_=fit(c,y,.001)
        np.testing.assert_allclose(recovered,truth)
        y[1,0,0]=0
        y[0,1,1]*=12
        c[:,0,1]=.95
        rejected,_=fit(c,y,.001)
        self.assertEqual(np.count_nonzero(rejected),1)
        with self.assertRaises(ValueError):
            fit(c[:2],y[:2],.1)


if __name__=="__main__":
    unittest.main()
