"""Connect only adjacent, consistent samples. No inferred back of head."""
from calibrated import Path, sys, json, digest, require, np


def connected(points, step=5):
    grid = {tuple(p["pixels"][0]):i for i,p in enumerate(points)}
    require(len(grid)==len(points),"ambiguous projection")
    xyz = np.array([p["xyz"] for p in points])
    faces=[]
    for (x,y),i in grid.items():
        right=grid.get((x+step,y))
        down=grid.get((x,y+step))
        far=grid.get((x+step,y+step))
        for ids in [(i,down,right),(right,down,far)]:
            if None in ids:
                continue
            tri=xyz[list(ids)]
            edges=np.roll(tri,1,axis=0)-tri
            lengths=np.linalg.norm(edges,axis=1)
            area=np.linalg.norm(np.cross(edges[0],edges[1]))
            if area>0 and area>np.max(lengths)**2*.12 and np.max(lengths)<3*np.min(lengths):
                faces.append(ids)
    return faces


def main(folder):
    record=json.loads((folder/"dense.json").read_bytes())
    require(record["source"]==digest((folder/"capture.json").read_bytes()),"different camera set")
    points=record["landmarks"]
    faces=connected(points,record.get("stride",5))
    require(faces,"no contiguous coverage")
    with (folder/"observed.obj").open("x") as f:
        print("# Observed partial surface, source rig units",file=f)
        for point in points:
            print("v",*point["xyz"],file=f)
        for ids in faces:
            print("f",*[i+1 for i in ids],file=f)
    print(len(points),"points",len(faces),"faces",len({i for ids in faces for i in ids}),"connected vertices")


if __name__=="__main__":
    main(Path(sys.argv[1]))
