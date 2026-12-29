# Historical weather service

The Pages build serves the map, viewer and five example pairs under `era-trial/`. The source files in `examples/` contain weather data. See [provenance and attribution](../pages/era5.html) for ERA5, CAMS and the distinction between saved examples and custom archive requests. Dataset terms apply separately from the viewer code licence.

The Pages build includes three small <code>*.sea.json</code> files with ERA5-Ocean via Open-Meteo. Each has 25 UTC timestamps including the following local midnight. Saved and requested days both use combined wave height, mean direction and period. The browser queries the Marine API with <code>models=era5_ocean</code> for other coastal days when the ocean is in view. Missing values leave only local wind waves. The Lambda and historical weather cache are unchanged. See [marine credits](../selector/about.html#marine).

## Build and review

Run these from the repository root with Node 24 and a clean output directory.

```sh
npm ci
npm test
node --test time-machine/coordinator/check.mjs time-machine/coordinator/*.test.mjs
node time-machine/check-motion.mjs
node time-machine/check-surface.mjs
npm run build
node tools/pages.mjs --fixture
node tests/history-build.mjs
npm run test:boot
node tests/history-browser.mjs
```

The last two checks require Chrome. The history test uses ordinary terrain downloads, WebGPU and an offline fixture for the archive response. It never requests a new day. The standalone offline build does not offer online archive processing. Do not publish a build containing the placeholder in `verify-day.mjs`. Supply the public widget identifier via `LWV_TURNSTILE_SITE_KEY` when running `node tools/pages.mjs`. Never put the verification secret in the Pages build.

## Routing and operations

Keep the public site on GitHub Pages. At public cutover only, check that history-api.neilgordon.me is free and attach the API Worker there via its custom domain. Allow the exact Pages origin via VIEWER_ORIGIN. Register the viewer host with Turnstile. Check credentialed day requests and ticketed downloads from Pages before enabling the public viewer. The fixture build is for tests only. The invitation and static-site wrapper used during private testing are separate from this Worker.

- POST `/time-machine/api3/day` submits the requested grid, time and place. A signed, HttpOnly reader cookie is set on the first valid day response and expires at midnight UTC. The Worker creates daily browser and network identifiers with a separate random `READER_SECRET`. Configure that secret and `TM_TURNSTILE` in the API Worker. Register the exact viewer hostname for the widget.
- GET `/time-machine/api3/{key}/{offset}` returns progress. GET `/replay/{key}/{run}/{part}` or `/replay/{key}/legacy` requires a short-lived read ticket. The relay binding handles these reads internally. The placeholder hostname in the binding request is not a DNS target. Usage, operations, login and static files have no public API route.
- Bind METER and RELAY to the same existing coordinator service. Its Wrangler sample uses illustrative names. Preserve the deployed Worker name, Durable Object class, instance name, migrations, bucket and signing key on upgrade. Changing them can discard access to the ledger, valid tickets and cache renewals. Preserve any separately managed legacy clients during migration.
- Only the coordinator needs the invoke-only AWS credential in `INVOKE` (JSON fields `name`, `id`, `secret`) and the relay signing secret `KEY`. The Lambda package uses Python 3.12 on Linux x86_64, the modules in `lambda/` and their dependencies, handler `job.execute`, 2048 MiB and 180 seconds in us-west-2. Substitute the real HTTPS relay host for `REPLACE_WITH_RELAY_HOST` in the packaging copy. The Lambda posts signed batches to the relay. Never commit credentials.
- Keep R2 private with seven-day expiry under `day/`. The coordinator renews recently used days before physical expiry. Logical cache lifetime is seven days from last access. For the same key only lookup and admitted work are shared. An admission refusal is returned to the requesting browser alone.
- Configure 60 starts per minute per network including cache checks. Daily limits are 10 new days per browser, 20 per network and 50 overall, reset at midnight UTC. Only a cache miss needs Turnstile. The coordinator allows one active job per browser, two overall and four batch calls per job. Process restarts can forget active work. This is not a reserved Lambda concurrency limit.
- The monthly estimate is 180,000 GB-seconds. Each call reserves 370 GB-seconds before dispatch. Missing duration reports and unsent batches can retain their reservation. Monitor AWS billing and Cloudflare usage separately. To stop new work set `PAUSE_NEW=1` on the coordinator. Verify cached and bundled examples and ordinary forecasts still open. Roll back Pages to v0.7.6 if needed and preserve the ledger and bucket.
