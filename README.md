# Local Weather View

**[Open the map](https://localweatherview.neilgordon.me/)** · [Watch the 2 min 15 s tour](https://localweatherview.neilgordon.me/?tour=1) · [Controls](pages/controls.jpg) · [Sources and credits](https://localweatherview.neilgordon.me/about.html) · [Release v0.8.21](https://github.com/tehoro/local-weather-view/releases/tag/v0.8.21) · [How it was built](docs/history.md)

What might the view from a mountain pass look like when the cloud rolls in? Local Weather View lets you stand at a point on a map, look in any direction and play the forecast through time. You can also fly a virtual drone through the scene. The browser draws the landscape and weather in 3D using WebGPU.

## v0.8.21 · Cloud optics, European scenery and coastal depths

In forecasts and Time Machine, open **Atmospheric optics** to find nearby fogbows, glories and Brocken spectres in model clouds. Look away from the Sun towards sunlit mist. For the observer’s shadow, use an eye height of about 2 m.

Wallonia gains aerial photography. More European locations stream building footprints where detailed regional models are unavailable. Waves use 156 additional depth tiles along selected US, Canadian, Australian, French and British coasts. Satellite depths supplement coverage where available, with estimated slopes filling gaps. Depths are approximate and unsuitable for navigation. See [sources](https://localweatherview.neilgordon.me/about.html#coastal-depths).

## v0.8.20 · Rain and Time Machine playback

Live forecasts and Time Machine show shorter rain streaks, with more visible drops in downpours and lighting that follows the scene. The surface rain rate helps estimate intensity near the ground where airborne liquid rain is present. That influence fades with altitude. These are visual estimates and leave the weather readings unchanged.

Rain updates independently of the landscape, aiming for 30 updates per second during playback or camera movement and up to 60 when still. Time Machine can reuse terrain intersections while the camera stays fixed. A changed viewpoint or new terrain triggers a fresh calculation.

## v0.8.19 · Live aurora forecasts

Open a forecast and look for **Aurora** above the scene. It appears automatically when the current location has a potential viewing window. Green marks show when to look. Choose **Best time** to jump ahead, **Find aurora** to aim the camera or **Nearby** to compare cloud conditions within 40 km. Switch between **Naked eye** and **Camera**, or turn off **Motion**.

NOAA SWPC’s short-range OVATION oval and three-hour Kp guidance cover available forecast times up to 72 hours ahead. At the selected time we use the regional model’s cloud layers where available. Timeline marks, Best time, Nearby and clear-sky locations use separate Open-Meteo guidance. The ratings are qualitative and the moving curtains illustrative. [Forecast methods, credits and privacy](https://localweatherview.neilgordon.me/about.html#live-aurora).

The public feed uses the two read-only routes in `worker/aurora-feed.mjs` deployed with `worker/aurora-feed.toml`. The viewer continues without auroras if the service is unavailable.

## v0.8.18 · Aurora in Time Machine

[Compare Fairbanks and Dunedin](https://localweatherview.neilgordon.me/aurora.html) or choose a historical night on the map. Open **Aurora** to compare **Naked eye** and **Camera**, freeze the curtains or inspect the available observations. Keep Stars on. Clouds and daylight affect visibility.

The oval uses historical magnetic coordinates, Kp and, where available, solar wind and magnetic field measurements. Fine structure and colour are illustrative. See the [methods, credits and limits](https://localweatherview.neilgordon.me/about.html#aurora) and [data notes](time-machine/aurora/README.md).

## v0.8.17 · Firefox and Zen compatibility

This patch fixes a water shader error that could prevent coastal scenes, including the Auckland fireworks, from opening in Firefox and Zen. It preserves the existing wave pattern.

## Auckland Sky Tower fireworks

[Share the Auckland fireworks countdown](https://localweatherview.neilgordon.me/view.html?fireworks=1) when New Year is in the forecast. The player opens paused at 23:59:50 NZDT. Portrait phones show more of the harbour reflections.

On phones, use the compact bar at the bottom. Tap the speed to cycle through 1×, 5× and 20×. Tap **•••** for the slider, wind and viewpoint controls.

The viewer now prepares harbour reflections even when Auckland buildings load late. This lets it reuse the skyline during playback. If reflection setup fails, the viewer keeps adaptive resolution enabled.

When the forecast spans New Year in Auckland, choose **Auckland · New Year fireworks** on the map. The camera starts 2 m above the harbour. Turn towards the Sky Tower with Buildings enabled to find the same button from other nearby viewpoints.

Tap **New Year fireworks** and press **Play** for a ten-second countdown. The five-minute simulation starts at midnight local time. Model winds carry the smoke and the harbour reflects the bursts. Watch in real time or at 5× or 20×, scrub by the second, jump to the finale or switch between close-up and harbour views. Closing the panel restores the previous forecast time.

## v0.8.12 · European aerial photography and buildings

Live forecasts and Time Machine now use regional aerial imagery in the Netherlands, nine German states and Flanders, plus a small central Luxembourg City sample. The opening map shows approximate coverage. The viewer requests imagery as needed and retains wider imagery if a service is unavailable. Luxembourg’s 2025 crop ships with the site. The new layers need no additional R2 storage.

In Belgium and Luxembourg, areas beyond existing city coverage can now use OpenStreetMap footprints with estimated buildings. The [map data directory](https://localweatherview.neilgordon.me/about.html#map-sources) lists providers, coverage and limitations. Historical weather uses modern scenery.

## v0.8.11 · European buildings and Time Machine rain

With Buildings enabled, live forecasts and Time Machine load nearby roof geometry as you fly. The Netherlands uses 3DBAG, Bavaria uses its state LoD2 model, and Vienna and Linz use municipal data. Bonn has a local set of estimated roofs. Where the usual city coverage is missing in Germany and Austria, including Innsbruck, OpenStreetMap footprints provide simpler buildings with estimated heights. Historical scenes show the modern landscape. Detailed tiles can take time to arrive and individual buildings can be missing.

Time Machine now uses the local hourly surface rainfall to supplement unusually weak rainwater samples near the camera. The adjustment fades from 100 to 500 m above ground. It can show drops during a lull in an intermittent shower. It leaves the reported weather and live forecast rain unchanged.

The [survey Worker](worker/euro-roofs.mjs) fetches allowlisted sheets on demand, compresses geometry and uses temporary edge caching. Deploy it with worker/euro-roofs.toml and configure your viewer origin and endpoint in the Worker and pages/roof-worker.mjs. No new R2 dataset is needed. The Dutch viewer also uses mapped water to distinguish low land from open water.

## v0.8.10 · Breaking waves and backwash

Live forecasts and Time Machine now keep the swell moving more steadily as wind and sea conditions change during fast playback. Breaking foam follows the main crest and disperses sooner. The returning wash is fainter and stays closer to the waterline.

Try an exposed coast such as Cape Foulwind. Press Play to watch the weather change, or turn on **Layers → Animate waves while paused** to watch individual breakers at a fixed forecast time.

The wave data sources are unchanged. Local breaking and backwash are visual estimates.

## v0.8.9 · Rain in open air

Live forecasts and Time Machine show more raindrops, especially larger ones passing close to the camera. With **Settings → Weather & sky → Show rain haze and drops** enabled, try looking towards a dark hillside. In Adaptive quality the background sharpens in stages after a pan so the rain can keep moving.

The viewer estimates seven diameter bands from 0.55 to 6 mm using a Marshall–Palmer distribution. It uses rainwater at camera height and gives the surface rate less influence as you climb. Drop speeds depend on diameter, with motion slowed for visibility. The number drawn is a limited visual sample. These effects leave model precipitation rates unchanged.

## v0.8.8 · Clearer cliffs and rock outlines

Live forecasts and Time Machine sample steep terrain more closely to reduce jagged edges and gaps below narrow summits. Zooming in also helps the viewer pick out small rock stacks near the camera. Both changes use the existing elevation data.

## v0.8.7 · Breaking waves and video recording

In live forecasts and Time Machine, incoming swell now breaks into irregular patches of foam even in light winds. The viewer limits excessive bending around reefs and fades residual foam smoothly from one wave to the next.

**Camera → Record video** starts at the time you are viewing. The end defaults to the next listed time, even if you start between forecast steps. For example, at 11:14 am on a 20-minute timeline the end defaults to 11:20 am. Change either time or select **Full timeline**. At the last time, choose an earlier start before recording.

### Coastal waves

Wind waves respond to local wind, fetch and duration. Short swell spreads over a wider range of directions and loses more energy behind headlands. In strong winds the crests break up irregularly. Limiting the shift of each crest over shallow reefs reduces persistent dotted lines and rings.

With the timeline paused, water motion now follows elapsed seconds. The viewer uses wave period and estimated water depth to vary crest spacing. At low frame rates it softens rapid ripples to reduce apparent backwards motion.

### Playback and optional water motion

In live forecasts and Time Machine, pause the timeline and select **Layers → Animate waves while paused**. Try the Auckland waterfront at night with Lights and Buildings on. The reflected lights move while the skyline stays sharp. The option starts off and uses extra battery when enabled.

Adaptive adjusts the drawing width during playback and flight using frame times and GPU timings where available. During motion the renderer can draw clouds separately, reuse selected atmospheric samples for one frame and simplify distant terrain shadows and water. Paused water uses a full-resolution shoreline mask and refreshes at up to 12 fps. If drawing slows down, Adaptive reduces water resolution independently of the rest of the scene. Fixed widths and exports retain their selected resolution.

### Coastal data

Live forecasts and Time Machine use detailed terrain where available to place breaking waves. Smoothing the depth estimates reduces steps along the beach. A limit on refraction and on changes in wave direction and spacing helps crests keep moving forward during fast playback. Foam follows the breaking crest and a thin wash retreats at the waterline.

**Time Machine** uses the same combined sea state for saved examples and custom dates wherever available. It uses hourly ERA5-Ocean significant wave height, mean period and direction from [Open-Meteo](https://open-meteo.com/en/docs/marine-weather-api). These combine swell and wind waves, so the renderer reduces overlapping wind waves while keeping fine wind ripples. The 0.5° offshore grid cannot resolve a beach or harbour. Shelter, refraction and breaking are estimated locally. Try [Cyclone Gabrielle off Napier](https://localweatherview.neilgordon.me/view.html?era=gabrielle&step=8&bearing=142&height=58&pitch=-18).

The Wahine storm, Cyclone Gabrielle and Auckland smoke examples include wave data for the starting area. Other historical coastal requests can send the approximate camera position and time range directly to Open-Meteo. Missing wave data leaves local wind waves active. ERA5-Ocean is generated using Copernicus Climate Change Service information via [ERA5 single levels](https://doi.org/10.24381/cds.adbb2d47).

**Live forecasts** use the first swell component from Météo-France MFWAM (about 8 km) via Open-Meteo, generated using [E.U. Copernicus Marine Service Information](https://doi.org/10.48670/moi-00017). The browser checks for ocean in the viewing direction before fetching data. Secondary swell and model wind waves are excluded. The viewer checks for land between nearby water and incoming swell, so sheltered bays receive less surf.

Select a live coastal forecast, look towards a beach and press **Play**. The main ocean swell can cross wind waves. Near shore, crests turn and compress, break into patches of foam and wash back down low beaches. Use **Settings → Animate waves** to control movement. The position of breakers is illustrative. Tides and currents are omitted. Aerial imagery may contain static foam.

The browser requests hourly swell height, direction and period for the vicinity of the camera from the [Open-Meteo Marine API](https://open-meteo.com/en/docs/marine-weather-api) (CC BY 4.0). These data can come from a different run than the weather. See [marine providers, adaptations and privacy](https://localweatherview.neilgordon.me/about.html#marine). Wind waves continue without swell if the service is unavailable. Inland lakes use wind waves alone. The free API is for non-commercial use subject to [usage limits](https://open-meteo.com/en/terms).

New Zealand Coastal Elevation was accessed on 27 December 2026 from https://registry.opendata.aws/nz-coastal. Licensed by Toitū Te Whenua Land Information New Zealand for re-use under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/). The viewer fetches nearby compressed depth tiles only. It uses resampled survey depths where available and approximate coastal slopes elsewhere. This is a visualisation and is unsuitable for navigation or water safety decisions.

Time Machine lists years in ascending order. In **Camera → Record video**, choosing a start sets the end to the next available time slot. Adjust it to make a longer recording.

## Time Machine in 0.8.0

Choose **Time Machine** on the map to explore past weather. Start with a saved day, or pick a place and a local date. Custom days open at local noon. Try the Wahine storm at 9 am NZST on 10 April 1968 and drag the timeline back towards dawn. **Save view** remembers the date, time and camera. Historical views do not support downloading a weather case study.

The [ERA5 reanalysis](https://doi.org/10.24381/cds.adbb2d47) estimates weather on a roughly 31 km grid. Terrain, buildings and imagery show the modern landscape. The simulated waves use the local wind and the same sunlight and night reflections as forecasts. They do not reproduce measured sea conditions. Saved examples and cached views use no new extraction allowance. See [data and credits](pages/era5.html) and [how the service works](time-machine/README.md).

## New Zealand coastlines in 0.7.6

**New Zealand shorelines.** When a wide view looks out over water from the coast, the viewer keeps detailed LINZ aerial imagery on the nearby beach and streets. Zoom in to focus on the far shore. The viewer also filters out trees and shrubs rooted within 40 cm of sea level to reduce stray vegetation in the water. This can hide some real vegetation on very low ground.

## Earlier improvements

**Night reflections on moving water.** Look towards a waterfront after dark with **Layers → Lights** and **Buildings** enabled. Reflections of lit buildings and shorelines follow the same simulated waves as sunlight and moonlight. Try Wellington Harbour, Auckland or Queenstown. Press Play to see the reflections move, or pause to inspect a single frame.

The renderer reuses local wave slopes and estimates the effect of smaller ripples at a distance. Where wave data is unavailable, reflections still use local wind speed. The lights and reflections are illustrative.

**Pause for a sharper view.** Wind waves pause with the timeline by default. Adaptive quality can finish a detailed frame without continuously redrawing the sea. Move the camera or scrub to another time and the water still responds to the new wind and viewpoint. Press Play to resume wave motion. Exported videos retain wave animation when enabled.

**Offshore waves and reflections in live forecasts** follow winds over the water, even when you look out from land. Waves, whitecaps and blowing spray remain visible farther offshore. Face the setting Sun from a headland to watch its reflection stretch across distant waves. Try the same view from lower down.

The [water renderer](web/wind-water.mjs) samples forecast 10 m winds on a 9 × 9 grid at 2 km intervals around the camera. It prefers nearby water cells and falls back to local surface winds where coverage is limited. It reuses loaded WRF data. Other forecasts can request additional surface tiles. Recent winds and the distance to land upwind help distinguish sheltered water from exposed sea. Beyond the grid, the renderer uses the outer samples in that direction.

Wind waves apply to the sea and mapped New Zealand lakes. Narrow islands and sheltered inlets may be missed.

Disable **Settings → Animate waves** to keep the water still during playback too. Motion starts paused when the device requests reduced motion.

## Falling snow in 0.7.1

**Falling snow in live forecasts** now responds to both the snow in the air at the camera and the snowfall rate near the ground. Look towards a distant ridge as a shower moves in. More flakes cross the foreground and fine snow softens the ridge. Fly higher and the influence of the surface rate fades away between 75 and 400 m above ground.

The snow reading is the average rate of water equivalent over the preceding interval. A reading of 1 mm/h means the falling snow would yield 1 mm of water in an hour at that rate. A shower may already have moved on, or snow may be falling above rain at the surface.

In Settings, use **Show flakes and drops** to toggle the effect or **Animate flakes and drops** to pause the motion. The [renderer](web/precipitation.mjs) estimates the mix of flake sizes using the Scott distribution in [Zhang et al. (2013), Table 2](https://doi.org/10.5194/acp-13-10005-2013). Individual flakes and visibility are illustrative. The underlying forecast and snow cover are unchanged.

## Cinematic flights in 0.7.0

[Try a flight over Petone](https://localweatherview.neilgordon.me/view.html?nz=1&name=Petone&lat=-41.227979&lon=174.888013&axis=294&bearing=294&pitch=-33&height=290&fov=64&photo=1&buildings=1&spacing=20&step=8&drone=1&flights=1) or open **Drone → Flights** in a view.

- **Orbit** lets you tap a point on the ground and circle it. Set the radius, height, direction and angle.
- **Waypoints** lets you join up to 16 camera views. Fly to each one and choose **Add view**, or use **Plot on map**. New map points inherit the previous altitude above sea level. Select a waypoint to adjust it.
- **Preview** lets you pause, scrub and edit before recording. Longer routes load new terrain and weather within the flight limits. Check clearance around buildings and trees. Plans are saved locally in this browser for the starting view.

Choose 5 seconds to 4 minutes for the flight. The camera moves at the selected forecast time. For changing weather at a fixed viewpoint, use **Camera → Record video**.

Photos and videos carry compact source credits. Both video modes add four seconds of credits after the selected duration. PNG, JPEG and MP4 files also carry source details in their metadata. Keep the credits when sharing. See [Sources and reuse](https://localweatherview.neilgordon.me/about.html#sources).

## New Zealand roads, bridges and terrain in 0.6.20

Fly along [Transmission Gully](https://localweatherview.neilgordon.me/view.html?nz=1&name=Transmission+Gully&lat=-41.153&lon=174.878&axis=222&bearing=222&pitch=-23&height=78&fov=72&photo=1&buildings=1) to see the motorway meet the viaduct. With **Aerial imagery** on, nearby road decks use the same photography as the approaches. The imagery now stays aligned with the terrain and bridges on long flights across New Zealand.

LiDAR profiles smooth bumps along roads and railways while retaining hills and bends. This release adds 66 crossing sections, improves 601 bridge ends and repairs 1,351 short dips. It also removes selected obsolete building outlines and keeps trees clear of more carriageways. Imagery and surveys can be years apart. Some junctions, steep banks and narrow crossings still look uneven.

The [terrain loader](pages/highway-grade.mjs) fetches nearby profiles as it prepares the 2 m terrain and falls back to the original terrain if data is unavailable. The [derived road and rail database](https://github.com/tehoro/local-weather-view/releases/download/v0.6.20/nz-road-profiles-v1.zip) includes 7,179 compressed cells, a range index, format notes and the crossing corrections. Alignments © OpenStreetMap contributors via Geofabrik, ODbL 1.0. Heights adapted from LINZ LiDAR, CC BY 4.0. See the source links below.

## New Zealand crossings

**New Zealand bridges.** Fly across the braided river at [Rakaia](https://localweatherview.neilgordon.me/view.html?nz=5&name=Rakaia&lat=-43.743903&lon=172.03472&axis=82&bearing=82&pitch=-12&height=51&fov=82&photo=1&buildings=1) to see the road and railway side by side. Follow the North Island Main Trunk over the forest at [Hāpuawhenua](https://localweatherview.neilgordon.me/view.html?nz=5&name=H%C4%81puawhenua&lat=-39.387039&lon=175.398649&axis=22&bearing=22&pitch=-21&height=93&fov=77&photo=1&buildings=1), or explore the motorway junction in central [Auckland](https://localweatherview.neilgordon.me/view.html?nz=5&name=Auckland&lat=-36.86036&lon=174.754328&axis=62&bearing=62&pitch=-15&height=89&fov=78&photo=1&buildings=1). The **Buildings** button in **Layers** includes nearby bridge decks and is on by default.

The original bridge database contains 11,425 mapped sections across New Zealand, including 8,623 road, 1,023 railway and 1,779 pedestrian and cycle sections. The last group includes 148 boardwalk sections and 10 suspension spans. One bridge can have several sections. OpenStreetMap supplies the alignments. Comparing LINZ 1 m surface and terrain heights gives an estimated deck profile. Where the evidence is weak, the original terrain remains. Widths, markings, cables and supports are illustrative. Do not use these models for navigation or clearance measurements.

Bridge data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Geofabrik](https://download.geofabrik.de/australia-oceania/new-zealand.html), 23 December 2026. Elevations adapted from Toitū Te Whenua Land Information New Zealand, [DSM](https://data.linz.govt.nz/layer/122082/) and [DEM](https://data.linz.govt.nz/layer/121859/), CC BY 4.0. [Download the derived bridge database](https://github.com/tehoro/local-weather-view/releases/download/v0.6.19/nz-bridges-v1.zip) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The archive includes the range index and format notes for the [viewer](web/nz-bridges.mjs) and [tile service](worker/residential.mjs).

## Swiss scenery in 0.6.18

**Geneva and Marchissy, Switzerland.** On the map, tap **3D buildings**, then **Geneva → WMO headquarters** or **Marchissy → Village and temple**. Geneva’s WMO headquarters has curved glazing, a lower conference wing and rooftop solar arrays. In Marchissy, fly over the village and out to the farms. Turn on **Layers → Labels** for nearby road names and keep aerial imagery on for mapped roads, tracks and paths.

The Swiss scenery adapts [swisstopo](https://www.swisstopo.admin.ch/en/landscape-models) building, elevation, boundary, imagery and topographic data © swisstopo. The WMO detailing, façade finishes and some roof profiles are approximations. See the [survey notes](pages/swiss/README.md).

## New Zealand scenery in 0.6.17

**Clearer foreground on New Zealand flights.** [Fly over Petone](https://localweatherview.neilgordon.me/view.html?nz=1&name=Petone&lat=-41.227979&lon=174.888013&axis=294&bearing=294&pitch=-33&height=290&fov=64&photo=1&buildings=1) and look down towards the streets. The most detailed aerial imagery now covers more of the ground close to the drone. A wider patch fits into the same GPU texture.

With **Settings → Terrain & imagery → Aerial imagery** on, the viewer uses nearby map data to bring out roads, footpaths and grass verges across New Zealand. It adjusts the photograph to preserve markings, trees and shadows. Coverage varies and most widths are estimates. If street data are unavailable, the photograph still works.

Street data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Geofabrik](https://download.geofabrik.de/australia-oceania/new-zealand.html), December 2026. The [derived street database](https://github.com/tehoro/local-weather-view/releases/download/v0.6.17/nz-streets-v1.zip) is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Build the tiles](tools/nz-streets.py) from the NZ extract. The browser fetches nearby tiles on demand.

## Mountain ridges in 0.6.16

**Smoother mountain ridges.** A long drone flight from a valley to a mountain could make nearby slopes appear to climb in little steps. Each new terrain patch now stores heights relative to its own centre, preserving fine elevation changes without increasing texture memory.

## Drone flights in 0.6.14

- **A map for drone flights.** The inset above the controls shows your starting point, flight trail and field of view. Tap it to hover and open the larger map. Drag or pinch to explore, then tap a destination and choose **Move here** to jump there at the same height above ground.
- **Weather on the map.** In a live forecast, choose **Cloud** for an estimate of cloud overhead, or **Rain & snow** for surface precipitation. Adjust the opacity to see the roads beneath. Tap a point for a reading, then scrub or play the forecast to see how conditions change. The overlays follow the map as you pan and zoom.
- **Take the selected time into flight.** Choose **Back to flight** or **Move here** to use the time on the map. **Reset time** restores the time you opened it. The main timeline also has shortcuts to **Now**, sunrise and sunset when available.
- **Fly farther.** **Limits** shows the model boundary in orange and the flight limit in dashed blue. Use **Model** or tap beyond a limit and choose **Options** to start a new flight with an available forecast for that time or with clear skies.
- **Smoother flight.** **Hold AGL** follows the broad shape of the land so small bumps and dips cause less camera movement. Tap the scenery to hide or bring back the controls and inset. Cruise continues with the controls hidden.

[Try a flight over the Kāpiti Coast](https://localweatherview.neilgordon.me/view.html?nz=1&lat=-40.957&lon=174.978&axis=190&bearing=190&height=100&pitch=-1&fov=85&spacing=20&step=10&drone=1) · [Drone map guide](https://localweatherview.neilgordon.me/about.html#drone-map)

## Playback and recording in 0.6.13

- **Sharper playback.** Detailed can reach 1280 pixels wide when the device has sustained spare capacity. The viewer adjusts separately for playback and camera movement. Pause or finish scrubbing to let the image sharpen to 1920 pixels.
- **Local dates on the timeline.** Look for day changes and a Now marker when the forecast includes the current time. Drag to see the date, time and time zone at the viewpoint.
- **Shorter recordings.** In **Camera → Record video**, choose **Next 6 h** from the selected time, **Today** at the location or **Full timeline**. You can adjust either end before recording.
- **Small screens and recovery.** Credits have their own row on narrow screens. If the graphics device disconnects, the viewer can reopen the same view once in 90 seconds. It skips automatic recovery during flight, capture and pending downloads.

The build now checks that lighting and optics stay consistent across rendering paths. See the [architecture notes](docs/architecture.md) for the browser and rendering tests.

## Moonrise in 0.6.12

**Moonrise behind a ridge.** Mountains, buildings and trees now hide the soft glow around the Moon wherever they block the sky. The glow stays visible on the sky side of a silhouette as you pan, play the forecast or export a photo or movie.

## Playback and video improvements in 0.6.11

**Faster video exports and lighter playback.** Play the forecast from a fixed viewpoint or choose **Camera → Record video**. The viewer can reuse the distance and slope of the ground while clouds, sunlight, snow and shadows change. Moving the camera or changing resolution refreshes the terrain calculation automatically.

- On devices with limited memory, ICON over New Zealand and Australia now favours loading a window around the selected time. Scrubbing back and forth keeps recent hours handy. Your saved **Preload entire forecast** preference still applies.
- Terrain and weather start loading together. The viewer reuses forecast grid calculations, skips empty rain and snow textures and postpones allocating the full night sky until needed.
- High-quality recording can process one frame while reading the next. Keep the tab visible. Where supported, the viewer asks the device to keep the screen awake until recording ends.

### Rain rendering in 0.6.10

Rain in ICON-EU and global ICON views now follows the forecast rain field without an added vertical texture. This removes artificial spokes that could appear when looking up through showers. The rainbow calculation and finder are unchanged.

### Finding rainbows in DWD ICON

**Rainbows and Find a Rainbow** now work with ICON-EU and global ICON over New Zealand and Australia. Open Atmospheric optics, turn on Rainbows and choose **Find Rainbows** with clouds and rain enabled.

Results marked **Estimated rain** use DWD’s total rainwater in each atmospheric column, hourly grid-scale and convective rainfall, cloud and temperature to estimate where liquid drops occur. The viewer and finder share this estimate. Individual showers can be misplaced or missed, especially on the 13 km grid. Older forecasts without the extra fields retain surface precipitation only.

## Atmospheric optics

Look for a pale 22° ring around the Moon, a coloured halo around the Sun or bright sundogs on either side. Tap **Atmospheric optics** beside **Layers** in a supported forecast. Tap **Rainbows** or **Halos & sundogs** to switch each effect on or off, or choose **Find ›** beside the one you want.

The search runs in your browser using the active forecast. Start within 50 km of the camera and choose **Extend to 80 km** to search farther. Select a result to jump to its local time, location and viewing direction. Open the same finder again to try another suggestion, return to **Original view** or **Search from here**. Keep clouds on. Rainbows also need rain enabled and a model with three-dimensional rain data.

### How halos and sundogs work

The [sky renderer](web/ray.wgsl) uses the forecast temperature profile near the camera as an approximation for nearby clouds. It estimates where ice might form, then checks illumination and intervening cloud. Sundogs favour conditions suitable for horizontal ice plates. Their separation changes with solar elevation. Lunar halos use the Moon’s phase, a softer outer edge and light scattered through thin ice cloud.

The [finder](pages/rainbow-worker.js) samples forecast times and locations within a download budget. It checks cloud towards the Sun or Moon and around the expected ring. At night it favours a thin, widespread veil over isolated bright patches. Crystal shape and orientation are unknown, so suggestions indicate plausible views and can miss events.

## Rainbows

Look opposite the Sun when showers pass. Sunlit rain can produce a primary rainbow and a fainter secondary bow with reversed colours.

The finder checks for visible arcs at 50 and 150 m above ground (also 5 m for native rain profiles) and favours nearby low viewpoints on land. It runs on your device and downloads forecast tiles as needed. Showers, sunlight and foreground obstructions can differ from the simulation.

### How the rainbow search works

The [renderer](web/ray.wgsl) traces sunlight back from liquid drops along the viewing ray, accounting for cloud and terrain shadow. The colours depend on the angle from the point opposite the Sun. The darker band between bows appears only where rain is illuminated. Turn **Show rainbows** off under **Settings → Weather & sky** to compare the same view.

The [finder](pages/rainbow.js) uses the active run and grid, including WRF 1 km and 5 km, ICON-CH1 and HRRR. It uses native rain profiles where available and [estimates them for DWD ICON](pages/icon-rain.js) when column data is available. A [browser worker](pages/rainbow-worker.js) screens surface rain at suitable Sun angles, checks shortlisted forecasts in three dimensions and samples the expected primary arc against elevation and cloud. It picks the lowest height retaining at least 75% of the strongest simulated signal at each candidate. The list groups similar views and reports up to eight suggestions in destination local time. The ranking is a visual estimate, not a probability. Screening can miss isolated showers, and the quick check omits buildings and trees.

## What’s new in 0.6.6

Fly low over Ōtaki, Auckland or another New Zealand town with **Layers → Buildings** on. Nearly two million buildings now have roof slopes estimated from LINZ LiDAR. Stop moving to see the full detail, including ridges and changes in pitch. During flight and playback the viewer simplifies more distant roofs to reduce the work per frame.

We checked 3,492,360 buildings and fitted 1,980,790 roofs. Buildings with uncertain fits keep their previous shapes. Survey dates vary, so recent construction or alterations may be missing. See [how the roofs are fitted and delivered](docs/nz-residential.md).

## What’s new in 0.6.5

At night, try **Layers → Sky labels** to identify constellations and planets. In Settings, look under **Weather & sky** for stars and **Terrain & imagery** for artificial lighting. **Lights** still has its own button in Layers.

Fly low over New Zealand to see houses, hedges and garden trees. Open **Layers** to switch Buildings and Trees separately. With Trees on, use **Settings → Terrain & imagery → Residential greenery** to compare the original forest with the extra planting. At lower adaptive resolutions the viewer samples each pixel four times for moving scenery to reduce shimmering on roofs and walls. The weather pass keeps its own resolution.

The national build covers 35,319 survey cells and contains 3,492,360 buildings and 48,570,274 residential vegetation clusters. These clusters represent patches of greenery, so they cannot be counted as individual trees or shrubs.

The national layer combines LINZ NZ Building Outlines with supplementary Overture footprints. Heights come from the difference between the LINZ surface and ground models where reliable, with size-based estimates elsewhere. Raised vegetation near mapped buildings is estimated from aerial colour and height after excluding roofs and existing canopy. Survey dates vary. A point can represent part of a hedge or several plants. See [tile delivery and credits](docs/nz-residential.md).

## What’s new in 0.6.4

Choose the **Ōtaki Health Camp** building pin near Ōtaki Beach for a flyover or a closer view of the historic octagonal rotunda. The layout follows LINZ Basemaps aerial imagery (CC BY 4.0). Heights, materials and window details are estimates. [Heritage New Zealand](https://www.heritage.org.nz/list-details/4098/Listing) and the [Ōtaki Rotunda](https://www.otakirotunda.org.nz/about) informed the model. The Pages build generates the local mesh from `tools/otaki.mjs`.

## What’s new in 0.6.3

At night, simulated streetlights now stop at mapped shorelines, including lakes above sea level such as Lake Geneva. A finer map near the camera smooths the edge along quays. Try **Layers → Lights** to compare the view across the water with and without city lights and their reflections.

## New in 0.6.2

Stars start on in **Naked eye** mode. The viewer remembers if you turn them off or choose Astrophotography.

## New in 0.6.1

- The Transamerica Pyramid now has illuminated office windows and a lit crown. Other landmarks with modelled glass façades, including Auckland’s Sky Tower, also show window lights.
- Low cloud picks up a mix of amber and white light that varies across neighbourhoods. Dense cloud and mist look less mauve at dawn and dusk. These colours are illustrative.
- Try **Layers → Lights** over San Francisco before sunrise or explore Wellington Harbour in the tour.

## Introduced in 0.6.0

- The original captioned tour covered all eight forecast areas. Watch snow fall at Grindelwald, visit the NCAR Mesa Lab in Boulder, compare layers over Wellington Harbour and fly over the trees on Kāpiti Island. It also showed how to record a San Francisco forecast.
- **Home** at the top left of the map brings back search, saved views, featured locations, webcams and case studies and resets the world view. To pick a nearby point at the current zoom, use **Choose another location**. The map icon in the 3D viewer returns to your last setup.
- **Layers** opens a compact row that stays open during playback. Toggle Clouds, Haze, Stars, Lights and Labels individually, plus Buildings and Trees where available. Blue means on. Tap Layers again to collapse it.
- **Layers → Sky labels** adds constellation names, dotted lines and planet markers on screen. Settings → Weather & sky also controls this guide. **Lights** stays independent, with its settings under Terrain & imagery.
- Use **Layers → Stars** to hide or show the night sky. Try a night hour and switch between Naked eye and Astrophotography under Settings → Weather & sky. **Lights** starts on and can be turned off independently to compare skyglow or reduce graphics work.
- Adaptive playback reuses the building and tree surface during stationary night views and simplifies reflected light and cloud illumination in motion. Pausing playback or finishing a timeline drag requests a detailed 1920-pixel-wide frame. High-quality video export reuses capture buffers and reports setup and encoding times. Dense urban night scenes may still run more slowly.

### How the night view works

[Sky rendering](web/night-sky.mjs) rotates a catalogue and diffuse star map into the observer’s frame. Astronomy Engine supplies the five bright planets. The approximation accounts for twilight, moonlight, simulated clouds, temperature, estimated humidity, haze and city glow. The two sky modes share the same positions. Astrophotography increases the visibility of faint structure.

[Lighting](web/night-lights.mjs) estimates directional glow from NASA’s 2016 Black Marble mosaic. Low cloud can scatter that light back towards the viewer. Windows vary with local solar time. Water reflections use visible building surfaces and the forecast 10 m wind. Buildings outside the frame, local wind shelter, current lighting schedules and outages are not reconstructed.

When lighting is active after dark, a [background worker](pages/water.mjs) requests nearby [OpenFreeMap](https://openfreemap.org/) vector tiles. The tile requests indicate the approximate area in view. The worker rasterises water polygons at two scales. A 40 km square uses a one-bit grid at 19.5 m spacing. A 2.5 km square around the camera retains fractional water coverage at 2.4 m spacing. These are sampling intervals. Shoreline accuracy depends on the source map. The renderer blends both grids and reuses them across frames, with 1.5 MiB of GPU storage for the two masks. Each grid refreshes independently during flight.

The existing sea and LINZ lake checks still work when tiles are unavailable. Missing outlines or narrow features can leave stray lights. Bridges and boats have no dedicated lighting model.

See [night data and implementation](docs/night-lighting.md) for asset generation, attribution, sampling and limitations.

## Adaptive rendering introduced in 0.5.1

Adaptive playback and camera movement can now draw clouds and haze at half the width and height while keeping terrain and buildings at the selected preview resolution. The viewer checks distances along ridgelines and redraws pixels where neighbouring samples would blur the outline. Pause to see the full cloud detail. Fixed resolutions, saved images and video exports use the full calculation.

During movement the browser can prepare the next frame while the GPU finishes the previous one. It waits before submitting more work so frames cannot pile up. The viewer also starts loading the forest shader earlier, caches the lunar position for up to one forecast minute during stationary playback, and uses smaller town lists for New Zealand and the Alpine region.

## Adaptive playback

Choose **Settings → Display quality → Adaptive playback**. With **Adaptive** quality and **Smooth transitions** enabled, the viewer adjusts the rendering width as the scene and device workload change. Detailed can reach 1280 pixels during playback. Balanced and Smooth can reach 1080 pixels. It sharpens the view again when you pause. You can still choose a fixed resolution.

| Preference | Target | Best for |
|---|---:|---|
| **Detailed** (default) | 20 fps | Watching clouds, mountains and city detail |
| Balanced | 24 fps | A mix of detail and fluid motion |
| Smooth | 30 fps | Prioritising fluid playback in complex scenes |

The browser remembers your choice. These are targets, so a light scene can run faster and a demanding one may fall short. The speed beside the timeline still controls seconds per forecast hour. Video recording has its own resolution.

### Rendering and data use

- A fixed view can store terrain intersections and normals in one 16-byte-per-pixel texture up to 2.4 million pixels. The viewer invalidates it when the camera, resolution, terrain or canopy changes. It falls back to ordinary rendering when the cache is unavailable.
- Building shadows can be reused while the light and geometry stay the same. During movement, roof detail updates are spread over several frames. Capture resolves pending changes before drawing.
- The forecast service can reuse the directory of an immutable data pack across requests for different hours or tiles. New runs use separate keys. The latest forecast lists stay uncached.
- The controller uses median render time and frame spacing over seven frames. It reduces width quickly under sustained load and restores it more gradually. The cloud shader skips texture calculations with no contribution to the result.
- The hosted viewer uploads weather textures on demand and keeps up to eight recent weather groups after submission. Compressed data and decoded CPU frames have separate caches. This limit excludes terrain, imagery and other GPU resources.
- Forecast loading shares grid and wind data and cancels obsolete requests when you jump along the timeline. **Settings → Playback → Preload entire forecast** saves a preference per model and grid. The default favours progressive loading for larger forecasts. An extended session may eventually fetch the same data.
- A GPU error during a place-label visibility check now switches off labels while the weather view continues.

## New Zealand LiDAR trees

[Fly over Waipoua Forest](https://localweatherview.neilgordon.me/view.html?lat=-35.601&lon=173.528&name=Waipoua+Forest&axis=130&height=160&pitch=-19&global=1&noon=1&photo=1) or [see the national coverage map](pages/nz-lidar.png). In a New Zealand drone view, open **Settings → Terrain & imagery → 3D trees**. The switch defaults on and the browser remembers the choice on this device. Turning trees off leaves the aerial imagery and building controls independent.

### From laser returns to tree height

Airborne laser pulses can reflect from the canopy and reach the ground through gaps. LINZ uses those measurements to produce two 1 m elevation models. Subtracting the ground model (DEM) from the surface model (DSM) estimates the height of objects above ground. The [LINZ surface](https://data.linz.govt.nz/layer/122082-new-zealand-lidar-1m-dsm/) and [ground](https://data.linz.govt.nz/layer/121859-new-zealand-lidar-1m-dem/) data are adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Sourced from the LINZ Data Service and licensed by Toitū Te Whenua Land Information New Zealand for re-use.

The one-off national build on 19 December 2026 paired 424 NZTM sheets. It read their 4 m overviews, resampled each surface to a matching 5 m grid and subtracted the elevations. The 2021 ESA WorldCover tree class limits rooftop and bare-rock artefacts. Heights outside 3–65 m are excluded. A 3 × 3 median filter suppresses isolated returns and limits spikes to 9 m above the local median. Forest mask © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0.

The paired elevation data covered about 232,100 km² before masking water. Coverage varies by survey. Missing elevation, low scrub, small stands, recent planting and classification errors can all leave gaps. This release leaves those areas on the underlying terrain or imagery. Individual crowns, species, trunks and shadows are illustrative. Trees do not obstruct drone movement.

### Streaming and rendering

- The hosted viewer loads a [coverage index](pages/canopy-nz.json) for NZ launches. Fine tiles cover 2 km square at 5 m spacing, with 400 × 400 north-first bytes encoding half-metres. Coarse tiles cover 6 km square at 20 m spacing. Each cell stores mean occupied height and fractional cover from 16 fine cells.
- The initial build has 56,195 fine and 7,142 coarse tiles, about 2.59 GB compressed in R2. [The Worker](worker/trees.mjs) maps an allowlisted tile ID to one compressed byte range in a pack. Deploy with `wrangler deploy -c worker/trees.toml` after provisioning the indexed packs. The Worker accepts no arbitrary object paths or ranges. Publish changed data at a new versioned URL before updating the viewer.
- [The browser](pages/nz-trees.js) converts flight positions to NZTM, requests nearby tiles and releases geometry as it leaves the view. Seeded irregular placement keeps the same trees in place as the camera moves. Nearby crowns and trunks give way to textured canopy on distant slopes. WebGPU calculates direct and diffuse lighting using the forecast cloud and terrain shadows. The separate woods shaders support both standard and convective weather rendering.

## Previously in 0.4.0

Local Weather View 0.4.0 makes it easier to set up a view, return to the same map and see how a storm evolves.

- **Choose a location**, aim the shaded cone and pick a model and time. The map button returns to your setup and zoom. After flying, you can use the drone position as a new starting point.
- **Tap the camera** to save a still or record a video. Change playback speed beside the timeline and display quality from the toolbar. Settings now separates playback, display quality, weather, terrain and camera controls.
- **Save and move views** with JSON export and duplicate-aware import. Optional iCloud sync merges saved views across signed-in browsers. Removing a view affects only that browser.
- **Watch ICON clouds evolve** over Australia, New Zealand and Europe. The viewer uses extra cloud layers, diagnosed convective bases and tops, wind and ice to illustrate towers, rain shafts and spreading anvils. Individual storm shapes and positions are estimates. The cloud texture also shows less repetitive streaking.
- **Update app** on the map checks for a new build, including when launched from a phone or tablet home screen.

Saved views contain precise locations, names and camera settings. Keep exported files private. Sync is off by default. If enabled, Apple CloudKit stores these views in the signed-in user’s private database. Turning sync off leaves the existing copies in place.

![Simulated cloud drifting across the Eiger from Grindelwald](docs/grindelwald.jpg)

## Try it

Open the map in a WebGPU-capable browser with an internet connection. No installation or account is required. Apple sign-in is optional for iCloud sync. On a phone or tablet you can use **Add to Home Screen** where available. You still need a connection for maps, terrain and forecasts.

| View | What you can explore |
| --- | --- |
| [AMPS](https://localweatherview.neilgordon.me/?model=amps) | Ross Island, Antarctica at 890 m. Hourly through 39 hours from 00 and 12 UTC. Open **Featured locations → Antarctica** for Scott Base, McMurdo Station and six more views. |
| [HRRR](https://localweatherview.neilgordon.me/?model=hrrr) | The contiguous US, parts of southern Canada and northern Mexico at 3 km. Hourly forecasts through 36 hours from 00, 06, 12 and 18 UTC. |
| [ICON-CH1](https://localweatherview.neilgordon.me/?icon=ch) | Swiss Alps and surrounding areas. Select a Swiss webcam viewpoint and open the operator’s website in a separate window or revisit the 13 December 2026 demonstration forecast. |
| [ICON over Australia](https://localweatherview.neilgordon.me/?icon=au) | Mainland Australia, Tasmania and surrounding waters. Global ICON at about 13 km, hourly to 36 hours from 00 and 12 UTC. Surface rates and estimated rain profiles. |
| [ICON over New Zealand](https://localweatherview.neilgordon.me/?icon=nz) | DWD global ICON at about 13 km. Hourly to 36 hours from 00 and 12 UTC. Surface rates and estimated rain profiles. |
| [ICON-EU](https://localweatherview.neilgordon.me/?icon=eu) | European forecasts at about 6.5 km resolution for 36 hours. Surface rates and estimated rain profiles. |
| [Compare ICON models](https://localweatherview.neilgordon.me/?pair=1) | Switch between Swiss and European forecasts at the same viewpoint, model run and time. |
| [Lower North Island](https://localweatherview.neilgordon.me/?nz=1) | New Zealand WRF at 1 km resolution, with 20-minute forecast steps. |
| [New Zealand](https://localweatherview.neilgordon.me/?nz=5) | Nationwide WRF at 5 km resolution, also at 20-minute steps. |
| [Global](https://localweatherview.neilgordon.me/?global=1) | Explore terrain, sunlight, shadows and the Moon under clear skies. Snow and sea ice use IFS data where available. This mode has no regional cloud forecast. |

1. Search worldwide, choose a Swiss webcam or select a point on the map. The coloured outlines show regional forecast coverage. Select a region in the legend to zoom in. Drag the shaded cone to aim the camera.
2. The map selects the finest regional model covering the point. Choose another model, run or local forecast time if desired. Global clear sky is available everywhere and opens around sunrise outside regional coverage. Open the view, drag to look around and pinch or scroll to zoom.
3. Press **Play** to watch the forecast evolve. Use the drone button to fly and the camera to save a still or record video. Tap **?** for the controls.
4. Save a bookmark to return to the viewpoint. If a shared forecast run expires, the viewer keeps the camera settings and opens the latest available run at the closest local time of day. To keep the weather after a run expires, use **Settings → Saved views & sharing** and download a `.lwv` file. Reopen it with **Open case study** on the map. The file includes the camera location and a limited area of weather data. Scenery still loads online.

The views are simulations. A model grid cannot resolve every cloud, ridge or patch of snow. Clear-looking terrain outside forecast coverage can mean missing data. Check the run and valid time, and use official forecasts and observations for safety decisions.

## How the hosted app works

| Component | Role |
| --- | --- |
| **GitHub** | The `main` branch contains the viewer, data preparation tools, Worker source and tests. Release tags identify versions of the software. |
| **GitHub Pages** | The [gh-pages branch](https://github.com/tehoro/local-weather-view/tree/gh-pages) serves the generated website, static scenery assets and the fixed Swiss demonstration forecast at `localweatherview.neilgordon.me`. |
| **Forecast publishers** | GitHub Actions prepares and checks NSF NCAR AMPS, NOAA HRRR, DWD global ICON over Australia and New Zealand, ICON-EU, MeteoSwiss ICON-CH1 and Copernicus CAMS. The Mac Studio runs and publishes New Zealand WRF. They upload packed files and update a latest-run index when the data are ready. A forecast update does not require a website deployment. |
| **Cloudflare R2 and Workers** | R2 stores the changing forecast files. The [forecast Worker](worker/fields.mjs) serves manifests and individual tiles to browsers. It also retrieves IFS surface data from Weather Explorer and serves the Swiss demonstration forecast. A [LINZ Worker](worker/linz.mjs) proxies New Zealand aerial imagery with a per-client rate limit, and an [OpenAerialMap Worker](worker/oam.mjs) serves the survey catalogue. |
| **Your browser** | Downloads data for the selected area, obtains terrain and imagery from the relevant providers, renders the scene and creates photos and videos on your device. |

## Address search

Enter a street number, street and locality, then add the country if needed. Numbered suggestions appear after six characters and a 750 ms pause. Search or Return looks up the address immediately. Check the result and map pin. Worldwide coverage and house numbers depend on OpenStreetMap. A street result gives an approximate position. Shared view links can include the selected address and coordinates.

The browser sends partial and submitted numbered addresses and unmatched searches directly to [Photon](https://github.com/komoot/photon) (© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL). The public endpoint is for occasional lookups only. For higher usage, configure your own Photon endpoint in selector/selector.js. Ordinary place suggestions use the existing providers.

## User guide

Open [the illustrated guide](https://localweatherview.neilgordon.me/?guide=1) from **Guide** on the map or **?** in the viewer. Search by task, for example “find halos”, “waypoint altitude” or “record video”. Tap a picture to enlarge it. **Quick reference** opens a downloadable controls card. Close the guide to return to your view.

The guide lives in `pages/guide.html` with viewer captures in `pages/guide/`. Run `node tools/controls.mjs` in a checkout with Chrome to regenerate the card after changing toolbar controls.

## Video tour

[Watch the captioned tour](https://localweatherview.neilgordon.me/?tour=1) in the map or use the video controls to skip ahead.

- 0:00 · Watch a double rainbow over Lake Wakatipu and set up a Wellington forecast.
- 0:24 · Play through sunrise, clearing cloud in the Cascades and sunset in Wellington.
- 0:55 · Climb, turn and fly over Wellington Harbour using the drone controls and Cruise.
- 1:23 · Record a flight between two waypoints over Petone.
- 1:36 · Revisit the Wahine storm with Time Machine.
- 1:53 · Export three hours of weather at Omaha Beach.

## Usage statistics

The hosted viewer collects **private daily counts** to help Neil Gordon decide which areas and forecast models to improve. The map and viewer count a visit once per browser tab per UTC day using a date in session storage. This estimates visits. One person may open several tabs, and browsers that block storage can still count model opens. The totals cannot identify unique visitors.

Browsers report anonymous Photon request outcomes. HTTP 429 counts as throttled. Other HTTP errors, timeouts, network errors and invalid responses count as failed. Empty results are successful. Cancelled requests count towards usage only. The problem rate excludes cancellations and older requests without a reported outcome. Reports may be lost if connectivity drops or a tab closes. Repeated queries served from the current page’s memory cache do not count. These daily totals contain no addresses or search terms.

Each successfully opened view or model switch counts against that model and the selected destination. The browser rounds latitude and longitude to 0.05° before sending them. We exclude case study replays, drone movements, search terms, precise coordinates and forecast times. Global Privacy Control and Do Not Track disable collection. Offline builds and other hosts do not report.

Time Machine counts completed opens separately, including saved examples and repeat opens served from cache. The browser sends only the selected local YYYY-MM and the same rounded grid cell. An incomplete archive load contributes no historical open. These counts measure interest, not billable AWS work. The private preview keeps its own totals.

Deploy the updated statistics Worker before the public viewer. Run `node tools/usage.mjs YYYY-MM-DD --history` for the public Time Machine report or use `--preview` for private trials. The argument is the UTC day of use. Each row gives a historical month, approximate place and number of opens.

The statistics Worker validates each report against a fixed format. It updates private daily aggregates in Cloudflare R2 with no public read endpoint. We retain these totals until deleted. We store no IP addresses, cookies, device identifiers, referrers or individual events in these statistics. GitHub, Cloudflare and external data providers process network requests under their own policies.

The owner can run `node tools/usage.mjs YYYY-MM-DD` with authenticated Cloudflare access for a private daily report. Nearby town names are estimates from the local GeoNames catalogue. For example, around Reading in England each grid cell spans about 3.5 km east–west and 5.6 km north–south. No destination is sent to a geocoding service for this report.

## Checking rendering changes

Run `npm ci` and `npm test` with Node 24. The tests exercise the Pages template guards and compare the scene and sightline shader bindings with the JavaScript layouts. The build stops if a required page edit loses its anchor.

Edit [web/ray.wgsl](web/ray.wgsl) for all four weather variants. The ordinary source is also a standalone shader. Within a `// #if WOODS` or `// #if ENHANCED` section, prefix the enabled lines with `//|`. An optional `// #else` contains the ordinary WGSL. End each section with `// #endif`. The [generator](tools/shaders.mjs) selects the sections before the motion passes are added. Review intended changes to generated shader bytes before updating the SHA-256 baselines in `tests/shader-hashes.json`.

Run `npm run test:viewer` on a machine with Chrome, working WebGPU and internet access. This builds the local Pages output and checks five views with current provider data. Use `npm run test:viewer -- Queenstown` for a single case. The suite covers all four variants, labels, tree and cloud controls where available, playback, seeking and downloaded images. It checks image variation above the caption area. Forecast and terrain service availability can affect results. This separate browser test runs locally, outside the standard GitHub checks.

## Hosting another instance

A fork gives you the code. A working deployment also needs the static assets, forecast feeds and permission to use the external services. The following describes the setup used here.

1. Use Node.js 24. In a fresh source checkout run `npm ci`, `npm test` and `npm run build`. For the hosted site, seed `dist/site` with the generated assets from the [Pages build instructions](docs/selector.md). The Swiss demonstration forecast is served from R2 with the rolling runs. Check the data licences before republishing.
2. Create an R2 bucket and configure the `DATA` binding in [worker/fields.toml](worker/fields.toml). Deploy the Worker and set its `WRITE` secret for WRF and a separate `FORECAST` secret for hosted feeds. Set the matching GitHub Actions secret `LWV_FIELDS_KEY` to the value of `FORECAST`. Keep the matching publishing credential outside the repository and browser. Set up the [forecast publishers](docs/forecast-fields.md) for the feeds you intend to serve, and deploy [worker/dispatch.toml](worker/dispatch.toml) with your repository and a `GITHUB_TOKEN` secret to start them on time. New Zealand requires [WRF model output](docs/new-zealand.md).
3. Set `LWV_CH1_ROOT`, `LWV_EU_ROOT` and `LWV_HRRR_ROOT` to your Worker’s HTTPS URLs ending in `/ch1/`, `/eu/` and `/hrrr/`. Update the HRRR publisher’s `ROOT` to match. Replace the deployment-specific Worker URLs in the publisher and viewer code for New Zealand, CAMS and IFS. For LINZ imagery configure your own allowed origin, Worker URL and `LINZ_API_KEY` secret. Review the hostname checks in [aerial.js](web/aerial.js).
4. Change the custom domain written by [tools/pages.mjs](tools/pages.mjs) to your own, or omit the CNAME for a standard Pages address. Run `node tools/pages.mjs` and publish the contents of `dist/site` to your own `gh-pages` branch. Configure GitHub Pages to serve that branch from its root over HTTPS.
5. Test the archived example and a current run separately. Check that the map lists the expected times and the viewer can fetch the selected tiles. The website can remain available while a publisher is offline.

### Map coverage maintenance

Try [Scott Base](https://localweatherview.neilgordon.me/?model=amps&view=scott-base) or [McMurdo Station](https://localweatherview.neilgordon.me/?model=amps&view=mcmurdo-station) with the latest available forecast.

The [Erebus crater view](https://localweatherview.neilgordon.me/?model=amps&view=erebus-crater) illustrates [passive degassing](https://volcano.si.edu/volcano.cfm?vn=390020) with a buoyant plume that drifts downwind. The hourly `erebus600` rows contain east and north wind (m/s), temperature (°C), relative humidity (%) and geopotential height (m) at 600 hPa near the inner crater. The renderer interpolates the wind components and uses an approximate vapour pressure deficit to vary visible condensate. Parcels fade over 2½ to 7⅓ minutes, lasting longer in cold, humid air. Rise, opacity and dispersal are illustrative. No volcano monitoring data or eruption forecast is used. Older case studies without the summit series omit the plume.

The [AMPS workflow](.github/workflows/amps.yml) checks for complete [NCAR Polar WRF d05 runs](https://www2.mmm.ucar.edu/rt/amps/wrf_grib/) with retries for late arrivals. Set `LWV_AMPS_ROOT` to override the default /amps/ data service. Only a first deployment to an empty prefix needs a manual dispatch with `initial=true`. The publisher downloads selected GRIB ranges, checks all 39 hours and stores one pack per degree tile. Only the last two complete runs are kept. The viewer uses 17 pressure levels plus near-surface data. It estimates rain versus snow from 2 m temperature and holds hour-six sea ice and albedo fixed for shading. There is no measured snow depth. Times use New Zealand local time.

The [HRRR workflow](.github/workflows/hrrr.yml) fetches forecast hours 1–36 from [NOAA on AWS](https://registry.opendata.aws/noaa-hrrr-pds/). The [publisher](tools/hrrr.py) packs all hours for each one-degree tile, verifies uploads and samples, then rotates the latest index. Only the latest two complete runs are retained. The initial dispatch on an empty bucket requires the **initial** option. Regular updates use the existing forecast key. No HRRR job runs on the Mac.

When model grids change, refresh the fixed coverage outlines with `python3 tools/coverage.py` (NumPy, PyProj and Requests) before building the Pages site. This uses the local Swiss outline and published European and New Zealand domains. Routine forecast updates do not require a rebuild.

## Sharing photos and videos

Choose **Settings → Camera & imagery → Photo format** for lossless PNG (default) or a smaller JPEG at 95% quality. PNG, JPEG and MP4 exports include the software name, Neil Gordon’s credit and the site URL in their metadata. The author field stays unset. Websites may remove metadata during upload.

Please keep **Local Weather View by Neil Gordon** in the credits when sharing a capture. If you write a caption, include the forecast run and local time and link to [Local Weather View](https://localweatherview.neilgordon.me/). Identify the image as a simulation so viewers can distinguish it from an observation.

### Swiss webcam viewpoints

The selector and viewer request a separate window for the operator’s official Roundshot site. The browser may use a tab instead. On click, the viewer uses the public archive listing to find the nearest finished image within 15 minutes of the selected time. Future times and unavailable matches open the latest view. The link aims the panorama towards the preset. The operator controls framing and automatic panning. Webcam images stay on the official site. The experimental comparison module is kept outside the Pages build pending permission.

## Software acknowledgements

The browser and the forecast preparation jobs use different software. You do not need the Python tools to view a forecast.

| Where | Software and purpose |
| --- | --- |
| Map and viewer | [Leaflet](https://github.com/Leaflet/Leaflet) (BSD-2-Clause) draws the map. [tz-lookup](https://github.com/darkskyapp/tz-lookup) (CC0) estimates the local time zone. [Mediabunny](https://github.com/Vanilagy/mediabunny) by Vanilagy (MPL-2.0) packages encoded video into MP4. |
| Night sky | [NASA SVS / Ernie Wright, Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851/) and XHIP positions via [D3 Celestial](https://github.com/ofrohn/d3-celestial) ([licence](web/stars-LICENSE.txt)). |
| Water outlines for night lighting | [OpenFreeMap](https://openfreemap.org/) · [OpenMapTiles](https://openmaptiles.org/) · © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL). |
| City lights | NASA Earth Observatory Black Marble 2016 / VIIRS and regional street data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL. |
| Moon | The [lunar module](web/moon-data.mjs) includes code from Don Cross’s [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT), bundled using esbuild. The lunar surface image comes from NASA GSFC / ASU LROC. |
| CAMS | The [aerosol publisher](tools/cams.py) uses ECMWF’s [cdsapi](https://github.com/ecmwf/cdsapi) to retrieve forecasts from the Copernicus Atmosphere Data Store. |
| AMPS | NSF NCAR Polar WRF d05, adapted. The station geometry in `pages/stations.bin` is derived from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL including LINZ data. Colours, heights and building details are estimates. |
| HRRR | [GitHub Actions](docs/forecast-fields.md#hrrr) publishes the latest two complete NOAA CONUS runs to R2. |
| ICON over Australia and NZ | [GitHub Actions](docs/forecast-fields.md) extracts both regions from the same downloads and publishes the latest two runs for each to R2. |
| ICON-EU | The [European publisher](docs/icon-eu.md) retrieves native GRIB data from DWD Open Data. |
| ICON-CH1 | The [Swiss publisher](tools/publish_ch1.py) uses Python Requests to query the [Swiss federal STAC API](https://data.geo.admin.ch/api/stac/v1) for MeteoSwiss forecasts and download the data. |
| GRIB decoding | Both pipelines use ECMWF’s [ecCodes](https://github.com/ecmwf/eccodes) through its [Python bindings](https://github.com/ecmwf/eccodes-python). These ECMWF libraries and cdsapi use Apache-2.0. |
| Preparation and rendering | [Python dependencies](tools/requirements.txt) include NumPy, SciPy, Rasterio and pyproj. The WRF exporter reads NetCDF with netCDF4. Snow shading and unit display build on Neil Gordon’s [Weather Explorer](https://weatherexplorer.neilgordon.me/). |

See the [JavaScript dependency lockfile](package-lock.json) for exact versions. The deployed site includes the [Leaflet](https://localweatherview.neilgordon.me/leaflet-license.txt) and [Mediabunny](https://localweatherview.neilgordon.me/mediabunny-license.txt) notices. The Astronomy Engine notice is in the lunar module.

## Licence and data

The [MIT licence](LICENSE) covers Neil Gordon’s software. The credit request above is voluntary. Third-party libraries, forecasts, imagery, terrain, building data and webcam images have their own terms. Retain applicable source acknowledgements and check the [full source list and reuse conditions](https://localweatherview.neilgordon.me/about.html#sources) before redistributing material.

* [EOxCloudless](https://cloudless.eox.at/) by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016), CC BY 4.0 via [EOX Maps](https://maps.eox.at/).
* Contiguous US imagery from USDA NAIP via [USGS The National Map](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer). Map services and data available from U.S. Geological Survey, National Geospatial Program. We clip imagery to an approximate Natural Earth boundary and shade it over terrain.
* © IGN France, December 2026. [BD ORTHO®](https://www.data.gouv.fr/datasets/bd-ortho-r) and [BD TOPO®](https://www.data.gouv.fr/datasets/bd-topo-r), Licence Ouverte 2.0. Photographs are reprojected and shaded. Buildings are simplified.
* Modified [DWD global ICON](https://opendata.dwd.de/weather/nwp/v1/m/icon/p/) and [DWD ICON-EU](https://opendata.dwd.de/weather/nwp/v1/m/icon-eu/p/) · [DWD terms](https://www.dwd.de/copyright) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
* Source: [MeteoSwiss](https://opendatadocs.meteoswiss.ch/general/terms-of-use) — ICON-CH1-EPS under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), processed and rendered by Local Weather View
* [©swisstopo](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices) — SWISSIMAGE background (CNES, Spot Image, swisstopo, NPOC), swissBOUNDARIES3D and swissALTI3D
* Regional terrain [COP-DEM](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

### Building coverage and Canadian imagery

Select **3D buildings** on the map to open a city survey or a landmark view. Coverage is approximate. Many heights and architectural details are estimates. In New Plymouth the Wind Wand uses the local forecast wind with an illustrative bend, and stands upright in the clear-sky global view.

The Bonn marker offers ECMWF’s temporary offices at Robert-Schuman-Platz and the new Rheinaue campus under construction. Bologna includes the ECMWF data centre at the Tecnopolo. The Reading marker offers ECMWF views at Shinfield Park and Whiteknights. The Whiteknights view illustrates the planned building on the former School of Art site. The Exeter marker offers the cathedral and the Met Office headquarters on FitzRoy Road. See About & credits for sources and limitations.

The Pages branch serves compressed building meshes. Run `uv run tools/buildings.py` to regenerate them from Overture. After extraction, `uv run tools/audit_boulder.py` writes a read-only review of skyline footprints to `.cache/cities/boulder-audit.geojson`. It uses Mapzen Terrarium elevations, nearby footprint counts and classification metadata. Flagged structures require visual review before exclusion.

Canadian imagery streams in small tiles from Ontario and selected open Québec surveys. [VanMap](worker/vanmap.mjs) relays only Vancouver's April 2018 tile cache to the public viewer. See [survey credits and licences](https://localweatherview.neilgordon.me/about.html#canada) for the attribution applicable to imagery and exports.
