# ADR-0068: Reading ANM's daily climate grids (NetCDF-4) into per-UAT yearly values

**Status:** Accepted (wave 21 C, 2026-12-07: the spike passed and `ro-climate-uat` is built; see "Spike result" and
"As built"). Proposed in wave 20b, 2026-12-06 (plan question 9 assumed: ADR only, no build, no package added then).
Builds on ADR-0049 (large source files: streamed, reduced once, cached) and ADR-0017 (GDAL not taken for FileGDB).

## Context
- ANM (Administrația Națională de Meteorologie) publishes daily gridded precipitation, minimum and maximum temperature
  for 1961–2026 on data.gov.ro, package `date-meteorologice-zilnice-gridate` (organisation
  `administratia-nationala-de-meteorologie`, `license_id` **CC-BY-4.0**, `package_show` 2026-12-06, metadata modified
  2026-06-16): 198 resources, one file per variable and year (`daily_precip_YYYY.nc`, `daily_tmin_synop_YYYY.nc`,
  `daily_tmax_synop_YYYY.nc`, 66 years each) at `https://opendata.meteoromania.ro/data/daily/<var>/…`. ANM's portal
  https://opendata.geo.meteoromania.ro/ describes "homogenised 1 km gridded climate datasets" under "CC BY 4.0"
  (Research 07, 2026-12-04; a 0.01° grid, also as GeoZarr there, not opened).
- Sizes measured by HEAD (2026-12-06): precip 1961 15,988,259 B; precip 2024 25,490,373 B; tmax 2025 51,010,811 B;
  tmin 2026 37,989,410 B (Last-Modified 2026-12-06 13:33: the current year is rewritten daily). All 198 files: about
  5–7 GB (estimated from these four, not measured).
- Format, read from the first 4,096 bytes of `daily_precip_2024.nc` (one Range request): an **HDF5 superblock v2**, so
  NetCDF-4, not classic NetCDF (`CDF\x01`); attributes `title` "Cantitatea zilnica de precipitati 06 - 06 UTC",
  `institution` "Administratia Nationala de Meteorologie, Sectia de Climatologie", `source` "copyright: MeteoRomania";
  dimensions `lon`, `lat`, `time`. The `history` attribute holds a person's name and e-mail: never copied (ADR-0048).
  Grid size, chunking, compression filters, fill value and CRS are **not verified** (they need a reader).
- No reader exists in the pipeline; ADR-0017 rejected GDAL (native chain of curl, hdf5, netcdf-c … each with a licence).
  The heap cap is 3 GiB on an 8 GB machine; one year of one variable is about 451,000 cells (0.01° over Romania's
  bounding box, 960 × 470, estimated) × 365 days × 4 bytes ≈ 0.66 GB uncompressed.

## Options
1. **PureHDF** (NuGet `PureHDF` 2.2.0, licence **MIT** per its nuspec, no NuGet dependencies, managed code only): reads
   HDF5 and therefore NetCDF-4 (groups, datasets, attributes, chunked and compressed layouts; deflate and shuffle are
   built in per its documentation, not verified on these files). Reads hyperslabs, so one day or one chunk at a time.
2. **SDSLite** (NuGet `SDSLite` 3.0.1, **MIT**, no NuGet dependencies): its NetCDF provider calls the native netCDF-C
   library (which brings HDF5 and zlib) that must be installed on every machine (per its documentation, not verified
   here). A native dependency the build scripts would have to install and licence-check.
