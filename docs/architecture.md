# From a fixed viewpoint to a map selection

## What runs today

The static site and single HTML build use the same shader, camera and archived fields. No backend, account or scheduled data transfer is required. The only GitHub workflow checks the code and builds the file.

The browser combines regional terrain, a fine summit patch, texture noise and hourly weather. For each hour the packer resamples 80 native levels onto a 64 × 64 × 121 volume. Each voxel contains two logarithmically encoded bytes for weighted cloud liquid plus ice and for airborne snow. Six 64 × 64 half-precision surface planes follow. The surface data support snow shading with elevation, snow cover and snow water equivalent. Animated nearby flakes are a separate visual cue. The compressed arrays are rendering inputs and cannot reconstruct the original model fields.

## Weather Explorer integration

A Local View tab could pass the selected coordinates and valid time to a separately hosted viewer. This keeps WebGPU, model-specific processing and release testing independent. A working link on the local server is

[Zermatt at 16:00 CET](http://127.0.0.1:18746/?lat=46.0195&lon=7.7484&model=icon-ch1&run=2026-12-13T00:00:00Z&time=2026-12-13T15:00:00Z&bearing=235.3767&pitch=14.324&fov=43)

Coordinates are decimal degrees. Bearing is clockwise from north. Pitch and field of view are degrees. Run and valid time are UTC. The archive rejects unsupported coordinates, runs and hours. A future provider should resolve an automatic selection to an explicit run before sharing or starting playback. Hold that run and camera fixed across the sequence. Mark missing hours and distinguish any interpolated frames from forecast samples.

## Proposed on-demand path

1. Serve the app from GitHub Pages. A regional provider describes coverage, available runs, valid times, grid transforms and credits. Fetch and cache terrain independently of forecast runs. Select terrain resolution by distance and screen detail.
2. Resolve a complete run on first request. Fetch nearby tiles for the selected hour. Turning the camera reuses the volume. Load adjacent hours as needed with a bounded browser cache.
3. A Cloudflare Worker reads an immutable key such as `/v1/icon-ch1/2026121300/08/2608-1088.bin`. The last pair is the southwest corner in Swiss LV95 kilometres on a 16 km grid. Nearby cameras share tiles. R2 stores only requested output with a retention policy.
4. On a miss, a private compute service would decode GRIB, regrid and pack the requested fields. Benchmark Python and ecCodes in a container before choosing hosting. Group overlapping requests and cache source indexes by asset version. Do not accept user-supplied upstream URLs.

Only the **cache interface** in `worker/index.mjs` exists today. Its tests use mocks. It expects an R2 binding named TILES and returns 503 on a miss without a PACKER service. The static demo never calls it. Before deployment, implement the packer and tile assembly, check active runs, enforce request and spending limits, coalesce concurrent misses and test seams, latency and memory on mobile. No cloud resources are provisioned by this repository.

## Grindelwald extraction experiment

At 46.624° N, 8.041° E the step 07 test selected 5,025 grid cells per level. Against local reference files, the slices matched full ecCodes decodes for QC, QI and QS. Constant levels need no payload range.

| Field | Ranges | Bytes |
| --- | ---: | ---: |
| Cloud liquid | 54 | 2,957,796 |
| Cloud ice | 80 | 4,381,920 |
| Snow | 80 | 4,381,920 |
| Total | 214 | 11,721,636 |

The full three files totalled 491,383,200 bytes. Three live level-60 range responses also matched. This measures a subset of the input, excluding metadata, constants, surface fields and terrain. The probe used local files to locate offsets. A complete cold request still needs a remote index strategy and a comparison of batched ranges against full downloads. This test did not render Grindelwald.

## Research tools

Install `tools/requirements.txt` in a virtual environment. The reference GRIB files are external and may expire at the provider. To check local reference files run `python tools/probe.py INPUT_DIRECTORY`. Add `--level 60 --live` only while the matching source assets remain available.

To reproduce the Zermatt hourly volumes, place horizontal_constants_icon-ch1-eps.grib2 and vertical_constants_icon-ch1-eps.grib2 in the input directory. For steps 07 through 17 include QC07.grb, QI07.grb, QS07.grb, TQC07, TQI07, TQS07, SNOWC07 and W_SNOW07 with the corresponding two-digit suffix for each step. Use the archived control run. From an empty child directory run grid.py, snowline.py and pack_icon.py in order using their absolute paths. Compare decompressed site/h0.gz through site/h10.gz with web/examples/zermatt. Terrain, noise and village readouts are supplied separately in the example. These scripts assume the original grid, camera and file layout.
