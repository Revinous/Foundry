# Register a calibrated portrait

Use an authorized, simultaneous capture of one adult, a trusted registered
template in metres, its matching face detector, and the approved light and
control grant. Keep the working directory private. Its observations, image
coordinates and face geometry are sensitive. Review the grant and its credit
before processing. This tool does not download models or contact an SDK.

Run from this directory with Node and the Foundry dependencies installed.
The qualification used Python 3.12, MediaPipe 1.5.0, OpenCV 5.1.0, NumPy
2.5.5, SciPy 1.18.1, Pillow and defusedxml.

```sh
python register_capture.py face.task master.json studio.rgbe grant.json capture new-study --reserve A06
python -m unittest discover -s . -p test_continuous.py
```

Supply 4–65 camera JPEGs with matching locked Brown3 XMPs, one camera per
stem. Choose the test camera before fitting. The grant must pin the starting
master and probe with SHA-256 and specify credit, defaults and allowed
controls. The template provides the original mesh and calibrated frontal
landmark convention. A random OBJ is insufficient.

Open new-study/registered.fportrait in Portrait studio. Keep fit.json,
observations and the chart receipt alongside it for local diagnosis.
Every run needs a fresh directory. If a stage fails, retain the evidence
and diagnose missing views, inadequate parallax, tracking errors or topology
instead of changing the reserved camera to obtain a better score.

The automatic fit uses 2D detector output and calibrated rays. Every fifth
landmark is excluded from fitting. A separate camera is excluded from
geometry and color. The projected RGB chart estimates skin under occluding
hair and around the eyelids. It is unsuitable as measured reflectance.
Eyes, hair, ears, oral contacts, neck and hidden surfaces depend on the rig.
An improved projection is insufficient to validate the subject's anatomy.
Check against independent geometry and inspect the portrait in motion,
in profile and under changed lighting before accepting it.

## Optional matching surface

For a licensed scan of the same subject and pose, supply a local NPZ using
`--scan matched.npz` and pin its SHA-256 in the grant's `scan` field.
Only consume vetted local files. Prepare the following numeric arrays from
the capture provider or an aligned RGB and depth observation.

* `points` contains finite XYZ samples in the scan frame.
* For automatic landmarks, provide `rgb` as an H×W×3 byte array in RGB
  order and `xyz` as a matching floating-point H×W×3 array of positions
  in the scan frame. Encode missing coordinates as NaN. The detector uses
  the registered color frame, never predicted depth. Zero vectors are missing.
* Alternatively, `landmarks` contains 478 corresponding XYZ positions in that frame, in the
  same detector convention. Mark missing depth with NaN. Exclude the reserved
  photo from preparation. A missing point must never be encoded as zero depth.
* `capture` is the SHA-256 of observations/faces.json and `hold` is the
  zero-based reserved frame index. These link the supplied scan to the
  approved acquisition. They cannot establish consent or identity.

The tool estimates the scan similarity transform using non-test correspondences,
then constrains the registered head to local surface planes in supported
regions. Every fifth scan point is excluded from plane fitting. Both median
and 90th-percentile nearest-point distance must improve on the excluded set.
This is a consistency check within the same acquisition. Its distances include
sampling error. Neither this check nor photographic review establishes identity.
The CLI currently requires prepared scan data. The optional scan is not a
general OBJ loader. Missing or mismatched required evidence fails closed.

## Reproducible Windows worker entry points

Run node stage_capture.mjs PATH_TO_WEB_BUILD_TOOLING NEW_STAGING_FOLDER from this directory to bundle the worker code. The web tooling path supplies esbuild. Foundry supplies the worker dependencies. Staging does not copy account data, photographs, templates, scanners, grants, interpreters or credentials. For the qualified Windows layout add a vetted Node executable at the root and an isolated Python 3.12 runtime in python with its own dependencies and the trusted parent directory in python312._pth. Install the approved detector, template and probe as described in README.md. Verify their licenses, access permissions and hashes before provisioning. The local staging command is for trusted development and qualification.

The host calls python/python.exe in isolated mode on register_capture.py. Keep the separate wrapper names for the two Node entries. This prevents library CLI guards inside the bundle from opening an unrelated default input. Compare rig and registered asset hashes on a known capture before replacing a runtime.
