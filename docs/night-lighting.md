# Night lighting and stars

The **Lights** layer controls streets, windows, skyglow, reflections and cloud lighting independently of Stars.

## Assets

Set SITE to the Pages output directory and CACHE to a scratch directory. Keep the three generated assets in the Pages deployment between builds. From a separate scratch directory, run the [atlas generator](../tools/night-atlas.py) and copy night.bin into SITE. It combines NASA SVS / Ernie Wright’s [Milky Way](https://svs.gsfc.nasa.gov/4851/) with XHIP via D3 Celestial. Retain the [catalogue licence](../web/stars-LICENSE.txt). Then run these commands from the repository root.

```sh
uv run --with rasterio python tools/night-lights.py "$CACHE" "$SITE/night2016"
uv run --with osmium --with pillow --with numpy --with scipy python tools/street-lights.py "$CACHE/nz.osm.pbf" "$SITE/streets"
```

Use the [New Zealand extract from Geofabrik](https://download.geofabrik.de/australia-oceania/new-zealand.html) for nz.osm.pbf. Street data © OpenStreetMap contributors under [ODbL](https://www.openstreetmap.org/copyright). The derived street database is available under ODbL. Download [index.json](https://localweatherview.neilgordon.me/streets/index.json), [density.bin](https://localweatherview.neilgordon.me/streets/density.bin) and the indexed tiles at `https://localweatherview.neilgordon.me/streets/{key}.bin`. The [processing script](../tools/street-lights.py) describes the projection and encoding. The binary files are gzip compressed.

## Rendering

* Landmark glazing uses the same time-dependent room lighting as ordinary façades. The Transamerica Pyramid uses separate materials for the window bands and crown so bridge steel stays dark. The crown is an illustration with no live lighting schedule.
* The cloud shader combines local satellite intensity with the surrounding neighbourhood average. The greyscale source supplies brightness. A stable mix of amber and white light supplies colour. A separate twilight correction reduces cool colour casts in the visible lower atmosphere before the renderer adds the background and solar disc.

* NASA Earth Observatory Black Marble 2016 provides display intensities. The renderer estimates diffuse glow in 72 directions, with a separate narrower component for towns beyond 5 km. Their contributions overlap. The renderer does not trace intervening terrain from every light to the atmosphere.
* For the Auckland, Wellington–Kāpiti and Christchurch regions, street density supplies a lower bound in dim satellite pixels. Nearby streets have estimated pools of light every 35–43 metres. Roads marked unlit are excluded. The road classes and neighbourhood test are in tools/street-lights.py.
* Facades use a repeatable pattern for each room and floor. Occupancy varies with approximate solar time. For harbour reflections the shader looks up visible facades in the existing city colour and depth buffer, correcting for camera height above water. Off-screen and occluded lights cannot be reconstructed. Neighbourhood brightness provides a diffuse contribution and a fallback beyond the city mesh.
* Water roughness follows the interpolated 10 m wind at the viewer’s current forecast cell. The illustration uses progressively more distortion up to 10 m/s and additional fine ripples up to 15 m/s. A missing wind uses 3 m/s. It does not model fetch, wave history or shelter within a harbour.
* Air scattering uses the forecast extinction along each view ray and a smoothed map of surrounding emissions. The map is sampled at intervals of 1550 m in preview and 380 m at full quality. This does not change the forecast cloud sampling interval.
* The street map adds 4 MiB to the existing GPU storage buffer. A 16-tile CPU cache reuses adjacent streets in flight. Stationary playback keeps the same tiles and directional values. Compare on and off at equal render widths because adaptive mode can exchange resolution for frame rate.