3. **HDF.PInvoke.1.10** (1.10.612, licence file `COPYING`, the HDF Group's BSD-style licence): P/Invoke over native HDF5
   binaries shipped in the package; low-level C API.
4. **GDAL** (`MaxRev.Gdal.Core` 3.13.3.661, MIT wrapper, plus native runtime packages): reads everything, but ADR-0017
   declined its native dependency chain; nothing has changed that.
5. **Write a minimal reader:** HDF5 superblock v2, object header v2, link storage (fractal heap, v2 B-tree), chunk
   indexes (single, implicit, fixed and extensible arrays, v2 B-tree), deflate and shuffle filters. ADR-0017's FileGDB
   reader was one format with a public spec of ~40 pages; HDF5's is several hundred. Weeks, high risk.
6. **GeoZarr** from opendata.geo.meteoromania.ro: JSON metadata and compressed chunk files over HTTP; the compressor
   (blosc needs a native library; zstd or zlib would not) is **not verified**.

## Decision (proposed)
Option 1, after a one-year spike that confirms the grid size, chunking, filters, fill value and CRS of one file per
variable; if PureHDF cannot read them, option 6 (if the compressor is managed) before any native option.
- **Reduction (ADR-0049):** each file is read through `RawFile.OpenRead()` chunk by chunk, never whole; a cell → UAT
  table (cell centre in the UAT polygon, built once per boundary edition with the existing point-in-polygon index, cached
  under `data/raw/_computed/`) turns each day into per-UAT means; the yearly per-UAT result is cached by the file's SHA-256.
- **Artifact:** one dataset `ro-climate-uat` (UAT, county and national, yearly 1961–last full year): mean daily maximum
  and minimum temperature, annual precipitation, days with maximum ≥ 30 °C, days with minimum < 0 °C (5 indicators,
  indicator kind `modelled`, interpolated from stations, `ai_docs/indicator-kind.md`). 3,224 places × 65 years × 5 =
  1,047,800 observations ≈ 63 MB uncompressed at the 60 bytes per observation measured on `ro-local-budget-uat`
  (523,689 observations, 31,732,848 bytes, 2026-12-06), partitioned by year like it. Credit "ANM, via data.gov.ro (CC BY 4.0)".
- **Build-time budget:** first build: download 5–7 GB once (resumable) and decompress about 130 GB of daily grids
  (198 × 0.66 GB, estimated), at most 20 minutes on the 8 GB machine; later builds read the cached per-year results
  (seconds). The current year is left out until it is complete.

## Consequences
- One new MIT package with no native code; the licence check of ADR-0049 holds. Nothing is added in this wave.
- `data/raw` grows by 5–7 GB (git-ignored); agent clones copy it once.
- If the spike fails on every managed route, the grid stays out and RO-ADAPT's per-UAT tables (already aggregated by
  ANM's consortium) remain the climate source.

## Spike result (wave 21 C, 2026-12-07)
- **Licence:** PureHDF 2.2.0's nuspec (https://api.nuget.org/v3-flatcontainer/purehdf/2.2.0/purehdf.nuspec, read
  2026-12-07): `<license type="expression">MIT</license>`, empty dependency groups for net6.0 and net8.0 (no NuGet
  dependencies, no native code); its repository at the release commit (github.com/Apollo3zehn/PureHDF, `LICENSE.md` at
  c2cea464): "MIT License … Permission is hereby granted, free of charge …". Added to `Directory.Packages.props`.
