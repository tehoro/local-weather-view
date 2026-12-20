# A short history of Local Weather View

Local Weather View started on Sunday 13 December 2026 as a way to stand at one point on a map and watch the forecast play out in 3D. Four days later it had become a drone flight simulator that flies through live weather forecasts over real terrain, aerial photography and city skylines, almost anywhere in the world.

This page is the record of those four days. The GitHub Pages branch's history was squashed on 16 December 2026 to bring the repository from about 1 GB down to the size of the current site. The source history on `main` is kept in full. All times are New Zealand daylight time.

| Day | Commits on `main` | Site deploys |
|---|---|---|
| Sun 13 Dec | 28 | 25 |
| Mon 14 Dec | 13 | 10 |
| Tue 15 Dec | 44 | 44 |
| Wed 16 Dec | 48 | 37 |

## Sunday 13 December: a forecast you can stand in

The first commit (15:39) launched a WebGPU viewer with a Zermatt archive. It ray-marched terrain, then cloud, under the correct sun. Within the hour Grindelwald and a 2 m terrain patch of the Eiger followed, with snowfall that stayed steady as the camera zoomed.

By late afternoon you could search the ICON-CH1 map for a Swiss place and share the view on GitHub Pages. Hourly weather swapped in without reloading terrain or the camera. SWISSIMAGE aerial photography was draped over Swiss viewpoints. Forecast hours were interpolated on the GPU, with scrubbable meteograms and rain that dims the light.

In the evening came three-colour twilight, cloud texture that drifts with the layer winds, minute-by-minute playback, and the first movie recording, with Sentinel imagery and a Paris buildings pilot. New Zealand arrived at 19:42 with a WRF forecast snapshot and ten-minute playback. Dunedin got Otago Regional Council orthophotos and LINZ Standard tiles, and the site moved to its own domain. By 22:06 the terrain horizon reached 60 km and mountain weather icons appeared.

## Monday 14 December: full screen, gestures and a real feed

Early on Monday the viewer filled the screen and gained camera gestures and saved views. The NZ WRF publisher began putting out complete 42-hour runs, uploaded in verified parts that recover from interruptions. Recording grew up too: chosen local times, viewport framing, weather overlays, a speed control per clip, and high-quality MP4 on a fixed 30 fps clock.

Later that morning the WRF data was buffered ahead of playback and mountain summits became searchable. NZ aerial imagery moved behind a restricted LINZ Worker, so no keys are handed out to individual browsers.

## Tuesday 15 December: it learns to fly

At 07:48 the camera left the ground. A drone toggle (or Space) let you fly within the loaded terrain. Within three hours it had Mode 2 sticks, altitude hold, cruise, acceleration under sustained full stick, and readouts of temperature, wind, height above ground and height above sea level. Snowflakes were sized and settled using the model temperature at camera height, and the sea horizon now curved with the Earth.

The forecast feeds followed the flying. Both WRF grids were served every 20 minutes. Rolling ICON-CH1 and ICON-EU cycles were staged alongside a permanent Swiss demonstration, and you could switch between matched ICON grids mid-flight. Cloud density was interpolated in fourth-root space so that thin cloud fades naturally.

In the afternoon the world got bigger. National orthophotos now streamed across European borders. Overture buildings, with dynamic shadows and varied façades, arrived in New York, London, Rome and Singapore. Auckland's Harbour Bridge and Sky Tower were modelled, and the Geneva Jet d'Eau bent in the forecast wind. A Global mode put the whole Earth's terrain under 36 hours of local sunlight, with ECMWF IFS snow and sea ice draped over it. Rolling Swiss and NZ tiles moved to Cloudflare R2, with a CAMS aerosol comparison.

By evening terrain reached 160 km with curved sightlines. Other additions were captioned photos, labels for visible landmarks, portable case studies you can download and replay, worldwide place names, NZ lakes from LINZ Topo50, CAMS aerosol layers at their forecast heights, and preloading of whole forecasts by default.

## Wednesday 16 December: polish, release and hosting

The day opened with a topocentric Moon and subtle moonlight that follows its phase. Then came cruise from hover with streaming ahead of the drone, NZ aerial views extended with two feathered satellite mosaics, and LINZ imagery at all five NZ levels.

