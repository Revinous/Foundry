"""Measure a fresh local prediction process including its LiteRT children."""
import json
from pathlib import Path
import subprocess
import sys
import time
import psutil

def measure(args):
    start=time.perf_counter()
    peak=0
    worker=Path(__file__).with_name("gnm_predict.py")
    with subprocess.Popen([sys.executable,str(worker),*args]) as job:
        while job.poll() is None:
            try:
                proc=psutil.Process(job.pid)
                rss=sum(p.memory_info().rss for p in [proc]+proc.children(recursive=True))
                peak=max(peak,rss)
            except psutil.NoSuchProcess:
                pass
            time.sleep(.05)
        print(json.dumps(dict(wallSeconds=time.perf_counter()-start,
                              sampledTreePeakBytes=peak,exitCode=job.returncode)))
        return job.returncode

if __name__=="__main__":
    sys.exit(measure(sys.argv[1:]))
