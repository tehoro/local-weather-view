# Local Weather View

**[Explore the public map](https://localweatherview.neilgordon.me/)** · [About & credits](https://localweatherview.neilgordon.me/about.html) · [How it works and how to run the current forecast selector](docs/selector.md)

[Look across Grindelwald from 260 m above the village](https://localweatherview.neilgordon.me/view.html?lat=46.624&lon=8.041&axis=208&step=8&name=Grindelwald&fine=1&height=260&photo=1&bearing=278&pitch=-4&fov=68) with SWISSIMAGE aerial photography ©swisstopo. Aerial imagery loads on demand across Switzerland. Switch it off to compare.

[Paris from the Trocadéro](https://localweatherview.neilgordon.me/view.html?lat=48.86255&lon=2.288&axis=135&pitch=8&height=32&fov=72&step=11&name=Paris) uses simplified building volumes and a model of the Eiffel Tower. Choose **Record video** in Settings and set the start and end times. The video fills the frame with the current view and overlays the forecast readings. High quality renders a 30 fps MP4 frame by frame where supported. Choose Quick for real-time capture. Keep the tab visible, then select **Save video**.

[New Zealand WRF forecasts and automatic publication](docs/new-zealand.md) start at 30 hours and extend to 54 hours at 20-minute intervals for Cook Strait and hourly nationwide.

The scene fills the window. Tap or click the image to hide and restore controls. Drag to look around and pinch or scroll to zoom. Slide two fingers down to rise or up to descend. Shift-drag does the same. Reverse this under Camera & imagery. Slide two fingers horizontally to scrub time. Open the chart for the meteogram and the gear for units, playback and optional motion controls. Bookmarks stay in this browser and select the finest available grid when reopened.

Search by name, enter coordinates or click anywhere in the ICON-CH1 domain. Aim with a second map click. Press Play for smooth transitions at three seconds per hour or choose an hour on the meteogram. Drag the timeline to pause, then use the arrow keys to find an exact minute. Playback settings control speed, hourly stepping, gentle wind-driven cloud texture and dawn and dusk lighting. Copy a link to share the camera position and selected minute. The public map uses the archived forecast for 13 December 2026 from 06:00 to 20:00 CET.

Look towards the Eiger from Grindelwald or the Matterhorn from Zermatt and watch how forecast cloud and falling snow change the view. The browser traces rays through a 3D forecast volume over real terrain.

[Download Grindelwald · Eiger](https://github.com/tehoro/local-weather-view/releases/download/v0.2.1/local-weather-view-grindelwald.html) · [Download Zermatt · Matterhorn](https://github.com/tehoro/local-weather-view/releases/download/v0.2.1/local-weather-view-zermatt.html) · [Architecture and experiments](docs/architecture.md)

![Cloud drifting across the Eiger at 09:00 CET](docs/grindelwald.jpg)

![Morning light on the Matterhorn as rendered from Zermatt at 09:00 CET](docs/preview.jpg)

Open the saved HTML in a WebGPU-capable browser with hardware acceleration. The file works offline. Drag to turn, scroll or pinch to zoom, use the arrow keys to step by one hour and press **R** to face the summit again. Try **09:00 CET** then **13:00 CET** in Grindelwald, or **16:00 CET** in Zermatt.

**Archived forecast** for Sunday 13 December 2026, 08:00–18:00 CET. Each file has a fixed camera location and eleven hours from the 00 UTC ICON-CH1-EPS control run. The forecast does not update. Close flakes illustrate village snowfall over the preceding hour. Clouds and distant snow use instantaneous fields along each ray. Terrain detail is highest around the summit. The 1 km model cannot resolve snow on individual rock faces. This simulation omits buildings, trees, rain shafts and graupel.

## Weather case studies

Open **Settings → Saved views & case studies** in the hosted viewer. Choose the current time, six hours or the entire available timeline, optionally enter a title and download the `.lwv` file. The six-hour window starts at the selected model step and shifts earlier near the end of a run. The estimate uses compressed sample sizes. Case files include camera coordinates and a preview, so share them only with people you want to see the location.

Choose **Open case study** on the map or drop the file onto the map or viewer. The browser checks the archive locally and uses temporary IndexedDB storage to transfer it to the viewer. Keep the downloaded file for later visits. The viewer still needs internet access for the application, terrain, buildings, labels and imagery. For live WRF 1 km and 5 km flights, the viewer starts loading the next forecast section 14 km from the current centre. Cruise waits up to 30 seconds at the local boundary and stops at the model or terrain limit. A saved WRF case uses the active section at save time and cannot fetch adjacent forecasts. A bookmark continues to use available forecasts.

LWV1 stores a JSON index with SHA-256 checksums and binary data. Regional cases retain the original model grid, compressed volumes, surface series and winds. Smooth interpolation needs adjacent times, and WRF volume chunks can span several steps. Global cases store the dated solar timeline and available IFS surface cover. All cases retain applicable CAMS tiles when available. A missing archive field cannot trigger a replacement from the latest forecast.

## Run the original Zermatt example locally

Use Node 24 and Python 3. The viewer has no package dependencies.

```sh
npm test
npm run build
npm run serve
```

Visit [the local site](http://127.0.0.1:18746/) or open `dist/local-weather-view-zermatt.html`. The hosted version can copy a link with the current camera and time. Serve the contents of `web/` over HTTPS for remote use. Keep the gzip files as raw binary assets without HTTP Content-Encoding. The app decompresses them itself.

For the optional browser test, install playwright-core locally with `npm install --no-save --no-package-lock playwright-core`. With Chrome installed, the server running and the offline build ready, run `node tests/browser.cjs` in another terminal.

## On-demand forecasts

The [local map selector](docs/selector.md#current-forecasts-on-your-own-machine) loads recent forecast hours on request. The optional [Grindelwald generator](docs/architecture.md#local-grindelwald-trial) can retrieve a selected run and build a standalone view on the first local browser request. A fresh run can require hundreds of megabytes per hour on the server. No background downloader runs.

## Roadmap

1. Reduce cold-start transfers and evaluate versioned public forecast updates.
2. Open a Local View from a [Weather Explorer](https://weatherexplorer.neilgordon.me/) map selection. Keep the viewer usable independently.
3. Add optional movie export with forecast timestamps.
4. Add regional providers as suitable open model and terrain data become available.

## Code and data

[MIT](LICENSE) covers the code, including snow shading adapted from Neil Gordon’s Weather Explorer. The data retain their own terms. Keep the following credits with derived views.

* [EOxCloudless](https://cloudless.eox.at/) by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016), CC BY 4.0 via [EOX Maps](https://maps.eox.at/).
* © IGN France, December 2026. [BD ORTHO®](https://www.data.gouv.fr/datasets/bd-ortho-r) and [BD TOPO®](https://www.data.gouv.fr/datasets/bd-topo-r), Licence Ouverte 2.0. Photographs are reprojected and shaded. Buildings are simplified.
* Source: [MeteoSwiss](https://opendatadocs.meteoswiss.ch/general/terms-of-use) — ICON-CH1-EPS under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), processed and rendered by Local Weather View
* [©swisstopo](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices) — SWISSIMAGE background (CNES, Spot Image, swisstopo, NPOC), swissBOUNDARIES3D and swissALTI3D
* Regional terrain [COP-DEM](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
