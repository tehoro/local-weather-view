# Forecast fields on Local Weather View

The public viewer uses the read-only tile URLs under https://lwv-fields.neilgordon.workers.dev/ for the rolling European, Swiss and New Zealand forecasts and CAMS. The 13 December 2026 MeteoSwiss demo is stored in the same R2 layout under ch1/2026121300/. It is published once with tools/publish_archive.py, never listed in latest.json and never expired by the publishers. Old Swiss links without a cycle still open the demo. The comparison uses matching European and Swiss cycles.

## Hosted forecasts

The [forecast workflow](../.github/workflows/forecast.yml) runs on standard GitHub-hosted Linux runners. It checks for complete 00 and 12 UTC cycles, skips existing data and serializes work for each model. Each run starts with empty storage. Keep a single writer for each feed. Stop the corresponding schedule before falling back to local publishing.

* `eu` downloads DWD ICON-EU and publishes 36 hourly steps. See [European fields](icon-eu.md).
* `ch1` downloads MeteoSwiss ICON-CH1 and publishes 33 hourly steps. Both ICON feeds keep the latest two cycles.
* `cams` allows nine hours for the upstream forecast. It retains ten cycles plus the pinned demo. The ECMWF account needs the ADS terms, privacy statement and applicable dataset licence accepted. The app falls back to fixed profiles if a tile is missing.

Set the Worker secret `FORECAST` and the repository Actions secret `LWV_FIELDS_KEY` to the same random token. This credential excludes New Zealand. Set `CDSAPI_KEY` to the ADS personal access token. Only the CAMS job receives it. In a fork, change the Worker URL in tools/fields.py before enabling the workflow.

Check [workflow history](https://github.com/tehoro/local-weather-view/actions/workflows/forecast.yml) and the feed's latest.json for freshness. For a manual update choose **Run workflow** on main and select the feed. Enable **trial** to rebuild a current run and compare samples without overwriting it. A newer complete run will publish in either mode. GitHub's own schedule is best-effort: runs can be late or skipped, and GitHub disables public repository schedules after 60 days without repository activity. The [dispatch Worker](../worker/dispatch.mjs) therefore also starts the workflow at the same UTC times from a Cloudflare Cron Trigger. Keep the crons in worker/dispatch.toml identical to the workflow's; a test checks this. When both schedulers start a run, the second waits for the first and finds the cycle already published. The Worker needs the secret `GITHUB_TOKEN`: a fine-grained personal access token limited to this repository with **Actions: read and write** permission. Set it with `npx wrangler secret put GITHUB_TOKEN -c dispatch.toml` in worker/ and renew it before it expires. Failed dispatches appear as errors in the Worker's logs in the Cloudflare dashboard.

## New Zealand

* The existing publish agent exports WRF, keeps the verified release parts on GitHub and assembles them locally for R2. Both the current and previous run remain accessible, including earlier published horizons for open tabs. See ~/Library/Logs/CookStraitWRF/local-weather-view.log.

## Aerosols

The CAMS data cover hours 0 through 60 every three hours, allowing the Global timeline to start between cycles. Each 10° tile has 26 by 26 points including the adjacent edge. The four channels are total optical depths at 645, 550 and 440 nm and level 137 extinction at 532 nm in inverse kilometres. The packed integers are round(8192 log(1 + value)). The viewer decodes before interpolating in space and time. For older runs without a profile, the viewer estimates a scale height from green optical depth divided by extinction, limited to 0.15–4 km. The viewer uses the newest available cycle at or before the model initialisation or Global start. The demo has a pinned CAMS run.

For runs listed in the CAMS index's `profiles` array, `<run>/2/<x>_<y>.bin` supplements the original four channels. The publisher converts surface and pressure-level geopotential to heights using standard gravity. It combines level 137 with 532 nm extinction at 15 pressure levels from 1000 to 100 hPa, ignoring underground levels. Each column is interpolated to 0–16 km MSL at 500 m intervals, holding the surface value below the model terrain and the top value above the highest sample. An empty initial extinction field uses hour three. The gzip payload contains 21 × 26 × 26 × 33 bytes in time, latitude, longitude, height order, encoded as round(20 log(1 + 1000 × extinction per km)). The viewer decodes before interpolation. Profiles follow the camera, with one column for all directions. The 500 m spacing is a rendering grid and does not increase the native vertical resolution. Case studies store those tiles alongside optical depth.

The Worker configuration is worker/fields.toml. Its WRITE secret must match the restricted file ~/.config/local-weather-view/fields on the publishing Mac. Never include this file in a build. R2 stores groups of nearby tiles with an 8192-byte JSON offset table. The uploader checks SHA-256 on write, reads back a sample from each group, then changes latest.json. Hosted jobs reconstruct expired pack keys from the previous index after verifying the new one. Keep WRF publication receipts in .cache/nzmirror.

For a public UI build run node tools/pages.mjs with LWV_SITE_DIR pointing to a staging directory. Use the default CH1 and EU roots and leave the preview root unset. Copy the resulting viewer assets to the gh-pages checkout while preserving its data folders.
