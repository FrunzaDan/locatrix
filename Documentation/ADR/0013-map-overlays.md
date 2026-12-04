# ADR-0013: Map overlays (stations, events and areas) as a second artifact type

**Status:** Accepted (2026-12-02). Extends the artifact contract of ADR-0009; God's Eye phase C.

## Context
Phase C adds things that are not values of a geographic entity: weather and air-quality stations,
earthquakes and protected areas. They are points or polygons with their own attributes, so they do not fit the
observation table (indicator × geo × period × value). The web app must show them without knowing the country,
the source or the attribute names in advance.

## Options
1. Force them into observations (e.g. "stations per county"). Loses the points themselves.
2. A second artifact type, "overlay": one GeoJSON file per overlay plus a catalog entry that describes its
   properties, styling hints, sources, period, status and provenance.
3. Vector tiles. Not needed at these sizes (at most a few MB, loaded on demand); remains the phase D option.

## Decision
Option 2. `catalog.overlays[]` (optional, additive: schema version stays 1) lists `OverlayInfo` entries:
geometry (`point` | `polygon`), declared `properties` (id, name, kind text/number/date/url, unit, decimals),
`style` (`colorBy` + categories, `sizeBy` + domain), `period`, `status`, `version` and `provenance`. Features live
in `overlays/<id>/features.geojson`, each with `id`, `name` and only the declared properties. `IOverlayBuilder`s
run after the derived datasets; a failed overlay keeps its previous file and is marked stale, like datasets.
`--only <overlayId>` rebuilds one overlay. Values that Locatrix computes (e.g. a station's yearly mean) say so in
the overlay description and notes. Values a builder cannot publish honestly (incomplete years, other licences)
are left empty or out, and reported in the build report.

Indicators derived from overlay sources (share of a UAT's area in protected areas) are ordinary datasets with a
`formula`, so Explore and God's Eye can map them.

## Amendment (2026-12-02): measures
`style.measures` (optional) lists numeric properties a reader may colour the features by instead of the
categories, e.g. the air-quality stations' PM10, PM2.5 and NO2 annual means from dataflow E1a. The publisher
checks that `colorBy`, `sizeBy` and every measure name a declared property (numbers for size and measures).
The web app colours by quantile classes on a second sequential hue (orange), so points stay apart from a blue
fill, and keeps the choice in the URL (`?measures=<overlay>:<property>`). Thresholds such as EU limit values
are stated in the overlay notes, not encoded in the colours.

## Amendment (2026-12-02): value bands
Readers want colours that say whether a value is better or worse, so a numeric property may declare `bands`:
consecutive ranges `{upTo, rating, label}` in ascending order, rated `good`, `fair` or `poor`, the last one
open-ended. A value equal to a bound falls in the lower band (it meets the limit). Bands come from a cited
reference, named in the overlay notes, and are built in the pipeline; the web app never invents thresholds. The
air-quality annual means are rated against the EU limit values in force (2008/50/EC) and the stricter 2030 ones
(Directive (EU) 2024/2881): meets 2030 / meets today's limit only / above today's limit. The PM10 day count is
rated against the 35 days allowed; ozone days above 120 µg/m³ against the 18 days allowed from 2030 and the 25
allowed today (Annex VII target value; one year shown, the legal check averages three). SO2 and CO counts and
maxima are rated against Annex XI and the 2030 rules; where a rule exists only from 2030 (SO2 annual mean, SO2
days above 50, CO days above 4 mg/m³), exceeding it is amber, not red. The publisher rejects bands on non-numbers, non-rising bounds, unknown ratings
or a missing open band. A measure with bands is drawn in the status colours (green, amber, red) with an icon and
label in the legend, tooltip and card. Green and red are hard to tell apart for deuteranopes (validator ΔE 4),
so worse bands are also drawn larger. Measures without bands keep the orange quantile classes.

## Amendment (2026-12-02): property groups
A station that reports seven pollutants has ~25 properties, most empty for any one station. A property may name a
`group` (one pollutant: `PM10`, `CO`, …); the feature card leaves a group out when none of its properties has a
value for that feature (`cardProperties` in `utils/overlay-format.ts`). Ungrouped properties always show, as "Not
available" when empty. Nothing is hidden silently: a data capture of 0 % is a value, and the air-quality overlay
publishes `pollutantsWithoutValues` (its own group) naming pollutants the station lists but that have no series.
The publisher rejects a blank group.

## Consequences
+ New overlays are one builder each; the web app renders any of them from the catalog.
+ Sources and licences are per overlay; attribution appears whenever a layer is on.
− The GeoPackage source needs SQLite: Microsoft.Data.Sqlite (MIT) with SQLitePCLRaw (Apache-2.0) and SQLite
  (public domain).
− Overlay files are downloaded whole; the protected areas layer is ~1.2 MB gzipped.

## Amendment (2026-12-04, wave 13 plan 04h; accepted by the owner 2026-12-04): every point overlay names its UAT

Four point overlays had no `uat` property (`earthquakes`, `air-quality-stations`, `weather-stations`,
`osm-transport-stops`), so they could not be joined to places (Research 07 `correlations.md` §1a, D14). Every point
overlay now carries `uat` (the canonical id of the UAT that contains the point, by point-in-polygon on the published
UAT boundaries, as the OSM facility layers do) and `municipality` (its name); a point outside the country has neither
and is counted in the build report (earthquakes in the bounding box but outside Romania stay on the map). The feature
card links the place. Counts per UAT from these layers are datasets of their own (a point-count spec kind, wave 14).
