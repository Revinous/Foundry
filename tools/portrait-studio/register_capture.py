"""Offline registered portrait pipeline. Requires a new local output directory."""
import argparse
from pathlib import Path
import subprocess
import sys
import json
import hashlib


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("detector","template","light","grant","folder","output"):
        parser.add_argument(name,type=Path)
    parser.add_argument("--reserve",required=True,help="Camera stem withheld from both geometry and color")
    parser.add_argument("--scan",type=Path,help="Optional approved matching scan and 3D landmarks (.npz)")
    args=parser.parse_args()
    root=Path(__file__).resolve().parent
    images=sorted(args.folder.glob("*.jpg"))
    if not 4<=len(images)<=65:
        parser.error("Supply 4 to 65 simultaneous views of one subject with matching XMP files")
    grant=json.loads(args.grant.read_bytes())
    if args.scan or grant.get("scan"):
        if not args.scan or hashlib.sha256(args.scan.read_bytes()).hexdigest()!=grant.get("scan"):
            parser.error("Matching approved scan required")
    for file,key in [(args.template,"master"),(args.light,"probe")]:
        if hashlib.sha256(file.read_bytes()).hexdigest()!=grant[key]:
            parser.error("Wrong "+key)
    if not isinstance(grant.get("credit"),str) or not grant["credit"].strip():
        parser.error("Record the source and adaptation in the grant")
    args.output.mkdir(exist_ok=False)
    def run(tool,*params):
        program=sys.executable if tool.endswith(".py") else "node"
        subprocess.run([program,root/tool,*params],check=True)
    out=args.output
    rig=out/"rig.json"
    capture=out/"observations"
    fit=out/"fit.json"
    chart=out/"chart.png"
    frames=capture/"faces.json"
    run("rig_anchors.mjs",args.template,rig)
    if hashlib.sha256(args.detector.read_bytes()).hexdigest()!=json.loads(rig.read_bytes())["detector"]:
        parser.error("Detector does not match the template")
    run("observe_faces.py",args.detector,capture,*images)
    views=json.loads(frames.read_bytes())["frames"]
    held=[i for i,v in enumerate(views) if v["id"]==args.reserve]
    if len(held)!=1:
        parser.error("Reserved camera not usable. Do not substitute a training view")
    run("continuous.py",frames,rig,str(held[0]),fit,*([args.scan,args.detector] if args.scan else []))
    run("face_chart.py",frames,rig,fit,args.folder,chart)
    run("registered_fit.mjs",args.template,fit,chart,args.light,args.grant,out/"registered.fportrait")


if __name__=="__main__":
    main()
