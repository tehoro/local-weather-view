# Local Weather View map selector

## Public archive

[Open the map](https://tehoro.github.io/local-weather-view/). Type two or more letters for place suggestions, then click or tap a result or use the arrow keys and Enter. Escape closes the list. Decimal latitude and longitude are also accepted. Click **Aim on map**, then a second point to set the direction. A wedge shows the initial horizontal field of view. Use **ICON-CH1 coverage** to see the approximate model boundary. The native grid determines whether a camera is accepted.

The 00 UTC control run of 13 December 2026 is a fixed example with eleven valid hours from 08:00 to 18:00 CET. Choose an hour, drag to turn and use **Copy view link** to share what you see. The link includes the original terrain orientation and current camera settings. It also includes the selected coordinates and label. Anyone with the link can read them.

GitHub Pages serves the gh-pages branch, including the website, two terrain presets and about 460 MiB of derived model data. This is the total archive size. The browser requests only intersecting one-degree tiles around the camera for the selected hour. Neither a local server nor an account is needed to use the archive. No R2 bucket, scheduled download or server-side compute is attached to the public site.

Each tile retains ICON cell positions, terrain and heights for 80 levels, with compressed cloud, snow and surface values. The browser interpolates in height and blends up to three nearby columns by inverse squared distance onto the ray tracer's 64 × 64 × 121 grid. Near the edge, missing cells have no rendered weather. A warning flags partial coverage. Clear-looking areas beyond the domain are unknown. Surface readings are from the closest available model cell. The public rendering approximates snow transitions from neighbouring cells. The Python renderer uses triangular interpolation and an additional regional snow estimate, so the two can differ.

The default Grindelwald and Zermatt bearings have cached Swiss elevation patches. Other views request [Mapterhorn terrain](https://mapterhorn.com/attribution) directly in the browser. Native resolution varies. Detailed mode samples an inset at 2 m intervals where tiles are available. A cold start on mountainous terrain can take tens of seconds. Turn off detail to load fewer tiles. The terrain and weather are illustrative. There are no buildings or forest geometry.

[OpenStreetMap](https://www.openstreetmap.org/copyright) supplies the basemap. Place search sends partial names as you type to [geo.admin.ch](https://www.geo.admin.ch/) and [Open-Meteo](https://open-meteo.com/en/docs/geocoding-api) / GeoNames. Coordinate input bypasses place search. The map, elevation and weather tile providers receive requests for the displayed area. External services may be unavailable.

## Current forecasts on your own machine

From the repository root, install Node 24 and Python 3.12, then run

```sh
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install -r tools/requirements.txt
.venv/bin/python tools/explore.py
```

Open http://127.0.0.1:18748/ or use Local Weather View.command on macOS after installation. This is a local development service. Keep it on loopback. Links it generates refer to the local cache.

The local server checks recent MeteoSwiss catalogue cycles for the required fields. Opening a view or changing the hour requests one forecast step plus the preceding accumulated snowfall value. It caches full model input files across locations and terrain independently of the run. Allow roughly 500 MB per new forecast hour plus constants and terrain. There is no automatic eviction. Stop the service before clearing unneeded generated data from .cache. The browser downloads only the processed view. The local terrain path uses swissALTI3D 2 m where available with Copernicus GLO-30 elsewhere.

## Reproducing the published site

The public branch holds generated assets. For a local copy with the published data, run the following in a fresh source checkout. Pages builds do not need the original GRIB files.

```sh
npm ci
git clone --single-branch --depth=1 --branch gh-pages https://github.com/tehoro/local-weather-view.git dist/site
node tools/pages.mjs
python3 -m http.server 18749 --bind 127.0.0.1 --directory dist/site
```

With Chrome and playwright-core installed, run `node tests/pages.cjs http://127.0.0.1:18749/`. The test opens a shared view, steps the hour, checks both presets, searches for Chamonix, clicks the map and aims across the valley.

To recreate the forecast archive from the original inputs, use `python tools/export_area.py .cache/2026121300 dist/site/weather 7 17` before building. The archive inputs follow the local server's naming conventions and can expire upstream. The static labels and links assume that specific cycle. Keep published snapshots stable. Recurring updates would need versioned storage and retention planning.

## Stepping through hours

Both map viewers keep the camera, terrain textures and WebGPU pipeline alive while switching hours. The public viewer retains the native model grid and requests only the new weather tiles. The local viewer requests a processed volume and the corresponding readings from the loopback server. The previous picture stays visible until the new weather is ready. Each frame still uses the selected hour's sunlight, shadows, snow cover and atmospheric volume. Up to eleven visited weather frames are kept in memory until the viewer is closed or the location changes.

Run `node tests/step.cjs https://tehoro.github.io/local-weather-view/` with the browser test dependencies to check a forward and backward change. The test checks canvas identity, terrain texture allocation, network requests, camera state and a repeat render. A local /v/ URL with a cached preceding hour can be supplied instead.

## Grindelwald aerial imagery trial

The web viewer offers aerial photography for camera positions within 2 km of Grindelwald (46.624° N, 8.041° E). Use **Across the valley** for a westward view from 260 m above ground, or **Eiger** for the mountain view. Share links preserve camera height and the imagery switch.

Run `.venv/bin/python tools/grindelwald_imagery.py` from the repository root to package three 8 × 8 sets of JPEG tiles at zoom levels 13, 15 and 16 under dist/site/grindelwald. Run `node tools/pages.mjs` for the Pages viewer. The local selector also reads the packs from there. Test with Chrome and playwright-core using `node tests/aerial.cjs https://tehoro.github.io/local-weather-view/`.

The browser reuses the same imagery for every forecast hour. Terrain shading and forecast snow are applied over the photographs. Dark areas provide an approximate indication of forest cover. Buildings and trees remain flat and shadows or snow in the original photography can remain visible.

[SWISSIMAGE ©swisstopo](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10) is historical aerial photography distributed under [swisstopo’s terms](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices). Retain the credit when reusing the imagery.
