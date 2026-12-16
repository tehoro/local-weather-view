# Local Weather View map selector

## Public archive

[Open the map](https://localweatherview.neilgordon.me/). Type two or more letters for place suggestions, then click or tap a result or use the arrow keys and Enter. Escape closes the list. Decimal latitude and longitude are also accepted. Click **Aim on map**, then a second point to set the direction. A wedge shows the initial horizontal field of view. Use **ICON-CH1 coverage** to see the approximate model boundary. The native grid determines whether a camera is accepted.

The 00 UTC control run of 13 December 2026 is a fixed example with fifteen valid hours from 06:00 to 20:00 CET. Choose an hour, drag to turn and use **Copy view link** to share what you see. The link includes the original terrain orientation and current camera settings. It also includes the selected coordinates and label. Anyone with the link can read them.

GitHub Pages serves the viewer and the fixed example from the `gh-pages` branch. The browser requests the tiles it needs. The rolling forecasts use a [separate Worker and R2 storage](forecast-fields.md). No account is needed to use the public viewer.

Each tile retains ICON cell positions, terrain and heights for 80 levels, with compressed cloud, snow and surface values. The browser interpolates in height and blends up to three nearby columns by inverse squared distance onto the ray tracer's 64 × 64 × 121 grid. Near the edge, missing cells have no rendered weather. A warning flags partial coverage. Clear-looking areas beyond the domain are unknown. Surface readings are from the closest available model cell. The public rendering approximates snow transitions from neighbouring cells. The Python renderer uses triangular interpolation and an additional regional snow estimate, so the two can differ.

The default Grindelwald and Zermatt bearings have cached Swiss elevation patches. Other views request [Mapterhorn terrain](https://mapterhorn.com/attribution) directly in the browser. Native resolution varies. Detailed mode samples an inset at 2 m intervals where tiles are available. A cold start on mountainous terrain can take tens of seconds. Turn off detail to load fewer tiles. The terrain and weather are illustrative. Selected locations also include simplified buildings.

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

The local server checks recent MeteoSwiss catalogue cycles for the required fields. Opening a view or changing the hour requests one forecast step plus the preceding rain and snowfall accumulations. It caches full model input files across locations and terrain independently of the run. Allow roughly 760 MB per new forecast hour plus constants and terrain. There is no automatic eviction. Stop the service before clearing unneeded generated data from .cache. The browser downloads only the processed view. The local terrain path uses swissALTI3D 2 m where available with Copernicus GLO-30 elsewhere.

## Reproducing the published site

The public branch holds generated assets. For a local copy with the published data, run the following in a fresh source checkout. Pages builds do not need the original GRIB files.

```sh
npm ci
git clone --single-branch --depth=1 --branch gh-pages https://github.com/tehoro/local-weather-view.git dist/site
node tools/pages.mjs
python3 -m http.server 18749 --bind 127.0.0.1 --directory dist/site
```

With Chrome and playwright-core installed, run `node tests/pages.cjs http://127.0.0.1:18749/`. The test opens a shared view, steps the hour, checks both presets, searches for Chamonix, clicks the map and aims across the valley.

The Swiss demonstration forecast is served from R2 under `ch1/2026121300/`, not from the Pages branch. To recreate it from the original inputs, use `python tools/export_area.py .cache/2026121300 .cache/archive 5 19` followed by `python tools/export_meteogram.py .cache/2026121300 .cache/archive`. Include RAIN_GSP and SNOW_GSP from steps 4 through 19. Also run `python tools/export_rain.py .cache/2026121300 .cache/archive` with QR and TQR for steps 5 through 19. Publish it with `.venv/bin/python tools/publish_archive.py .cache/archive`. The archive inputs follow the local server's naming conventions and can expire upstream. The static labels and links assume that specific cycle. Keep published snapshots stable. Recurring forecasts are published separately from this archive.

## Playback and the hourly meteogram

Play advances from the selected time to the last available hour. Replay starts at the first hour. Playback settings allow 1, 2, 3 (default), 5, 10, 15 or 30 seconds per hour. Turn off smooth transitions for discrete hourly frames. Loading can add time. Pause preserves the blend. Selecting a forecast hour ends playback. Click or drag the timeline to pause, then use the left and right arrow keys to move one minute at a time. With smooth transitions off, the timeline snaps to whole hours. The public viewer includes the minute in copied links. Numerical readings still use the preceding hourly forecast.

WebGPU interpolates cloud, rain and snow concentrations along each ray, the surface snow fraction, the sun direction and the illustrative snow particle inputs. This does not track cloud motion. The public viewer prepares one more hour ahead using a worker. The local selector loads each requested interval in turn and can transfer approximately 760 MB per uncached forecast hour on the Mac.

The public meteogram uses one compressed surface tile per site. The local chart shows cached hours and fills as additional hours load. A dash indicates a missing value. Rain and snow are separate one-hour differences of RAIN_GSP and SNOW_GSP, expressed as hourly mean mm/h of water equivalent. Graupel is excluded. The hourly mean rain rate is separate from instantaneous rainwater in the renderer. Wind is the 10 m wind in km/h with direction from true north. Air temperature is at 2 m.

Test with Chrome and playwright-core using `node tests/playback.cjs https://localweatherview.neilgordon.me/` and `node tests/meteogram.cjs https://localweatherview.neilgordon.me/`.

## Rain attenuation

The archived and newly generated selector views estimate rainwater concentration from QR at 80 model levels, with the same approximate density profile and bounded column correction used for snow. TQR constrains the rain column. The browser samples the rain field along each ray and uses an approximate extinction coefficient of 2.24 × C^0.75 per km for rainwater concentration C in g/m³. This is the original rain coefficient discussed in [IFS physical processes, visibility](https://www.ecmwf.int/sites/default/files/elibrary/112024/81626-ifs-documentation-cy49r1-part-iv-physical-processes.pdf#page=69). The rendered contrast also depends on cloud, lighting and illustrative scattering. It is unsuitable for estimating visibility for navigation. Uncheck **Rain haze** to isolate the contribution. Rain is absent from older offline packs.

## Stepping through hours

Both map viewers keep the camera, terrain textures and WebGPU pipeline alive while switching hours. The public viewer retains the native model grid and requests only the new weather tiles. The local viewer requests a processed volume and the corresponding readings from the loopback server. The previous picture stays visible until the new weather is ready. Each frame still uses the selected hour's sunlight, shadows, snow cover and atmospheric volume. The public viewer retains all fifteen visited hours and the local viewer keeps up to eleven until the viewer is closed or the location changes.

Run `node tests/step.cjs https://localweatherview.neilgordon.me/` with the browser test dependencies to check a forward and backward change. The test checks canvas identity, terrain texture allocation, network requests, camera state and a repeat render. A local /v/ URL with a cached preceding hour can be supplied instead.

## Swiss aerial imagery

The public and local web viewers check the viewpoint against a simplified swissBOUNDARIES3D national boundary ©swisstopo. The included web/border.js can be regenerated with `python tools/swiss_boundary.py` in a Python environment with requests and shapely. The outline is approximate near borders.

Within Switzerland the browser requests [SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10) background tiles via geo.admin.ch at zoom 13, 15 and 16. It builds three six-by-six mosaics, clips them at the border and adds each layer as it arrives. Requests are spaced by 70 ms with up to six in flight per viewer. The browser retains photographs across hour changes. Turn imagery off to cancel outstanding tile downloads or use `photo=0` in the URL to start without photographs. Missing areas use lower detail or shaded terrain. See [FSDI service limits](https://www.geo.admin.ch/en/change-limits-fair-use) before scaling up usage.

The original Grindelwald example keeps its three prepacked eight-by-eight mosaics. Regenerate these optionally with `.venv/bin/python tools/grindelwald_imagery.py`. Without a pack the viewer requests tiles directly. Build the Pages viewer with `node tools/pages.mjs` after preparing the forecast archive.

Use **Elevated view** and **Ground view** or adjust height between 2 and 1,000 metres. Grindelwald retains **Across the valley** and **Eiger**. Share links preserve height and imagery settings. The viewer reduces snow shading on steep slopes and estimates woodland from image colour. Trees and buildings are flat. Old shadows and snow may be visible. See [About & credits](https://localweatherview.neilgordon.me/about.html) for data sources, limitations and reuse terms.

With playwright-core and Chrome, run `node tests/swiss.cjs https://localweatherview.neilgordon.me/` to check Swiss and foreign locations, a simulated outage and the About page. Run `node tests/aerial.cjs https://localweatherview.neilgordon.me/` for the Grindelwald presets and shared views.

## Browser cache regression check

The Pages build uses one content hash across the viewer modules, forecast worker, shader, map assets and forecast manifest. Meteogram tile URLs include the forecast steps. Large weather and imagery files keep their original URLs. Build with `node tools/pages.mjs` and serve the resulting site. Run `node tests/returning.cjs http://127.0.0.1:18749/` with the gh-pages history available in dist/site (including d6aab58). The test supplies the pre-playback scripts for unversioned requests and checks all fifteen chart columns and the first hour of playback.

### Cloud motion and twilight on the public map

Run `python tools/export_wind.py .cache/2026121300 dist/site/weather` after exporting the archive. It reads full U and V files or fetches three GRIB messages per component and hour while that run remains available. The byte ranges are specific to this cycle. The exporter checks the HTTP ranges, forecast time, variable and model levels. It averages the winds and heights at levels 65, 40 and 20 within 0.1° squares. Each one-degree tile holds up to 100 profiles for all 15 hours. The exporter stores them as 16-bit values (18,800 bytes) and sets `"wind": "f16"` in the manifest. The viewer reads runs without that entry, including the published archive, as float32 (37,600 bytes). See [wind_tiles.py](../tools/wind_tiles.py). Without a wind file the view keeps the original stationary texture.

During playback the renderer integrates these winds at a reduced speed, limiting texture motion to 392 metres per forecast hour. Only the fine cloud pattern moves. The forecast determines the larger structures, including clouds that stay over a mountain. Turn off **Gentle cloud motion** in Playback settings to compare.

**Dawn and dusk lighting** estimates the direct solar beam at 450, 550 and 650 nm for 33 altitudes from sea level to 16 km. Rays follow straight paths through exponential molecular and fixed aerosol profiles over a spherical Earth. The renderer interpolates the resulting colours by height and samples nearby cloud and terrain towards the sun. This approximates illumination under a cloud after local sunset. It omits refraction, distant weather beyond the local volume, varying aerosol loads and full multiple scattering. The background sky and diffuse haze remain illustrative.

### Recording, satellite imagery and Paris

Settings → Record video opens local start and end selectors. The default is the full forecast. Use current time copies the selected timeline position to either boundary. Smooth transitions allow minute adjustments, otherwise the bounds snap to forecast steps. Recording locks the viewport aspect ratio at Start recording and renders the scene and precipitation at matching even dimensions. It overlays place, camera, forecast run, local time and date, readings from the current forecast step in the selected units, and credits. The chart is excluded. New Zealand recordings fetch the selected compressed range first and prepare GPU frames in a rolling window. High quality uses WebCodecs and Mediabunny to write H.264 MP4 at a fixed 30 fps, targeting 12 Mbps (around 90 MB per minute). Rendering can take longer than playback. Quick uses MediaRecorder at the speed the device can sustain and is the fallback when H.264 encoding via WebCodecs is unavailable. Keep the tab active until **Save video** appears. The recording stays in browser memory until saved, replaced or unloaded. Test in desktop Chrome with `node tests/movie.cjs` on a local Pages build.

The camera location selects one source. The Swiss boundary mask applies only to SWISSIMAGE. Around Paris we request IGN orthophotos and elsewhere outside Switzerland we use the 2016 EOxCloudless Sentinel-2 mosaic. Imagery is historical, with simulated shading and snow. Missing tiles fall back to terrain. No high-resolution ground photography is implied by the satellite option.

The Paris pilot covers approximately 4.6 km each way around the Eiffel Tower. Rebuild with `python tools/paris.py` (Shapely 2.1+, GEOS 3.10+, NumPy, requests) and `python tools/paris_imagery.py` after creating dist/site. The first script downloads IGN footprints and heights into an ignored cache and writes a compressed triangle mesh. The second caches the Trocadéro photographs. The tower is a separate procedural model. The raster pass supplies colour and ray distance for weather integration. Walls, windows, roof shapes and lighting are illustrative. No building shadows or trees are modelled. Outside the extract, buildings are flat.

### WRF downloads and summit labels

After first render, the worker prefetches two batches at a time. Full forecast preloading is on by default for WRF and standalone ICON forecasts. The browser remembers the choice across grids. With preloading off, paused WRF views fetch six hours ahead, rising to nine at 2 s/h or ten at 1 s/h. Play continues fetching towards the end. Scrubbing reprioritises the queue. The timeline line represents downloaded batches, not GPU readiness. The worker retains up to 112 MiB compressed and two decoded batches. HTTP caching can help later visits.

Run `python3 tools/peaks.py` to rebuild the checked-in summit catalogues from GeoNames (CC BY). See About for attribution. The maps load only their own regional catalogue and give prominent peaks priority at lower zoom levels.

## Temperature and flake appearance

The ICON area exporter checks for `T{step:02}.grb` and tries the matching control forecast when files are missing. An available profile adds 80 top-down model levels to the end of each tile using the [WRF temperature encoding](new-zealand.md). The reader accepts both 176 and 256 bytes per cell. The older archive uses the same lapse-rate estimate as WRF.

For snow concentration S in g/m³ and temperature T in °C the visual scale is `exp(0.03 × clamp(T, −40, 0)) × clamp((S/0.20)^0.25, 0.55, 1.35)`. The temperature dependence follows the [WSM snow size distribution](https://www2.mmm.ucar.edu/wrf/site_linked_files/phys_refs/micro_phys/WSM3_5.pdf). The largest tenth of flakes receive up to 40% extra diameter near −15°C, inspired by [observed aggregation](https://acp.copernicus.org/articles/19/5753/2019/). The reference size, bounds, cluster enhancement, visible counts and settling speeds are illustrative. The model determines phase even above freezing.

## Flying the camera

Tap the drone to fly. Tap it again or press Escape to stop at the current view and return to normal weather controls. Home resets the view. The cloud/sun switch hides clouds and precipitation while retaining sunlight and terrain shadows. The forecast readings remain available.

| DJI Mode 2 control | Keyboard | Action |
| --- | --- | --- |
| Left stick vertical | R / F | Climb / descend |
| Left stick horizontal | Q / E | Turn left / right |
| Right stick vertical | W / S | Forward / backward |
| Right stick horizontal | A / D | Move left / right |

Drag the scene to aim, use the right slider to tilt, double-tap to level and pinch or scroll to zoom. Release to hover. Tap Cruise or press C from hover to fly along the current heading. While moving, Cruise holds the direction of travel relative to the heading. Steer with the left stick. Press Space or tap the orange pause button to brake immediately.

Cine, Normal and Explore start at 5, 20 and 100 m/s respectively. Hold a movement key or push a stick to the edge for half a second to begin accelerating. After another four seconds the maximum horizontal speeds are 50, 500 and 1,000 m/s, with vertical limits of 15, 120 and 300 m/s. Turning stays at the normal rate for the preset. Ease back to slow down or release to stop. While cruising, the speed slider replaces the preset menu. Adjust it up to 1,800 km/h. It retains the chosen speed until you change presets or lock another movement. Shift temporarily selects the next faster speed. Hold MSL maintains altitude above sea level, climbing as needed for two metres of terrain clearance. Follow terrain (Hold AGL on phones) maintains height above ground. Buildings are outside the terrain clearance check.


The viewer starts loading the next regional terrain grid 8 km from the current grid centre on either axis. Each shift is a multiple of 9 km, aligned to the 18 m elevation samples. The original viewpoint remains the reference for Home, shared links and weather. If loading falls behind, Cruise waits at the last safe point for up to 30 seconds before braking.

With both horizon bands available, Global flight extends 144 km along either launch axis. With only the inner band it extends 54 km. Live WRF 1 km and 5 km flights have the same terrain limits and stop at the edge of the selected model. ICON forecasts retain the 28 km limit. With neither horizon band the original 16 km limit applies. Flight does not expand building surveys or forecast coverage.


On live WRF flights, the next weather volume starts loading after 14 km along either axis from the current centre. If the drone reaches 28 km before it is ready, Cruise waits up to 30 seconds and resumes when the forecast arrives. The forecast run and selected time carry across. When the timeline is paused, full forecast preloading resumes three seconds after you stop moving. Case studies stay within the saved weather volume.

### UK and Irish aerial photography

Keep the `ea-v1/` folder from the existing Pages site when building a new
deployment. These are small WebP tiles for three historical English surveys.
The website never requests Environment Agency survey archives. To regenerate
the tiles from already available local ZIP files, see `tools/ea_tiles.py`.
It creates `.cache/ea-v1/` and `web/ea-index.js` together. Publish both together.
The converter uses [ecw2tiff](https://github.com/itamarwe/ecw2tiff) offline.
Survey data is covered by the [Open Government Licence v3](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
© Environment Agency copyright and/or database right 2022. All rights reserved.

### Worldwide aerial discovery

Deploy the read-only catalogue with `wrangler deploy -c worker/oam.toml`.
It queries [OpenAerialMap](https://openaerialmap.org/about/) by buffered
zoom-10 cell. The edge and browser cache the compact index for one day.
The worker has no storage bindings or secrets. The viewer requests WebP
tiles directly from HOT and keeps recently used tiles in its bounded
memory cache. No original TIFFs are requested. Keep Open Imagery Network
attribution, the link to CC BY 4.0 and the notice about modifications.
Change the endpoint version when changing the catalogue licence filters.

The selector loads its aerial overlay only when enabled. Refresh the world
overview with `node tools/aerial-index.mjs` before rebuilding Pages. It stores
rounded extents only, filtered by the same eligibility rules as the worker.
The close-up overlay checks the current catalogue at zoom 11 and above for
views spanning up to 12 cells and falls back to the overview on service errors.
The national outlines use the viewer boundaries plus the mainland New Zealand
coastline from Natural Earth 1:10m countries. English coverage uses the local
zoom-17 tile index. All are approximate.
