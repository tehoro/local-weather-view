# Time Machine aurora

[Viewer](https://localweatherview.neilgordon.me/aurora.html) · [Methods and references](https://localweatherview.neilgordon.me/about.html#aurora)

The JavaScript and WebGPU implementation is in web/aurora.mjs. The release includes a static snapshot for the Time Machine archive through August 2026. The browser requests tables for the selected day, with no per-view solar wind API or extra Lambda computation. Only the broad oval and activity are estimated. Rays, colours and motion are illustrative.

## Data and reuse

The software licence does not grant rights to third-party data. Credit GFZ Potsdam, [Matzka et al.](https://doi.org/10.5880/Kp.0001) for Kp (CC BY 4.0, converted to thirds), NASA SPDF and contributing OMNI investigators for solar wind and magnetic field measurements, and WDC for Geomagnetism, Kyoto and contributing observatories for [Dst](https://doi.org/10.17593/14515-74000). The edge tables are an experimental estimate using historical Dst. [Kyoto's terms](https://wdc.kugi.kyoto-u.ac.jp/wdc/Sec3.html) permit scientific use and exclude commercial applications of their indices. Omit edge files if these terms do not fit the application. Do not add quicklook observations without checking permission.

## Rebuilding

Use a separate working directory with copies of these Python scripts, NumPy, requests and aacgmv2. Start with an empty data directory. The source archives are much larger than the output.

1. Save GFZ's [daily table](https://kp.gfz.de/app/files/Kp_ap_Ap_SN_F107_since_1932.txt) as gfz.txt. Run grids.py to generate kp.bin and five-year AACGM magnetic vectors. The 2030 interpolation endpoint uses 30 December 2029.
2. Run get.py to fetch NASA SPDF OMNI2 and five-minute OMNI records and OVATION regression inputs from [auroramaps](https://github.com/helioforecast/auroramaps). Verify complete downloads before proceeding. Run derive.py for 15-minute coupling and coverage flags and three-hour magnetic time, then extra.py for the hourly storm boundary proxy.
3. Place the [pyeppaurora](https://github.com/st-bender/pyeppaurora) source directory alongside tables.py. Run tables.py to evaluate Zhang and Paxton's coefficients and the seasonal OVATION electron tables.
4. Review dates, reuse terms and gaps before replacing data. Extend year ranges and the viewer epoch limit when extending the archive. Run node --test tests/aurora.test.mjs from the repository root. Only the derived binary tables go into the site.
