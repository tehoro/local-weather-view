# Local Weather View architecture

## Hosted viewer

The selector opens a URL with the model, forecast run, step, location and camera. The inline bootstrap in `pages/boot.js` can offer Retry even when the versioned `pages/view.js` fails to load. `tools/pages.mjs` assembles the distribution and versions its module graph. Register each new module in both its copy list and its version list.

- The field Worker serves the published model packs. The browser keeps a moving window of decoded weather and reuses recent data on a reverse scrub. Read [forecast publication](forecast-fields.md) before changing the format.
- `web/app.js` owns camera state, forecast transitions, render scheduling and capture. `web/adaptive.mjs` handles motion quality and optional GPU timing. `web/precipitation.mjs` draws the separate rain and snow layer and can also draw into a movie frame. The standalone build in `tools/build.mjs` embeds these modules.
- `web/ray.wgsl` is the source for four generated shaders. `tools/cloud-preview.mjs` adds the motion passes. Hosted builds add the night sky and lights, then optionally cache terrain intersections and normals for a stationary camera. Weather and lighting continue to update. The finder uses `pages/optics.mjs`. Its shared values are checked against the shader at build time.
- `pages/buildings.js` streams tiles and builds ordinary meshes. `pages/landmark-meshes.js` contains the procedural landmark geometry. Check geometry counts before changing material codes.
- `web/movie.js` owns the recording controls. High quality capture overlaps GPU readback with rendering and preserves presentation order. Keep the forecast clock independent of actual encoding speed.
- A lost graphics device can trigger one reload per 90 seconds for an active hosted view. A blocked session store, active flight, capture or pending download leaves the user in control.

## Release checks

CI runs a network-independent browser test on built files. It simulates a missing startup module, taps Retry and checks all four assembled shader sources. It does not compile GPU code. Run `npm run verify:release` on a WebGPU Mac with Chrome and current forecasts for the additional live rendering, controls and snapshot checks. Set `LWV_SITE_DIR` to a staging directory seeded with the Pages assets. Verify a representative high quality movie separately. Keep private tests outside the published directory.

## Historical design notes


## Original prototype

For the current deployment see the [project overview](../README.md) and [forecast publication notes](forecast-fields.md). The on-demand proposal below describes an earlier experiment.

See [the map selector](selector.md) for the deployed site. Current forecasts come from the hosted publishers and the forecast Worker. The site shares the WebGPU renderer with the standalone files. The original fixed-view experiments and proposed cloud service are described below.

The browser combines regional terrain, a fine summit patch, texture noise and hourly weather. For each hour the packer resamples 80 native levels onto a 64 × 64 × 121 volume. Each voxel contains two logarithmically encoded bytes for weighted cloud liquid plus ice and for airborne snow. Six 64 × 64 half-precision surface planes follow. The surface data support snow shading with elevation, snow cover and snow water equivalent. Animated nearby flakes are a separate visual cue. The compressed arrays are rendering inputs and cannot reconstruct the original model fields.

## Weather Explorer integration

A Local View tab could pass the selected coordinates and valid time to a separately hosted viewer. This keeps WebGPU, model-specific processing and release testing independent. A working link on the local server is

