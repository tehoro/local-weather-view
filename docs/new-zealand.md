# New Zealand WRF forecasts

[Cook Strait at 1 km](https://localweatherview.neilgordon.me/?nz=1) has up to 163 times at 20-minute intervals. [National coverage at 5 km](https://localweatherview.neilgordon.me/?nz=5) also has up to 163 times at 20-minute intervals. Both include T+0. Publication starts at T+30 or the latest complete whole hour if later. Reopen the view to pick up extensions through T+54. The viewer uses Pacific/Auckland time and plays at three seconds per forecast hour by default. The 14 December 2026 06 UTC run used about 925 MB on Pages at T+54 including the Dunedin assets. The browser fetches nearby 24 × 24 cell tiles with three forecast times per volume file.

## Publication

Run `python tools/export_wrf.py CYCLE OUTPUT_DIRECTORY` with netCDF4, NumPy and SciPy for a local export. The cycle directory name is YYYYMMDDHH UTC. To publish from a logged-in Mac, run `python tools/install_publisher.py CYCLES_DIRECTORY` once with Python 3.11+ and an authenticated GitHub CLI with release and workflow access to the [data repository](https://github.com/tehoro/local-weather-view-nz). This installs a LaunchAgent independent of the solver. It checks every three minutes while the session is active. See `~/Library/Logs/CookStraitWRF/local-weather-view.log` and `.cache/publisher/window.json`.

Both grids must have every ten-minute source file through a whole forecast hour and either the next output or the cycle completion marker. The publisher chooses the newest eligible cycle, combining newly completed hours on each pass. It rereads the preceding precipitation totals at the boundary, checks timestamps, dimensions and tile sizes, and uploads derived fields to a GitHub prerelease. Each part name contains the previous and new horizon and SHA-256 checksum. Only the initial part includes lead zero. Raw WRF output stays local.

The data repository's forecast.yml workflow verifies each part and joins the surface readings and any split three-frame volumes. Pages redeploys a complete site each time. The newest two horizons share completed volume chunks and surface time series. Older horizons read a prefix of the latest surface file. In the m20 directory, surface bytes are grouped by field and byte position, and low height bytes are differenced along tile rows before gzip. Both transformations are lossless. Releases use the suffix -20. Links use spacing in minutes to distinguish older hourly national step numbers. The previous run is served only when both fit the site size budget. An old tab may need a reload. The publisher checks both public manifests before advancing its local record. Older release archives remain on GitHub. To restore a retained snapshot, stop the publisher, rerun forecast.yml with cycle and hours at a previously published boundary and reconcile the local window before restarting.

## Earlier 36-hour sizing experiments

A local compression trial used a single forecast from 12 December 2026 18 UTC. Each domain had 217 ten-minute snapshots including lead zero and hour 36. Values are decimal MB for the entire grid, including its static coordinates and terrain.

| Domain | Hourly | 30 minutes | 10 minutes |
|---|---:|---:|---:|
| National 5 km, 261 × 341 | 115.0 | 226.5 | 672.5 |
| Cook Strait 1 km, 145 × 180 | 38.5 | 76.0 | 225.9 |
| Both | 153.5 | 302.5 | 898.4 |

Each test encoded 49 levels with metre heights and logarithmically quantised cloud, snow and rain. The trial combined graupel with snow for size estimation. It also included three pairs of layer winds and nine surface fields. Tiles used gzip compression and measured 24 × 24 cells nationally or 48 × 48 in the nest. These are sizing trials. Separate graupel, higher precision precipitation accumulations, number concentrations, metadata and source credits may increase the final size. Static terrain and imagery should be cached independently of forecast cycles.

Start with hourly national data and half-hourly Cook Strait data (191 MB). Ten-minute output in the nest raises that to 341 MB. A 64 km square in the nest may require several 48 km tiles. Load adjacent hours on demand, retain a small rolling buffer and use a separate small meteogram file. The public Swiss player's full-day GPU cache would be too large for 217 times. A ten-minute source interval should still mean three seconds per **hour** at default playback speed. Check the countrywide projection across the date line, destagger and rotate winds, and use Pacific/Auckland time. Select the nest only where viewport coverage permits, with the parent grid around its edge.

## Imagery and snow

[LINZ aerial imagery](https://www.linz.govt.nz/products-services/data/types-linz-data/aerial-imagery/access-aerial-imagery) is the preferred ground source. The [Basemaps API](https://www.linz.govt.nz/guidance/data-service/linz-basemaps-guide/how-use-linz-basemaps-apis) needs a key. For a public trial, serve only permitted tiles via a restricted proxy or prepare tiles from the open datasets and keep [source attribution](https://www.linz.govt.nz/products-services/data/licensing-and-using-data/attributing-linz-basemaps-data) visible in the UI and recordings. Use high-resolution bare-earth elevation where available. Reject imagery with obvious baked-in seasonal snow when suitable alternatives exist.

Run `python tools/wrf_snow.py path/to/wrfout_file` with netCDF4, SciPy and NumPy to check the proposed six ground channels locally. WRF SNOWC already uses 0–1. SNOW is water equivalent in kg/m² and SNOWH is physical depth in metres. The trial uses the Swiss 5 and 0.5 mm thresholds and 300 m elevation separation. It tests a smaller native stencil on the coarse grid so repeated interpolated cells cannot manufacture evidence. Use the existing shader for elevation blending, steep-rock and forest retention and hourly transitions after reprojecting. The 5 km stencil and line remain experimental. A 5 km grid can miss entire peaks, so preserve the uncertainty when neither snowy nor bare model neighbours support a transition.

Use QSNOW for airborne snow and differences of SNOWNC for the model's accumulated grid-scale snow and ice, divided by the interval in hours. Verify the treatment of graupel and accumulation resets before partitioning total precipitation. The scene's illustrative near-camera flakes should stay independent of lying snow. Validate against a snowy Southern Alps case and a clear Cook Strait case before public release.

### Shared LINZ service

The public viewer requests aerial WebP tiles at zoom levels 10, 12, 14, 16 and 18 from the Cloudflare Worker in `worker/linz.mjs`. Deploy with `wrangler deploy --config worker/linz.toml`. Set or rotate the secret using the interactive prompt from `wrangler secret put LINZ_API_KEY --config worker/linz.toml`. Never commit credentials or include them in client code. Origin checks deter other sites from embedding the service but are not authentication. The Worker limits paths and geographic bounds, strips upstream headers and errors, and does not keep an imagery archive. Preserve the source links in the viewer and credit text in recordings. A failed load falls back to the regional Dunedin survey or EOX.

The two widest LINZ layers use EOxCloudless as a fallback for missing tiles. They cover roughly 118 km and 30 km across at Kāpiti. They load first and move independently of the closer imagery. The outer layer fades gradually into distant terrain.

Weather Explorer also uses the Worker at zoom levels 10, 12, 14 and 16. Each site forwards its own origin to LINZ. Changes to the Worker are deployed separately from Pages.

## Air temperature at the camera

New WRF runs include temperature from pressure and potential temperature on all 49 levels. The manifest sets `temperature` to true. For a chunk with N cells and K times the original 245 × N × K bytes stay at the front, followed by K × 49 × N temperature bytes ordered by time, level and cell. Each byte represents −75°C plus 0.5°C per count. Code 255 means missing. The publisher joins the two sections separately when completing a partial chunk. Start a new cycle when changing the format.

At the nearest cell the viewer interpolates from the 2 m reading through the native levels using altitude above sea level, then blends consecutive frames. Old archives without profiles use a 6.5°C/km estimate from the model surface up to 11 km MSL.
