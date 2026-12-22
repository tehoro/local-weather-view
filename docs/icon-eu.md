# DWD ICON-EU

The EU publisher uses [DWD's native ICON-EU feed](https://opendata.dwd.de/weather/nwp/v1/m/icon-eu/p/). It stages hourly T+1 through T+36 for 768,608 cells across the full domain. The map outline comes from the cell coordinates. The output includes modified DWD data.

## Test locally

Use Python with the dependencies in `tools/requirements.txt`. From the repository root, run the offline tests and optionally a two-hour download.

```sh
python3 tests/test_icon_eu.py
python3 tools/publish_icon_eu.py --sample-hours 2 --every 12
```

The sample writes to `.cache/icon-eu/smoke-2/site/`. A sample cannot be uploaded by this script. For a private viewer build, serve that directory under a local URL, set `LWV_EU_ROOT` to the directory URL when building Pages, and open `?icon=eu`. The viewer requests only tiles near the selected location.

## Routine operation

[GitHub Actions](forecast-fields.md) publishes the complete 00 and 12 UTC cycles to R2. The map uses the two most recent verified runs. The viewer requests tiles from the Worker under `/eu/`. Set `LWV_EU_ROOT` to an empty string to omit Europe and the comparison from a build.

## Optional local operation

```sh
python3 tools/publish_icon_eu.py --every 12
python3 tools/publish_icon_eu.py --every 12 --plist
```

The first command does a single update in `.cache/icon-eu/routine/site/`. The second only writes `.cache/icon-eu/me.neilgordon.localweatherview.eu.plist`. Once loaded as a user LaunchAgent, it runs on login and checks every 30 minutes. Use `--every 12` to select the 00 and 12 UTC runs, `--every 6` for 00, 06, 12 and 18 UTC (default), or `--every 3` for all runs. Use `--run YYYYMMDDHH` for a specific available UTC run. A lock prevents simultaneous updates. The build requires at least 10 GB free for a full cycle.

Discovery checks lead-time availability. The downloader verifies each message's time, variable, grid, level and validity before packing. It reuses completed downloads on retry. All tiles are re-read before the staged directory is renamed and `latest.json` is replaced. The index retains the previous cycle, and the local publisher deletes older generated cycles and successful raw downloads. An incomplete run leaves the existing index available.

For an alternative static host, configure one writer with a dedicated rclone prefix ending in `/eu`. Append `--remote store:bucket/eu` to either routine command, replacing the example with the configured remote. Credentials stay in rclone's configuration. The static host needs HTTPS and GET access from the viewer origin. Serve compressed `.bin` files as binary payloads without an HTTP gzip content encoding. Set `LWV_EU_ROOT` to the public directory containing `latest.json` only after checking the uploaded cycle.

## Data and limitations

* All 74 model levels of QC, QI and T use the native half-level heights. Cloud rendering combines cloud water and 0.23 times cloud ice with a standard density profile. Wind uses three representative U/V layers, averaged in 0.1-degree bins.
* Surface rain and snow water rates use changes in the sum of convective and grid-scale accumulations. DWD's native feed lacks QR/QS profiles. The viewer receives `precipitationProfiles: false` and uses `rainColumns: 1` to estimate rain profiles for atmospheric optics. There is no native falling snow profile. Snow cover is estimated from W_SNOW, with full cover at 5 mm water equivalent. H_SNOW supplies snow depth.
* The two-hour 14 December 2026 18 UTC test measured 45.5 MB of fixed downloads and about 96 MB per forecast hour. A 36-hour cycle is estimated at 3.5 GB in, 1.4 GB packed, and 42,123 output objects plus publication metadata. At twelve-hourly updates, that is roughly 210 GB downloaded and 2.53 million data writes per 30 days. Six-hourly doubles both. Confirm the storage and request budget before enabling public writes.

## Comparing the two ICON grids in flight

With both data roots configured, open the map with `?pair=1` or choose **Compare ICON models**. The map uses the Swiss outline and lists only cycles shared by the two feeds. A comparison keeps Central European time on both grids. The hourly timeline is the common prefix of the two forecasts, normally T+1 through T+33. ICON-EU alone also covers T+34 through T+36.

A switch pauses the forecast clock long enough to load the new volume and, for intermediate times, its interpolation partner. The terrain, drone and camera remain live. Both models have independent frame, surface and wind caches. The flight display and meteogram follow the selected grid. ICON-EU supplies surface rates and rain columns.

For a private build, `LWV_PAIR_PREVIEW` can point to a directory containing matching short runs in `ch/` and `eu/`. The map offers the preview only while there is no common routine run. Reopen the map to switch from a preview to a complete pair. An open comparison stays pinned to its original files. Run `node tests/compare.cjs http://127.0.0.1:18768/live/` with Chrome and playwright-core against a paired build containing at least three hourly forecasts.
