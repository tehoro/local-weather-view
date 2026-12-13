# New Zealand WRF viewer feasibility

## Public trial

The [Cook Strait](https://tehoro.github.io/local-weather-view/?nz=1) and [national](https://tehoro.github.io/local-weather-view/?nz=5) views use a single [archived snapshot](https://github.com/tehoro/local-weather-view-nz). Run `python tools/export_wrf.py PATH_TO_COMPLETED_CYCLE OUTPUT_DIRECTORY` locally with netCDF4, NumPy and SciPy to reproduce the derived data. The cycle directory name must be YYYYMMDDHH in UTC. The published 2026121218 export totals 290 MB at 1 km and 147 MB at 5 km. This includes per-cell surface and layer winds and snowline estimates. Each grid is independent. The viewer fetches 24 × 24 cell tiles covering the camera, with six ten-minute or three hourly frames per volume file. It keeps two chunks in its worker and up to eleven GPU frames.

## Future rolling publication

Keep the browser viewer on GitHub Pages. A local job triggered by a completed WRF segment could convert a 36-hour window to versioned, publicly readable tiles in Cloudflare R2. Publish the manifest last after verifying both grids and all required times. A browser session should pin one run to avoid mixing forecasts. Retain the prior manifest and its tiles for rollback. Keep raw WRF files, station data, logs and credentials private. There is no scheduled publisher.

## Measured transfer per run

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
