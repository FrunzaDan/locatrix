# ADR-0018: OpenStreetMap data as a separate ODbL artifact

**Status:** Accepted (owner decisions 2026-12-02: POIs from OpenStreetMap via Geofabrik as a separate ODbL artifact;
the per-UAT pharmacy ratio is built as its own ODbL dataset). God's Eye phase D, first street-level layers.

## Context
Street-level points (pharmacies, public-transport stops) exist in no official open dataset with a usable licence.
OpenStreetMap (OSM) has them, licensed under the Open Database License 1.0 (ODbL). ODbL is share-alike: a
*Derivative Database* that is publicly used must be offered under ODbL (4.4), keep the licence or its URI with it
(4.2), and the whole of it must be offered in machine-readable form (4.6); a *Produced Work* (a rendered map, a
chart) only needs the notice "© OpenStreetMap contributors" with a link (OSMF attribution guideline). Our other
datasets are CC BY or INS reuse terms and must not become share-alike. The OSMF horizontal-layers guideline says
that filling gaps in one feature type with OSM (schools from OSM where the official network lacks them) makes the
mix share-alike, so a feature type is taken either from OSM or from an official source, never both.

## Options
1. **Mix OSM into existing datasets** (e.g. schools). Rejected: share-alike would spread to the official data.
2. **OSM artifacts kept apart**: own overlays and datasets, each declaring ODbL, with OSM attribution wherever
   shown and the whole data downloadable; official datasets never read OSM-derived data.
3. **Do without OSM** until an official POI source exists. No such source for pharmacies or stops was found.

Input and reader: (a) Geofabrik's `romania-latest.osm.pbf` (334,556,644 bytes, daily) with **OsmSharp** (MIT; last
stable 6.2.0 from 2019, 7.0 only as prereleases, pulls protobuf-net); (b) the same file with **our own PBF reader**
(protobuf + zlib, as for `MvtEncoder`/PMTiles, ADR-0016, and the FileGDB reader, ADR-0017); (c) Geofabrik's free
shapefile/GeoPackage extracts (672/691 MB): larger, simplified classes (`fclass`) without the tags we need
(`opening_hours`, `operator`, `route_ref`), documented only in a PDF.

## Decision
Option 2, with input (b): `Sources/Osm/OsmPbfReader` (dense and plain nodes, ways, relations; raw and zlib blobs;
rejects unknown required features and other compressions) and `OsmPoiExtract` (three passes, about 25 s for
Romania; areas reduced to an interior point, open ways to the vertex nearest their centre). No new package.
- **Snapshot**: the PBF header's replication timestamp (2026-12-01T20:58:13Z for the first build) is the period
  ("as of 2026-12-01") and `sourceUpdatedAt`. Geofabrik's public files carry no user names or ids.
- **Source** `osm` in `SourceRegistry`: licence ODbL 1.0, attribution "© OpenStreetMap contributors", URL
  openstreetmap.org/copyright.
- **Artifact licence**: an optional `licence` (`{id, name, url, commercialUse}`) on `DatasetInfo` and `OverlayInfo`
  (additive; schema stays 1), set by the builder, inherited by a ratio computed from such a dataset
  (`RatioDatasetBuilder.InheritedLicence`; two different own licences cannot be combined). The licence is also
  written into the files: `licence` in the observations JSON, `licence` and `attribution` as RFC 7946 foreign
  members of the overlay GeoJSON. Artifacts without it keep their bytes and versions.
- **Overlays** `osm-pharmacies` (`amenity=pharmacy`) and `osm-transport-stops` (one point per boarding place: bus and
  tram stop nodes; platforms only when no stop node of that kind with the same or no name is within 30 m (bus) or
  50 m (tram); one point per train/metro station or halt, their platforms and stop positions left out; bus
  stations). Properties: name, brand/kind, operator, opening hours or route_ref, municipality (point-in-polygon in
  ANCPI's UAT polygons), OSM link. GeoJSON (1.4 MB and 5.3 MB raw, 0.15 and 0.54 MB gzipped), so cards work as for
  the other point layers; tiles (ADR-0016) when a layer outgrows that.
- **Personal data**: no contact, note or description tags; an `operator` is published only if it names a company
  or public body (SRL, S.A., Regia, Primăria…) or recurs in 3+ features (a pharmacy "operated" by a named person
  was found). Points outside every UAT (the extract reaches into neighbouring countries) are left out and reported.
- **Web app**: a layer or dataset with `licence` puts "© OpenStreetMap contributors" (linked to the copyright page)
  and the licence (linked) in the map's attribution control while shown; the card shows attribution and licence;
  every overlay offers "Download the data (GeoJSON)"; the dataset page states the licence, and its CSV ends with it.
- **Separation**: no official dataset or ratio reads an OSM-derived dataset; maps and charts that show OSM data next
  to other data are Produced Works and only carry the notice.

### Per-UAT density (owner decision 2026-12-02: built)
Options considered: (i) no density; (ii) counts and ratio inside the ODbL artifact only; (iii) a ratio in the CC BY
family (rejected: it would be a Derivative Database of OSM published under the wrong licence). Chosen (ii):
`ro-osm-pharmacies` (count per UAT, county and country sums) and `ro-osm-pharmacies-per-10k` (ratio, ADR-0012),
both ODbL, no `direction` (no cited reference says which density is better). Population: `ro-population-uat`
(INS POP107D, population by domicile on 1 January 2026), the closest date to the OSM snapshot (11 months) and the
denominator of the other per-capita ratios; the census 2021 (usually resident) is five years older. Including it
in an ODbL database is allowed: INS reuse terms ask only for a precise source quote (insse.ro re-use page; Law
109/2007, now 179/2022; R-03 written reply pending), and CC BY 4.0 (SIRUTA, ANCPI polygons) lets adapters license
their adaptation under other terms if attribution is kept and no measure restricts the licensed material
(CC BY 4.0 §3(b), §2(a)(5)(B)). The attributions of INS, SIRUTA and ANCPI stay with the dataset.

## Consequences
+ Street-level layers and a pharmacy density without touching the licences of the other datasets.
+ The contract can state an artifact licence for any future share-alike source.
− OSM coverage is uneven (4,067 pharmacies in 752 of 3,181 UATs); a 0 means "none mapped". The notes say so.
− Exports that combine an ODbL dataset with others (Analytics CSVs, Explore GeoJSON) must carry ODbL; Explore's
  GeoJSON export does, the Analytics exports only list the attributions (follow-up).
− The raw download is 335 MB; `RawStore` buffers it in memory and its HTTP timeout is 5 min (the first download took
  4 min 28 s at about 1.25 MB/s); streaming downloads are agent I's change.