- **Read:** one year of each variable (2025), then 1961 and 2024, all read correctly by PureHDF (`H5File.OpenRead`,
  a hyperslab of one day per read). Written by netCDF 4.8.1 / HDF5 1.10.7 (`_NCProperties`).
  - Dimensions (time, lat, lon); 32-bit floats; `_FillValue` NaN (outside ANM's mask); lon/lat float64, evenly spaced
    0.01°, latitude north to south; time int32 "days since <previous year>-12-31T18:00:00" (tmax) or "…T06:00:00" (tmin,
    precipitation; 1961: "days since 1960-12-31 18:00:00"), values 1 … 365/366.
  - **Not one grid:** 2024–2025 temperatures 1,016 × 497 cells (lon 20.0178–30.1678, lat 43.3789–48.3389),
    precipitation 1,300 × 621 (lon 18.2329–31.2229, lat 43.0427–49.2427); 1961 all three 972 × 483 (lon 20.135–29.845,
    lat 43.535–48.355). Cells with values per day: 278,152 (2025 temperatures), 306,966 (1961).
  - Chunking: one day per chunk (`[1, lat, lon]`); filter: deflate (id 1) level 9 only (no shuffle, no Fletcher32;
    found by wrapping PureHDF's filters). CRS: none stated (no `grid_mapping`, no `crs` variable); degrees east and north,
    read as WGS 84.
  - Observation day (title attribute): 1961 "18 - 18 UTC" for all three; 2025 tmax "06 - 18 UTC", tmin "18 - 06 UTC",
    precipitation "06 - 06 UTC". The temperature files' `description` is the precipitation text (a copy defect).
  - Timings (Apple M-series, 8 GB): open 0–34 ms; a year read day by day 1.0–2.0 s per file (2025: tmax 1.33 s, tmin
    2.01 s, precipitation 1.88 s); three files in one process 5.3 s, peak resident memory 113 MB (`/usr/bin/time -l`);
    PureHDF allocates 1.5–2.4 GB per file-year in short-lived buffers (collected).
- **Verdict:** passes. The current year's files (2026) are rewritten daily and left out.

## As built (wave 21 C, 2026-12-07)
- Package `PureHDF` 2.2.0 (MIT) in `Directory.Packages.props` and `Locatrix.BusinessLogic.csproj`; source file
  `Countries/RO/Sources/Anm/anm-climate-grids.source.json`. Code in `Countries/RO/Sources/Anm/`: `ClimateGridReader`
  (grid, time axis checked to be every day of the year once, one day per read, per-cell sums, valid days, threshold days;
  values outside −60–60 °C or 0–1,000 mm count as missing), `ClimateCellTable` (cell centre → UAT through
  `LowestLevelLocator` over the pack's full-resolution polygons; a UAT with no cell centre takes the cell nearest its
  interior point and does not weigh in county or national means), `ClimateYearReduction`, `ClimateUatBuilder`
  (registered in `AnmModule`). Romanian texts: `Core/Localisation/ro/climate-grids.json`.
- Years and files from the data.gov.ro package (licence checked to be CC-BY-4.0 on every build); years up to the last
  complete one (the clock's year − 1); a year needs its three files. A cell with values on some days only is left out
  of that year (warning with counts).
- Indicators (modelled, scenario "ANM 1 km", aggregation none, no direction): `tmax_mean`, `tmin_mean` (°C),
  `precipitation_total` (mm), `hot_days` (maximum ≥ 30 °C), `frost_days` (minimum < 0 °C); the day counts are counted
  per cell and averaged. County and national values are the mean over all cells of their UATs.
- Caches (`data/raw/_computed/`): `ro-climate-uat-cells-<grid>` per grid (key: reducing code, grid coordinates, SHA-256
  of the UAT polygons) and `ro-climate-uat-<var>-<year>` per file (key: reducing code, the file's SHA-256, the table's
  key). 199 entries, 54.5 MB (195 file results and 4 cell tables: two precipitation grids differ only in the 15th
  digit of the longitudes).
- First build (8 GB machine, 2026-12-07): download 195 files, 7.7 GiB (8,073,996 KiB on disk), 536 s at one request at
  a time; reduction 467 s for 195 files with two at a time (step 471.4 s, inside the 20-minute budget); peak resident
  memory of the whole run 2.53 GB (`/usr/bin/time -l`; heap cap 3 GiB). A later build reads the cached results (not
  timed in this wave: one run was allowed).
- Published: 1,047,800 observations (3,224 places × 65 years × 5), 40 MB as 65 yearly files (estimate above: 63 MB).
- Found in the data: the grid changes in 2023 (1961–2022: 972 × 483 cells, 306,966 with values, 30,833 of them outside
  every UAT polygon; 2023–2025: temperatures 1,016 × 497, precipitation 1,300 × 621, about 278,000 with values) and the
  observation day with it (1961–2022 "18 - 18 UTC" for all three; 2023–2025 tmax "06 - 18", tmin "18 - 06",
  precipitation "06 - 06"): a possible break between 2022 and 2023, reported by year and in the notes. Cells with
  values on some days only: 2023 (precipitation 545, tmin 272, tmax 272) and 2025 (precipitation 85).
- Hand-checked independently (h5py over libhdf5 2.0.0 and shapely 2.2.0 on ANCPI's raw GeoJSON pages, in a scratch
  folder, sharing no code with the builder): Cluj-Napoca 2025 tmax 15.976 °C / 28.108 hot days (204 cells) =
  published 15.98 / 28.11; Moroeni 1961 tmin 0.698 °C / 147.66 frost days (331 cells) = 0.7 / 147.66; Năsturelu 2000
  precipitation 334.27 mm (67 cells) = 334.3; Cluj county 2010 tmin 4.2326 °C (81 UATs, 7,848 cells) = 4.23.
