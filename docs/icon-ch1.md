# Rolling ICON-CH1 forecasts

The viewer retains MeteoSwiss's 13 December 2026 00 UTC demonstration in R2 under `ch1/2026121300/`, published once from the original `weather/` tree with `tools/publish_archive.py`. Builds without a CH1 data root read a local `weather/` copy instead. The publisher operates in `.cache/ch1/` and never expires the demonstration cycle. The rolling feed has its own root. The map lists the most recent two complete runs and the demonstration when the feed is configured.

## Cadence and size

The default selects the 00 and 12 UTC control forecasts. The optional macOS agent checks every 30 minutes, including after user login. It skips cycles that have already been packaged, selects the newest complete eligible cycle in the preceding 24 hours and retries on subsequent checks. A missing variable or a failed export leaves the previous forecast in place. Forecast steps are hourly from T+1 to T+33. Accumulated precipitation starts at zero at T+0.

A two-hour build from 14 December 2026 at 18 UTC covered all 1,147,980 cells in 165 tiles and used 2.02 GB of input including constants and wind layers. It produced 186 MB including a 79 MB grid. Extrapolating the hourly portion gives roughly 30 GB downloaded and 1.84 GB served per 33-hour run. Two runs a day imply roughly 60 GB of downloads per day, 3.7 GB stored for two runs and about 5.5 GB during a rollover. Compression varies with the weather. The original demonstration is additional. Allow at least 40 GB of local scratch space. A computer that is asleep or logged out can miss cycles.

## Local operation

Use Python 3.11 or later with the packages in `tools/requirements.txt`. From the repository root, the following commands test the publisher, build a limited local sample, run one complete update, and generate an inactive agent definition, respectively.

```sh
.venv/bin/python tests/test_ch1.py
.venv/bin/python tools/publish_ch1.py --sample-hours 2
.venv/bin/python tools/publish_ch1.py --every 12
.venv/bin/python tools/publish_ch1.py --every 12 --plist
```

The second command creates `.cache/ch1/sample-2/site/`. The normal output is `.cache/ch1/routine/site/`. Both contain `latest.json` and immutable `YYYYMMDDHH/` directories. Samples cannot be uploaded by this tool. A specific available cycle can be selected once with `--run YYYYMMDDHH`. The tool rejects attempts to move the index backwards. To change eligible cycles, use `--every 3`, `--every 6` or `--every 12`.

The generated plist is inert until bootstrapped. For a user-level Mac installation, use the following commands only when the routine downloads are intended. The job starts immediately. Logs are in `.cache/ch1/publisher.log`.

```sh
label=me.neilgordon.localweatherview.ch1
mkdir -p "$HOME/Library/LaunchAgents"
cp ".cache/ch1/$label.plist" "$HOME/Library/LaunchAgents/$label.plist"
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/$label.plist"
```

To stop and disable it, run `launchctl bootout "gui/$(id -u)/me.neilgordon.localweatherview.ch1"` and move its plist out of `~/Library/LaunchAgents/`.

## Optional static hosting

The uploader requires a configured rclone remote supporting object uploads, listing, verification and deletion. Use one publisher per dedicated prefix ending in `/ch1`. Add `--remote store:bucket/ch1` to the full update or plist command. Keep the credentials in the publisher's rclone configuration. Serve the prefix via HTTPS, permit GET from the viewer origin with CORS, and serve the gzip-compressed binary files as opaque bytes with no HTTP Content-Encoding. The viewer decompresses them itself. Set `LWV_CH1_ROOT` to the corresponding public URL when building the viewer.

The publisher uploads a dated directory, checks file sizes and only then replaces and rereads `latest.json`. The index requires revalidation while dated assets may be cached. Keep the publisher's `receipts/` directory. It records exactly which objects were uploaded. After confirming the remote index still matches, cleanup only removes recorded names from cycles older than the previous run. Unrecorded objects and interrupted partial uploads may require manual review. Keep the original demo in its separate tree when rebuilding the viewer.

Source data are the [MeteoSwiss control forecasts](https://data.geo.admin.ch/api/stac/v1/collections/ch.meteoschweiz.ogd-forecasting-icon-ch1). Keep [MeteoSwiss attribution](https://opendatadocs.meteoswiss.ch/general/terms-of-use) with all distributed forecast products.
