# New Zealand buildings and residential greenery

The December 2026 layer combines [LINZ NZ Building Outlines](https://data.linz.govt.nz/layer/101290-nz-building-outlines/) with supplementary Overture Maps buildings (2026-11-18.0) and locally reviewed additions at Ōtaki. Heights use LINZ 1 m surface elevations minus bare ground, with estimates for missing or inconsistent heights. The separately modelled Ōtaki Health Camp takes precedence. Roof shapes, colours and windows are illustrative.

In the vicinity of buildings, local peaks in vegetation at least one metre above ground are checked against aerial colour. Roofs and existing forest canopy are masked out. Low peaks have tighter spacing to suggest hedges. Flight dates vary by survey and may differ from imagery dates. A cluster may represent several plants or part of one hedge.

## Download and reuse

[Tile keys](https://localweatherview.neilgordon.me/nz-residential-v1.bin) are a gzip-compressed JSON array. Append one key to `https://lwv-nz-residential.neilgordon.workers.dev/v1/` for a gzip-compressed binary tile. The [release index](../worker/residential-index.json) lists the same keys and their pack offsets. Run `node tools/pages.mjs` to generate the site index and deploy the Worker with `worker/residential.toml`. Keep v1 immutable.

- Building keys `b_E_N` address one-kilometre NZTM2000 cells. Each footprint begins with five little-endian unsigned 16-bit values giving ring count, vertex count, triangle index count, height in decimetres and a measured-height flag. Ring ends, signed decimetre coordinate pairs relative to the cell origin, and zero-based triangle indices follow as 16-bit words.
- Greenery keys `g_E_N` address two-kilometre cells. Each block begins with a little-endian 16-bit block number and point count. Each point uses four bytes. See [the decoder](../pages/nz-trees.js).

Building database © OpenStreetMap contributors and Overture Maps Foundation, available under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/). Includes adaptations of LINZ NZ Building Outlines, LiDAR and aerial imagery © LINZ and Basemap contributors under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The extra vegetation data are adapted from LINZ LiDAR and aerial imagery with mapped building exclusions. See [sources and credits](https://localweatherview.neilgordon.me/about.html#building-data).