[Zermatt at 16:00 CET](http://127.0.0.1:18746/?lat=46.0195&lon=7.7484&model=icon-ch1&run=2026-12-13T00:00:00Z&time=2026-12-13T15:00:00Z&bearing=235.3767&pitch=14.324&fov=43)

Coordinates are decimal degrees. Bearing is clockwise from north. Pitch and field of view are degrees. Run and valid time are UTC. The original Zermatt file rejects unsupported coordinates, runs and hours. A future provider should resolve an automatic selection to an explicit run before sharing or starting playback. Hold that run and camera fixed across the sequence. Mark missing hours and distinguish any interpolated frames from forecast samples.

## Proposed on-demand path

1. Serve the app from GitHub Pages. A regional provider describes coverage, available runs, valid times, grid transforms and credits. Fetch and cache terrain independently of forecast runs. Select terrain resolution by distance and screen detail.
2. Resolve a complete run on first request. Fetch nearby tiles for the selected hour. Turning the camera reuses the volume. Load adjacent hours as needed with a bounded browser cache.
3. A Cloudflare Worker reads an immutable key such as `/v1/icon-ch1/2026121300/08/2608-1088.bin`. The last pair is the southwest corner in Swiss LV95 kilometres on a 16 km grid. Nearby cameras share tiles. R2 stores only requested output with a retention policy.
4. On a miss, a private compute service would decode GRIB, regrid and pack the requested fields. Benchmark Python and ecCodes in a container before choosing hosting. Group overlapping requests and cache source indexes by asset version. Do not accept user-supplied upstream URLs.

This on-demand proposal was not built. Its experimental cache Worker has been removed. The deployment instead publishes complete runs ahead of time: scheduled publishers pack each run into R2 and the [forecast Worker](../worker/fields.mjs) serves individual tiles from those packs. See the [forecast publication notes](forecast-fields.md).

## Grindelwald extraction experiment

At 46.624° N, 8.041° E the step 07 test selected 5,025 grid cells per level. Against local reference files, the slices matched full ecCodes decodes for QC, QI and QS. Constant levels need no payload range.

| Field | Ranges | Bytes |
| --- | ---: | ---: |
| Cloud liquid | 54 | 2,957,796 |
| Cloud ice | 80 | 4,381,920 |
| Snow | 80 | 4,381,920 |
| Total | 214 | 11,721,636 |

The full three files totalled 491,383,200 bytes. Three live level-60 range responses also matched. This measures a subset of the input, excluding metadata, constants, surface fields and terrain. The probe used local files to locate offsets. A complete cold request still needs a remote index strategy and a comparison of batched ranges against full downloads. This range test did not render Grindelwald. The separate trial below uses whole files.

## Local Grindelwald trial

Use a Python virtual environment with `pip install -r tools/requirements.txt` and Node 24. Run from the repository root. Select an available ICON-CH1 control cycle in UTC and a forecast step in hours. This example uses the release cycle, which will expire from the rolling catalogue.

```sh
python tools/serve_scene.py 2026121300 10
```

Open http://127.0.0.1:18747/ to start the build. The local server accepts one configured window. Later requests reuse the HTML in memory. Stop it before generating another window in this checkout. To build directly without starting a server, use `python tools/grindelwald.py 2026121300 10`. Add `--through 17` to include successive hours through step 17. The maximum is eleven consecutive hours. A multi-hour build can use several GB. The output is `dist/local-weather-view-grindelwald.html`. Raw downloads persist in `.cache/` until manually removed. The released HTML works without access to the original GRIB files.

### Measurements on one Mac

For the 13 December 2026 00 UTC control run, step 10, the downloader fetched 14 forecast files totalling 514,344,773 bytes in 67.73 s. Existing horizontal and vertical constants were reused. Fresh QC, QI and QS matched the archived files byte for byte. The remaining ten hours of the release used local forecast inputs from the earlier Zermatt work. The compressed step 10 weather volume was about 365 KiB.

The terrain download used 51 swissALTI3D tiles at 2 m and two regional Copernicus tiles, 142,817,017 bytes in 19.19 s excluding catalogue lookup. Reprojection and compression took about 3.6 s. The 4096 × 2048 fine patch extends from 1 km behind the camera to about 7.2 km ahead along the Eiger bearing. The camera is 4 m above the sampled terrain. Beyond this patch the renderer blends to regional terrain. Combined compressed terrain is about 5 MiB.

With inputs and processed terrain cached, a single-hour HTTP request took 2.90 s and a repeat took 0.005 s on loopback. These timings exclude browser rendering. The eleven-hour file took about 8 s to build with local inputs. This prototype returns the entire HTML file. A public service should reuse terrain across runs and send only requested forecast volumes. The local generator is separate from the proposed Worker and does not accept arbitrary coordinates.

For the release fixtures, run the browser test described in the README with `node tests/browser.cjs --grindelwald` after placing the eleven-hour Grindelwald download in dist alongside the Zermatt build.

## Research tools

Install `tools/requirements.txt` in a virtual environment. The reference GRIB files are external and may expire at the provider. To check local reference files run `python tools/probe.py INPUT_DIRECTORY`. Add `--level 60 --live` only while the matching source assets remain available.

To reproduce the Zermatt hourly volumes, place horizontal_constants_icon-ch1-eps.grib2 and vertical_constants_icon-ch1-eps.grib2 in the input directory. For steps 07 through 17 include QC07.grb, QI07.grb, QS07.grb, TQC07, TQI07, TQS07, SNOWC07 and W_SNOW07 with the corresponding two-digit suffix for each step. Use the archived control run. From an empty child directory run grid.py, snowline.py and pack_icon.py in order using their absolute paths. Compare decompressed site/h0.gz through site/h10.gz with web/examples/zermatt. Terrain, noise and village readouts are supplied separately in the example. These scripts assume the original grid, camera and file layout.

For the Grindelwald 17:00 snow regression, run `node tests/snow.cjs` with the same release fixture. It holds particle time and camera position fixed, compares the snow overlay pixel for pixel across the adaptive terrain resolution change, then resumes the animation.