A calibration pass matched the view against reality: Gornergrat Roundshot panoramas and four Jungfrau webcams, linked to the official panoramas and time-matched webcam windows. Phones got a foldable flight deck and a controls guide. **v0.3.0** was released at 12:11, with credits embedded in PNG, JPEG and MP4 exports and a hosted deployment guide, followed by **v0.3.1** at 12:24.

In the afternoon publication was hosted. Scheduled GitHub workflows now publish ICON-EU, ICON-CH1 and CAMS. The front page became a worldwide map where you choose a location before a forecast model. Imagery was aimed at the terrain you can actually see, local survey tiles appeared in parts of the UK and Ireland, and OpenAerialMap surveys can be discovered worldwide.

The day ended with a full review and tune-up:

- Forecast hours are now blended once per frame instead of in every cloud lookup, which cut playback frame time from about 20 ms to 12 ms.
- Building shadow edges were softened so they no longer crawl during playback.
- The Swiss demonstration archive moved from GitHub Pages to R2.
- Resolution now adapts to the device and to frame time.
- Field tiles decode about 30 times faster.
- The Workers gained checksum checks, edge caching and a rate limit.
- Publishers retry failed deletions, and network downloads retry and time out.
- CI runs the Python tests too, and Dependabot watches the dependencies.

At the time of writing, three follow-ups are in progress on their own branches: a faster cloud volume march, MP4 recording on Mediabunny instead of the deprecated mp4-muxer, and wind tiles at half their size.

## By the numbers

- 133 commits on `main` and 116 site deploys in four days.
- About 121,000 lines added across 193 files since the first commit.
- Forecast sources: ICON-CH1, ICON-EU, NZ WRF, ECMWF IFS and CAMS.
- Imagery: SWISSIMAGE, European national orthophotos, LINZ, Otago Regional Council, Sentinel and OpenAerialMap.


## Friday 18 December 2026 · v0.4.0

Local Weather View 0.4.0 makes it easier to set up a view, return to the same map and see how a storm evolves.

- **Choose a location**, aim the shaded cone and pick a model and time. The map button returns to your setup and zoom. After flying, you can use the drone position as a new starting point.
- **Tap the camera** to save a still or record a video. Change playback speed beside the timeline and display quality from the toolbar. Settings now separates playback, display quality, weather, terrain and camera controls.
- **Save and move views** with JSON export and duplicate-aware import. Optional iCloud sync merges saved views across signed-in browsers. Removing a view affects only that browser.
- **Watch ICON clouds evolve** over Australia, New Zealand and Europe. The viewer uses extra cloud layers, diagnosed convective bases and tops, wind and ice to illustrate towers, rain shafts and spreading anvils. Individual storm shapes and positions are estimates. The cloud texture also shows less repetitive streaking.
- **Update app** on the map checks for a new build, including when launched from a phone or tablet home screen.

[Open Local Weather View](https://localweatherview.neilgordon.me/) · [Help and credits](https://localweatherview.neilgordon.me/about.html)

## Sunday 20 December 2026 · v0.5.0

### Adaptive weather playback

Detailed is the default for smooth playback with Adaptive quality. Choose **Settings → Display quality → Adaptive playback** to change it on this device.

- **Detailed** aims for 20 fps and favours sharper scenery and clouds.
- **Balanced** aims for 24 fps.
- **Smooth** aims for 30 fps and favours fluid movement.

The viewer adjusts resolution up to 1080 pixels wide during playback, then refines the image when paused. The targets depend on scene complexity and device performance. Fixed resolutions and the timeline speed control remain available.

### Lower memory and data use

The viewer uploads weather textures as needed, reuses grid and wind downloads and cancels obsolete requests after timeline jumps. Larger forecasts load progressively by default. **Settings → Playback → Preload entire forecast** saves a choice for each supported model and grid. Cloud rendering skips redundant calculations, and a failed GPU label check can disable labels while the weather continues.

This release also includes New Zealand LiDAR trees, Ross Island AMPS forecasts and the Erebus plume, Bonn and Bologna buildings, and recovery of expired links at a similar local time.

[Open Local Weather View](https://localweatherview.neilgordon.me/) · [Read the help](https://localweatherview.neilgordon.me/about.html)
