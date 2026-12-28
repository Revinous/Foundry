"""Small deterministic camera tests. No images, network or detector required."""
import unittest
from continuous import np, projection, rays, weights, solve, align, register_scan, check_scan
from face_chart import separate_groom


def fixture():
    pts=np.random.default_rng(42).normal(size=(478,3))*.02
    pts[[468,473]]=[[-.032,0,0],[.032,0,0]]
    frames=[]
    for i in range(5):
        camera=dict(fx=1800,fy=1800,cx=720,cy=600,eye=[.15*(i-2),0,-1],
                    right=[1,0,0],down=[0,1,0],forward=[0,0,1])
        p=projection(camera)
        h=pts@p[:,:3].T+p[:,3]
        frames.append(dict(image=str(i),camera=camera,xy=h[:,:2]/h[:,2:]))
    return pts,frames


class Registration(unittest.TestCase):
    def test_lift_ignores_missing_depth(self):
        from scan_observation import lift_pixels
        xyz=np.ones((12,16,3))
        xyz[3,2]=[1,2,3]
        xyz[4,5]=0
        xy=np.tile([2.,3.],(478,1))
        xy[0]=[5,4]
        marks=lift_pixels(xy,xyz)
        self.assertTrue(np.isnan(marks[0]).all())
        np.testing.assert_array_equal(marks[1],[1,2,3])
        with self.assertRaisesRegex(ValueError,"insufficient"):
            lift_pixels(xy,xyz*0)
        with self.assertRaisesRegex(ValueError,"outside"):
            lift_pixels(xy+20,xyz)

    def test_scan_pose_and_binding(self):
        pts,frames=fixture()
        v=np.vstack((pts,pts+.001))
        scan=dict(capture='a',hold=0,points=v*2+1,landmarks=pts*2+1)
        train,test=register_scan(scan,frames,0,'a')
        np.testing.assert_allclose(test,v[::5],atol=1e-9)
        self.assertEqual(len(train)+len(test),len(v))
        with self.assertRaisesRegex(ValueError,'binding'):
            register_scan(scan,frames,1,'a')
        with self.assertRaisesRegex(ValueError,'binding'):
            register_scan(scan,frames,0,'b')
        scan['landmarks'][:]=np.nan
        with self.assertRaisesRegex(ValueError,'insufficient'):
            register_scan(scan,frames,0,'a')

    def test_reject_3d_regression(self):
        pts,_=fixture()
        pts[:,2]=.08
        improved=check_scan(pts+.001,pts,pts,np.eye(3),np.zeros(3))
        self.assertEqual(improved['after'],[0,0])
        with self.assertRaisesRegex(ValueError,'regressed'):
            check_scan(pts,pts+.001,pts,np.eye(3),np.zeros(3))

    def test_reserved_observations_never_change_fit(self):
        from scipy.spatial import Delaunay
        pts,frames=fixture()
        pts[:,2]=.08-pts[:,0]**2*3
        observed=pts.copy()
        observed[:,2]+=.004*np.exp(-np.sum(pts[:,:2]**2,1)/.00017)
        for f in frames:
            p=projection(f['camera'])
            h=observed@p[:,:3].T+p[:,3]
            f['xy']=h[:,:2]/h[:,2:]
            f['id']=f['image']
        tri=Delaunay(pts[:468,:2]).simplices
        rig=dict(positions=pts[:468],indices=tri,hits=[
            dict(id=i,i=i,j=i,k=i,a=1,b=0) for i in range(468)])
        a=solve(rig,frames,3)
        frames[3]['xy']+=60
        for f in frames:
            f['xy'][2:468:5]+=5
        b=solve(rig,frames,3)
        for old,new in zip(a[:3],b[:3]):
            np.testing.assert_allclose(old,new,atol=1e-10)
        self.assertGreater(b[3]['after']['medianPx'],a[3]['after']['medianPx'])

    def test_subpixel_fit(self):
        pts,frames=fixture()
        recovered,residual=rays(frames)
        np.testing.assert_allclose(recovered,pts,atol=1e-9)
        self.assertLess(max(residual),1e-9)

    def test_bad_observation(self):
        pts,frames=fixture()
        frames[2]['xy'][17]+=180
        recovered,_=rays(frames)
        self.assertLess(np.linalg.norm(recovered[17]-pts[17]),.001)

    def test_duplicate_or_degenerate(self):
        pts,frames=fixture()
        with self.assertRaisesRegex(ValueError,'duplicate'):
            solve({},frames+[frames[0]],1)
        with self.assertRaisesRegex(ValueError,'parallax'):
            rays([frames[0]]*4)
        with self.assertRaisesRegex(ValueError,'collapsed'):
            align(pts,pts*0)

    def test_separate_patch_rejected(self):
        with self.assertRaisesRegex(ValueError,'disconnected'):
            weights(np.zeros((6,3)),np.array([[0,1,2],[3,4,5]]))

    def test_projected_lash_does_not_duplicate_or_bleed(self):
        atlas=np.full((180,400,3),180.,dtype=float)
        points=np.zeros((478,2))
        points[[33,133,145,263,362,374]]=[[50,60],[150,60],[100,70],
                                           [350,60],[250,60],[300,70]]
        atlas[80:100,95:99]=10
        atlas[10:15,95:99]=10
        clean=separate_groom(atlas,points)
        self.assertGreater(clean[88,97,0],85)
        self.assertEqual(clean[12,97,0],10)
        self.assertEqual(clean[88,297,0],180)
        with self.assertRaisesRegex(ValueError,'collapsed'):
            separate_groom(clean,points*0)
