# ADR-0068: Reading ANM's daily climate grids (NetCDF-4) into per-UAT yearly values

**Status:** Proposed (wave 20b, 2026-12-06; plan question 9 assumed: ADR only, no build, no package added in this wave).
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
