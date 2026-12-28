"""Explicit local download for Foundry. No network use during evaluation."""
from pathlib import Path
import hashlib, argparse, tempfile, urllib.request, zipfile, shutil

REV = "69a73d4e70c0daacdb2af9e71cc8e52260868781"
ARCHIVE = "42b7f149c191358ca7953a3942091f83320c54cc85c29f465bae8da7a242b5ea"
GLR = "glr-v4/resolve/e7139c988ea7c1c6f0fc481fc0a5d7198f0f217a"
GMR = "gmr-v4/resolve/d035e2875e132e7b82924862c5e05974b041364c"
SPECS = {
    "gmr_head": (GMR,"2f5a27643cbf29a6d534668f2228aa8b86e2d701e61c9c78d19225025dad15e8","6ad55f8ce0404940b7ac1da758ec7a663f7b433de20f6d3146c41506ddf7e877"),
    "glr_head_small": (GLR,"6e3426d4e9d84eeef0fc6fd29b00ed01ce7ea57d7da85e729a00c16bf41102b2","3bc19356b095dd4973e9781c771eb0838787f7dc5c3e1544b56c7670d01cb174"),
    "glr_head_large": (GLR,"6e3426d4e9d84eeef0fc6fd29b00ed01ce7ea57d7da85e729a00c16bf41102b2","78a9d416fa61f290d0c1a22be8a60626e0b6ce4befab048b8f8ba0e5039459cc")
}
HEAD = "89bfb586614cf9baf7afbbe552877d6e96ea9d1877117fb8d01ebca0b0a2fc44"

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()

def fetch(url,path,expected):
    path.parent.mkdir(parents=True,exist_ok=True)
    if path.exists():
        if digest(path)!=expected:
            raise ValueError(f"Refusing to overwrite unexpected asset {path}")
        return
    print("Downloading",path.name,flush=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        download=Path(tmp)/"data"
        with urllib.request.urlopen(url,timeout=120) as response, download.open("xb") as f:
            shutil.copyfileobj(response,f,1024*1024)
        if digest(download)!=expected:
            raise ValueError(f"Checksum mismatch for {path}")
        download.rename(path)

def install(folder,large):
    prefix="https://huggingface.co/google/"
    fetch(prefix+"gnm-v4/resolve/main/v4_0/gnm_head.npz",folder/"gnm_head.npz",HEAD)
    fetch("https://codeload.github.com/google/GNM/zip/"+REV,folder/"source.zip",ARCHIVE)
    with zipfile.ZipFile(folder/"source.zip") as archive:
        for item in archive.infolist():
            name=item.filename.removeprefix("GNM-"+REV+"/")
            if item.is_dir() or not (name.startswith("gnm/") or name=="LICENSE"):
                continue
            dest=folder/name
            if not dest.resolve().is_relative_to(folder.resolve()):
                raise ValueError("Unexpected archive path")
            content=archive.read(item)
            if dest.exists():
                if dest.read_bytes()!=content:
                    raise ValueError("Different source already present: "+name)
            else:
                dest.parent.mkdir(parents=True,exist_ok=True)
                dest.write_bytes(content)
    for key in ("glr_head_large" if large else "glr_head_small","gmr_head"):
        repo,meta,model=SPECS[key]
        for name,expected in (("metadata.json",meta),("model.tflite",model)):
            fetch(prefix+repo+"/v4_0/tflite/"+key+"/"+name,folder/key/name,expected)

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder",type=Path)
    p.add_argument("--large",action="store_true",help="use full GLR instead of edge GLR")
    args=p.parse_args()
    install(args.folder,args.large)
