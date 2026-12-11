# ADR-0068: Reading ANM's daily climate grids (NetCDF-4) into per-UAT yearly values

**Status:** Accepted (wave 21 C, 2026-12-07: spike passed, `ro-climate-uat` built). Proposed in wave 20b
(2026-12-06). Builds on ADR-0049 and ADR-0017 (GDAL not taken). Cache keys amended by ADR-0071.

## Context
- ANM publishes daily gridded precipitation, minimum and maximum temperature for 1961–2026 on data.gov.ro, package
  `date-meteorologice-zilnice-gridate` (organisation `administratia-nationala-de-meteorologie`, `license_id`
  **CC-BY-4.0**, checked 2026-12-06): one file per variable and year at
  `https://opendata.meteoromania.ro/data/daily/<var>/…` (`daily_precip_YYYY.nc`, `daily_tmin_synop_YYYY.nc`,
  `daily_tmax_synop_YYYY.nc`). ANM's portal https://opendata.geo.meteoromania.ro/ describes "homogenised 1 km gridded
  climate datasets" under "CC BY 4.0" (Research 07).
- Files are NetCDF-4 (HDF5 superblock v2), 16–51 MB each; the current year is rewritten daily. Attributes:
  `institution` "Administratia Nationala de Meteorologie, Sectia de Climatologie", `source` "copyright: MeteoRomania".
  The `history` attribute holds a person's name and e-mail: never copied (ADR-0048).
- No reader existed. Options weighed: PureHDF (managed, MIT); SDSLite and HDF.PInvoke (native libraries); GDAL
  (declined in ADR-0017); a hand-written HDF5 reader (spec of several hundred pages, weeks); ANM's GeoZarr
  (compressor not verified).

## Decision
- **PureHDF** 2.2.0: licence MIT (nuspec `<license type="expression">MIT</license>`, read 2026-12-07; `LICENSE.md` at
  github.com/Apollo3zehn/PureHDF c2cea464), no NuGet dependencies, no native code.
- **Reduction** (`Countries/RO/Sources/Anm/`): each file read one day per hyperslab; a cell → UAT table (cell centre in
  the UAT polygon via `LowestLevelLocator`; a UAT with no cell centre takes the cell nearest its interior point and
  does not weigh in county or national means) cached per grid; yearly per-UAT results cached per file SHA-256.
  Values outside −60–60 °C or 0–1,000 mm count as missing; a cell with values on some days only is left out of that
  year (warning with counts). Years up to the last complete one; a year needs all three files; the package licence is
  checked every build.
- **Dataset** `ro-climate-uat` (UAT, county, national; yearly 1961–last full year), indicators modelled, scenario
  "ANM 1 km", no direction: `tmax_mean`, `tmin_mean` (°C), `precipitation_total` (mm), `hot_days` (max ≥ 30 °C),
  `frost_days` (min < 0 °C). County and national values are the mean over all cells of their UATs. Credit "ANM, via
  data.gov.ro (CC BY 4.0)".

## Consequences
- One MIT managed package. `data/raw` grows by ~7.7 GiB (195 files). First build (8 GB machine, 2026-12-07): download
  536 s, reduction 467 s (inside the 20-minute budget), peak resident 2.53 GB. Later builds read the cache.
- Published 1,047,800 observations (3,224 places × 65 years × 5), 40 MB as 65 yearly files.

## Findings in the data (wave 21 C)
- Dimensions (time, lat, lon); float32; `_FillValue` NaN; lon/lat evenly spaced 0.01°, latitude north to south; one
  day per chunk; deflate level 9 only; no CRS stated (read as WGS 84).
- **The grid changes in 2023:** 1961–2022 972 × 483 cells (306,966 with values, 30,833 outside every UAT); 2023–2025
  temperatures 1,016 × 497, precipitation 1,300 × 621 (~278,000 with values). The observation day changes with it
  (1961–2022 "18 - 18 UTC" for all three; 2023–2025 tmax "06 - 18", tmin "18 - 06", precipitation "06 - 06"): a
  possible break between 2022 and 2023, reported by year and in the notes.
- Cells with values on some days only: 2023 (precipitation 545, tmin 272, tmax 272), 2025 (precipitation 85).
- The temperature files' `description` is the precipitation text (a copy defect).
- **Hand-checked** independently (h5py over libhdf5 2.0.0 and shapely 2.2.0 on ANCPI's raw GeoJSON, no shared code):
  Cluj-Napoca 2025 tmax 15.976 °C / 28.108 hot days (204 cells) = published 15.98 / 28.11; Moroeni 1961 tmin 0.698 °C
  / 147.66 frost days (331 cells) = 0.7 / 147.66; Năsturelu 2000 precipitation 334.27 mm (67 cells) = 334.3; Cluj
  county 2010 tmin 4.2326 °C (81 UATs, 7,848 cells) = 4.23.
