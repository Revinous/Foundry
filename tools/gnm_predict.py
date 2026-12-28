"""Local-only GNM prediction worker. Run with the private Python environment."""
import argparse
import json
import multiprocessing as mp
import os
from pathlib import Path
import sys
import time
from gnm_download import digest, HEAD, SPECS

def run_model(path, pipe):
    # Isolate the memory-mapped interpreter. Only exchange arrays over a
    # private parent/child pipe. No user-supplied serialized objects.
    import psutil
    from ai_edge_litert.interpreter import Interpreter, OpResolverType
    runtime=Interpreter(model_path=str(path),num_threads=3,
        experimental_op_resolver_type=OpResolverType.AUTO if os.getenv("FOUNDRY_GNM_ACCEL")=="1" else OpResolverType.BUILTIN_WITHOUT_DEFAULT_DELEGATES)
    runners={k:runtime.get_signature_runner(k) for k in runtime.get_signature_list()}
    def spec(items):
        return {k:(tuple(int(n) if n>=0 else None for n in v['shape_signature']),v['dtype']) for k,v in items.items()}
    pipe.send({key:(spec(r.get_input_details()),spec(r.get_output_details())) for key,r in runners.items()})
    while True:
        msg=pipe.recv()
        if msg is None:
            proc=psutil.Process()
            mem=proc.memory_info()
            pipe.send(dict(peak=getattr(mem,"peak_wset",mem.rss),cpu=sum(proc.cpu_times()[:2])))
            return
        key,inputs=msg
        pipe.send(runners[key](**inputs))

class MappedBackend:
    @classmethod
    def from_path(cls,path,*,options=None):
        from gnm.prediction.predictors.backends.base import ArraySpec
        path=Path(str(path))
        if path.is_dir():
            path=path/"model.tflite"
        if path.name!="model.tflite" or digest(path)!=SPECS[path.parent.name][2]:
            raise ValueError("Unverified checkpoint")
        obj=cls()
        ctx=mp.get_context("spawn")
        obj.pipe,child=ctx.Pipe()
        obj.worker=ctx.Process(target=run_model,args=(path,child),daemon=True)
        obj.worker.start()
        child.close()
        obj.specs={name:[{k:ArraySpec(shape=s,dtype=d) for k,(s,d) in side.items()} for side in sides]
                   for name,sides in obj.pipe.recv().items()}
        return obj
    @property
    def signature_names(self):
        return tuple(self.specs)
    def get_input_spec(self,*,signature):
        return self.specs[signature][0]
    def get_output_spec(self,*,signature):
        return self.specs[signature][1]
    def __call__(self,inputs,*,signature):
        self.pipe.send((signature,inputs))
        return self.pipe.recv()
    def close(self):
        self.pipe.send(None)
        report=self.pipe.recv()
        self.worker.join()
        self.pipe.close()
        return report

def predict(folder,image,large):
    started=time.perf_counter()
    start=started
    stats={}
    def mark(name,**fields):
        nonlocal start
        stats[name]=dict(seconds=time.perf_counter()-start,**fields)
        print(name,stats[name],flush=True)
        start=time.perf_counter()

    sys.path.insert(0,str(folder))
    import numpy as np
    import psutil
    from gnm.prediction import gnm_loader
    from gnm.prediction.fitter import collection,first_order_fitter,forward,parameters,sample_data_loader
    from gnm.prediction.fitter.losses import face_losses
    from gnm.prediction.fitter.processors import box, gmr as seed, intrinsics, landmark_weights, landmarks as dense, pnp_initializer
    from gnm.prediction.fitter.scenarios import collection_builder,presets,scenario
    from gnm.prediction.predictors import gmr,landmarks
    from gnm.prediction.predictors.detectors import iterative_detector
    from gnm.shape import gnm_numpy,gnm_jax
    def values(params):
        return {k:np.asarray(getattr(params.gnm,k).value).reshape(-1).tolist()
                for k in ("identity","expression","rotations","translation")}
    glr="glr_head_large" if large else "glr_head_small"
    for key in [glr,"gmr_head"]:
        if digest(folder/key/"metadata.json")!=SPECS[key][1]:
            raise ValueError("Unverified model metadata")
    if digest(folder/"gnm_head.npz")!=HEAD:
        raise ValueError("Expected Google GNM v4.0 head")
    head=gnm_numpy.GNM.from_custom_file(str(folder/"gnm_head.npz"))
    gnm_loader.register_fitter_vertex_groups(head)
    image=image.resolve(strict=True)
    if not image.is_file() or image.suffix.lower() not in (".png",".jpg",".jpeg"):
        raise ValueError("Expected one local image")
    source=digest(image)
    sample=sample_data_loader.load_sample(str(image))
    if sample.scenario!=scenario.Scenario.SINGLE_PERSON_IMAGE:
        raise ValueError("Single-person still required")
    builder=collection_builder.CollectionBuilder.from_scenario(sample.scenario,gnm_np=head,image_processor=sample.image_processor)
    obs,params=collection.Collection(),parameters.FittingParameters()
    def process(*steps):
        nonlocal obs,params
        for step in steps:
            obs,params=step.process(obs,params)
    mark("prepare")
    landmark=landmarks.LandmarkModel.from_custom_dir(str(folder/glr),backend_cls=MappedBackend)
    try:
        detector=iterative_detector.IterativeDetector(model=landmark)
        process(builder.processors[0],box.IndependentImageBoxProcessor(detector=detector),
                dense.DenseLandmarksProcessor(model=landmark,refinement_steps=0),
                *builder.processors[1:],landmark_weights.OutOfFrameWeightsProcessor(),
                intrinsics.IntrinsicsFromImageSizeProcessor())
    finally:
        mark(glr,**landmark.backend.close())
    mesh=gmr.GMRModel.from_custom_dir(str(folder/"gmr_head"),backend_cls=MappedBackend,
                                    signature="inference_with_camera_to_image")
    try:
        process(seed.GMRProcessor(model=mesh,gnm_np=head))
        initial=values(params)
    finally:
        mark("gmr_head",**mesh.backend.close())
    jhead=gnm_jax.GNM.from_gnm(head)
    fitter=first_order_fitter.FirstOrderFitter(stages=presets.single_image_preset(),
        forward_fn=lambda parameters,collection:forward.landmark_fitting_forward(
            gnm_jnp=jhead,parameters=parameters,collection=collection),
        losses=face_losses.build_face_loss(gnm_np=head),verbose=False)
    process(pnp_initializer.GNMPnPInitializer(gnm_np=head),fitter)
    fitted=values(params)
    mark("fit")
    proc=psutil.Process()
    mem=proc.memory_info()
    if digest(image)!=source:
        raise ValueError("Source changed")
    return dict(version=1,provider="google-gnm-v4",head=HEAD,source=source,landmark=glr,
                stages=stats,seconds=time.perf_counter()-started,parentPeak=getattr(mem,"peak_wset",mem.rss),
                parentCpu=sum(proc.cpu_times()[:2]),initial=initial,fitted=fitted)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder",type=Path)
    parser.add_argument("image",type=Path)
    parser.add_argument("result",type=Path)
    parser.add_argument("--large",action="store_true")
    args=parser.parse_args()
    if args.result.exists():
        parser.error("Select a new output file")
    result=predict(args.folder.resolve(),args.image,args.large)
    with args.result.open("x",encoding="utf-8") as out:
        out.write(json.dumps(result,allow_nan=False))
