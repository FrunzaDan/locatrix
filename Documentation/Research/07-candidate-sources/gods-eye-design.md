# gods-eye-design: how the researched data could live in God's Eye (design research, 2026-12-04)

Design only, no code. Read: `ai_docs/gods-eye.md`, `web-map.md`, `web-views.md`, `web-colour-a11y.md`,
`Documentation/Research/05-gods-eye.md`, `gods-eye.component.html`, `place-dossier.component.html`, `utils/palette.ts`,
`catalog.json` (124 datasets, 11 overlays) and every research file in this folder (education-health, public-money,
environment-hazards, transport-infra, live-transport, live-webcams, correlations, discovery, cadastre-land, inventory;
app-design.md links here for God's Eye). Probes I ran on 2026-12-04 are marked
**(probed)**; everything else cites the research file it comes from.

**Data-dependency marks** used on every idea:
- **[built]**: already in the catalog (dataset/overlay id given).
- **[V]**: source verified usable in a research file (access + licence read).
- **[P]**: partly verified (licence or access or join still open; the open point is named).
- **[N]**: not verified / blocked (terms unread, key needed, service down).

## 0. Short answer

God's Eye already has the right skeleton: one fill, many overlays, every choice in the URL, a dossier, a period player,
a table view. The design below keeps that and adds three things: **(a) curated "scenes"** that are only URLs plus a
question (ship with no backend and no new source), **(b) a "Live" section** with its own visual grammar and an honest
label, and **(c) a "Now / History" time switch**. Only one live source is browser-direct and clean today: **USGS
earthquakes** (CORS `*`, public domain). Every other live feed needs a proxy (M2) or an owner decision on terms.

## 1. Layer model

Four kinds, each with its own look so a reader can tell "published value" from "someone else's live signal" at a glance.

| Kind | What | Looks | Moves | Label (always visible when on) |
|---|---|---|---|---|
| **A Fill** | one indicator per place (today) | rating colours vs reference, grey no data, hatch for coverage gaps (unchanged) | only through the period player | indicator, period, source (existing legend) |
| **B Overlay** | points, areas, **lines (new)** | points: circles on `SEQUENTIAL_ORANGE` or `STATUS`+icon; areas: outline/hatch/`NATURE_GREENS`; lines: width by a measure, ink colour | static | title, period, feature count, licence, download (existing) |
| **C Summary** | a live feed summarised per place/year (hotspots, quakes, trains/day) | published twice: a **dataset** (fill, ranks, dossier) and a **yearly point overlay** filtered by the player's period | follows the period player | "Summary of <feed>, <year>; counted by Locatrix from <source>" |
| **D Live** | positions/images fetched now (quakes, warnings, aircraft, webcams, transit) | **shape + ink, not colour**: dark ink glyph (`mapInk().line`) with a surface halo, one shape per kind (circle-ring quake, arrow aircraft, rounded bar train, camera glyph); no rating colours ever | updates in place; fades with age; never blinks | chip **"Live · not checked by Locatrix"**, source + licence link, "updated 14:32 (40 s ago)", state |

Rules that hold for every kind:
- **One fill.** C datasets join the fill list like any dataset (category "hazards"/"transport"); live data never
  colours places (a live value is not a published value).
- **Panel order:** Scenes · Colour areas by · Overlays · **Live** (new section, collapsed, every layer off by default)
  · Basemap. A live layer is never switched on by a scene without the reader seeing the Live chip.
- **On/off is explicit**: one `mat-slide-toggle` per live layer, plus a "Pause all live" button in the section header
  and in the collapsed map buttons. Turning the section off stops all network polling (not only drawing).
- **Live states** (word + icon, never colour alone): connecting · live · **stale** (no update for 2× its interval: glyphs
  go grey `NO_DATA`, text "last update 6 min ago") · **failed** ("could not be reached; nothing shown", glyphs removed,
  never the last good positions dressed as current) · paused (tab hidden, history mode, or reader).
- **Age fade:** a live glyph's opacity steps down with the age of its own report (e.g. 100 % < 1 interval, 60 % < 2, then
  removed). The quake layer uses age as its main channel (last hour / day / week) because age is the information there.
- **URL:** `?live=quakes,warnings` stores which live layers are on, never positions, ids or times. A shared link
  re-fetches; a followed aircraft is a hand-off, not a bookmark (idea borrowed from bilawalsidhu/gods-eye-view, see §8).
- **Colour:** quakes by magnitude on `SEQUENTIAL_ORANGE` (no direction: never red); ANM warnings by their official
  code (yellow / orange / red is a *cited* severity, so red is allowed there, with icon and "Cod roșu" text); FIRMS
  hotspots `SEQUENTIAL_ORANGE` by count, never red (a detection is not a verdict); stations/roads in map ink.

### Zoom and density rules (start values, to measure)

| Layer | z5–7 country | z8–10 region | z11+ town | Cap per layer |
|---|---|---|---|---|
| Quakes live (USGS 24 h / 7 d) | all, size by magnitude | all | all | feed size (hundreds/day worldwide; filtered to the country bbox) |
| Fire hotspots yearly (C) | per-UAT fill only, points hidden | points clustered | points | ~3–10 k/yr (VIIRS file 424 KB for 2023: rows not counted) |
| Rail stations (B) | stations above a trains/day threshold | all with names | all | 1,695 stops |
| Scheduled trains (computed) | dots, no labels | dots + train number on hover | + next stop | count not measured; compute from GTFS before deciding |
| Aircraft (D, proxy) | arrows, no labels | + callsign on hover | same | 2,000 drawn; more → "too many to draw, zoom in" |
| Webcams (D) | clusters with counts | clusters below 15 px | glyphs | cluster always on |
| Roads under construction (B lines) | all 228 lines | + progress labels | same | n/a |

## 2. Scenes (guided views)

A scene = a stored God's Eye URL (fill, compare, overlays, period, value view, camera) + a one-line **question** + the
caveat + "what to look for". It asks and points, never states a result. Scene lists live in country content (pipeline
`Countries/<CC>/` content → catalog `scenes[]`), not in app code (no hard-coded geography). Panel: "Scenes" cards at the
top; opening one sets the URL; a small banner "Scene: <title> · question · Leave scene" stays until the reader changes
any layer.

| # | Scene | Layers (ids) | Question it asks | Caveat shown | Data |
|---|---|---|---|---|---|
| 1 | **Water's edge** | fill `ro-flood-zone-share.flood_zone_share` (UAT) · compare `ro-population-density.population_density` · overlays `ro-flood-zones`, `ro-population-grid` | Where do the 10-year flood zones cross the dense 1 km cells? | flood zones are the 2016–17 IGSU edition | [built] |
| 2 | **How far to care** | fill `ro-osm-health-distance.hospital_distance_km` · compare `ro-census-age-shares.share_65_plus` · overlay `osm-hospitals` | Which places are both far from a hospital and older than the country? | OSM points; distance by road not computed | [built] |
| 3 | **The register and the map** | fill `ro-school-network.education_units` · compare `ro-osm-schools.schools` · overlay `osm-schools` | Where does the map show schools the ministry list does not (closed or merged, e.g. the Cisnădioara case)? | a check of two sources, not a count of schools; units include attached structures | [built] (correlations §3 measured 87 UATs with OSM > ministry: the stale-point candidates) |
| 4 | **Public money, per person** | fill `ro-local-budget-per-capita.expenditure_per_capita` (period player 1999–2024) · next: compare procurement per inhabitant | Where does contract value per inhabitant stand apart from what the budget says is spent? | contract value at signing ≠ spending; utilities don't map to a UAT | [built] fill; procurement [P] (CUI bridge 85 % on one quarter, name→SIRUTA not run; public-money.md) |
| 5 | **Hotter summers ahead** | fill RO-ADAPT tropical days / heat-wave days per UAT, period player 1971→2100, value view "change since 1971–2000" · compare `share_65_plus` | Where do older populations meet the largest projected rise in hot days? | **modelled projection, scenario RCP4.5/8.5**, not observed | [P] CC BY 4.0, files 200; `ID` = SIRUTA not verified (environment-hazards.md) |
| 6 | **Fire from space** | fill FIRMS hotspots per UAT per year · compare `ro-protected-area-share.protected_area_share` · overlays hotspots (year), `ro-protected-areas` | Do satellite heat detections cluster inside protected land or on farmland, and in which years? | many detections are stubble burning; confidence/type filtered | [P] CC0, country CSV path undocumented (environment-hazards.md); forest share needs CORINE [N] (CLMS 503) |
| 7 | **Shaking ground** | overlay `earthquakes` (built) + EMSC cross-check, period player by year · fill `ro-population-density.population_density` · later: GHSL built-up per UAT or TEMPO `LOC108B` building permits since 2002 | Who lives inside the Vrancea arc of past epicentres, and how much has been built there since? | epicentre ≠ shaking (Vrancea quakes are deep): a map pair, never a scatter; USGS M≥3 since 1990, EMSC thin before 2005 | [built] quakes (no `uat` yet: correlations D14); EMSC [V] CC BY 4.0; building age per UAT **not found** in census 2021 (cadastre-land #13); GHSL [V] CC BY 4.0; LOC108B [V] (discovery) |
| 8 | **Rails and people** | overlay rail stations (sized by trains/day) · fill trains per day per 10k inhabitants · overlay `ro-population-grid` · optional scheduled trains | Which dense places have few or no trains a day? | timetable, not actual service | [P] OGL-ROU-1.0 XML + MIT/WTFPL exporter coords; stop-id ↔ station-code match not checked (transport-infra.md, live-transport.md) |
| 9 | **Roads being built** | line overlay CESTRIN `ProgramConstructie` coloured by `stadiu_actual_fizic`, filtered by `an_deschidere` with the player · fill `ro-registered-vehicles-ratios.passenger_cars_per_1000` | Which counties with many cars per person are still waiting for their motorway? | item has no licence text; progress is CNAIR's own figure | [P] keyless FeatureServer, `licenseInfo` empty (transport-infra.md) |
| 10 | **Air we breathe** | overlay `air-quality-stations` (colour by PM2.5 annual mean, `STATUS` bands vs the cited EU limit) · overlay `ro-population-grid` · fill `ro-population-density` | How many dense cells have no station near them? | annual means 2024; station coverage, not exposure | [built] |
| 11 | **A place, right now** (dossier) | live quakes 24 h · ANM warnings for the county · nearest working webcams · next scheduled departures | What is happening around here today? | every item labelled live/scheduled, source, time | quakes [V] (probed); warnings [P] (no CORS, probed); webcams [N] key; departures [P] |
| 12 | **Monuments in places that empty** | overlay LMI monuments (Wikidata P1770, 7,073 with coordinates, wave 14) + INP places of worship (SIRUTA on 93 %) · fill `ro-population-uat.population_domicile`, value view "change since 2011" | Where do listed monuments stand in places losing the most people, and who will look after them? | Wikidata is a community copy of the official list (official PDFs have no coordinates) | [P] Wikidata CC0, INP OGL-ROU-1.0, 2014 list (inventory.md 3.1b, 3.3) |

Scenes 1–3 and 10 need nothing new: they can ship as the first content. Later candidates: **"A day seen from space"**
(NASA GIBS true colour of a chosen date under the boundaries, with flood zones or quakes; [P] CORS `*` and 200 for a
MODIS Terra 2025-06-01 tile **(probed)**, a VIIRS layer name 404'd for Dec 2026, GIBS terms not read, Terra MODIS ended
2026-12-01); **turnout per UAT** (AEP per polling station with SIRUTA, CC BY 4.0, discovery.md; turnout only, party
maps need an owner decision as 05 §4 already says); **farmland and dry seasons** (APIA LPIS per UAT, CC BY 4.0, with
RO-ADAPT dry days; cadastre-land, discovery).

Every scene card also offers **"Open as a scatter"**: the same X/Y in Analytics → Correlation (the correlation note's
views #3, #9, #12, #23, #25 are scenes 2, 1/10, 1, 5, 7 seen as charts), so the map and the chart ask the same question.
Scene texts carry the correlation note's pitfalls: both periods named, the domicile-vs-resident denominator (D1, a
median 7 % gap) on every per-inhabitant scene, n shown where a series exists only for a subset of UATs.

## 3. The dossier: static and live in one panel

Order, top to bottom (today's header, facts, actions and dataset groups stay):
1. **Header** (unchanged): level, name, Zoom to, CSV, Open place page, Open parent.
2. **"Around here now"** strip, only when at least one live layer is on, collapsed to one line ("2 earthquakes nearby
   today · Cod galben in the county · 3 webcams"), expandable; each row: what, distance, time, source, **"live, not
   checked by Locatrix"** or **"scheduled (timetable)"**:
   - quakes within ~100 km in the last 24 h / 7 d (USGS; magnitude, place text from the feed, time ago);
   - the ANM warning for its county (type, colour code, interval, ANM credit);
   - up to 3 nearest webcams that passed the build check *and* the browser re-check (thumbnail only after a click,
     "checked 14:31"; a cam that fails is silently removed from the strip but counted in the layer's state text);
   - the place's stations: next 3 scheduled departures (train number, destination, time) from the timetable;
   - never: aircraft lists for a place (privacy-neutral but noisy; the map is enough).
3. **"Hazards and environment"** (new group, C summaries): fire detections this year and trend, quakes per year,
   flood-zone share, protected share, projected hot days (with "modelled").
4. Existing dataset groups (values, rank, country value, verdict, flags).
5. **Nearest of each overlay** (05 §5 idea, not built): nearest hospital, school, station, air station, monument
   with distance; **"two sources"** line where they disagree (ministry 4 schools, OSM 6: correlations §3), as a
   check, not a value.

CSV export stays **static only** (live items are not redistributed; storage terms differ per source). The place page
gets the C summaries, never the live strip.

## 4. Time

- **History (today's period player)**: C overlays follow the selected period (hotspots of 2023, quakes of 2023); a C
  overlay with no data for the period shows "no data for <period>", never an older year (05 §5.6). Line overlays with a
  year field (roads by opening year) filter "opened by <period>".
- **Now**: a segmented control above the period select: **History | Now**. "Now" sets the fill to its latest period
  (labelled "latest published: 2024", because a published value is never "now") and starts the live layers. Entering
  History, or pressing play, **pauses** live layers with a note "Live layers are paused while you look at history".
- **Timetable clock** (no storage needed): for scheduled trains, a 24 h scrubber (today's service calendar) moves dots
  to where the timetable puts them; label "scheduled positions from the timetable, not live". Positions are
  interpolated between consecutive stops; along OSM rail lines only if that ODbL use is accepted, else straight
  segments drawn dashed so they are not mistaken for track.
- **Replay of the last hours**: possible without storage only where the provider keeps history: USGS's own 1 h / 24 h
  / 7 d / 30 d feeds give a "last 7 days" replay of quakes in the browser. For aircraft, ships or webcams a replay needs
  Locatrix to store snapshots → M2 and only where terms allow (adsb.fi/OpenSky non-commercial and no resale; Windy:
  images only via fresh API URLs; live-transport.md, live-webcams.md). Default: **no replay** for those.

## 5. Performance, battery, accessibility

**Performance (start budgets; to measure in `e2e/performance.spec.ts`):**
- Live points as MapLibre GeoJSON sources + circle/symbol layers (no new dependency; deck.gl/Cesium would need a licence
  check and a bundle budget, not needed at these counts). Up to ~2,000 moving symbols per layer, ~5,000 live in total;
  beyond, cluster or say "zoom in". Clustering on for webcams and hotspots.
- Update by `setData` of the whole snapshot at the source's cadence: quakes 60 s (the feed sends `max-age=60`,
  probed), proxied feeds 10–15 s, webcams on open only. Interpolation between updates via `requestAnimationFrame` only
  while the layer is visible and the tab is visible; capped at 30 fps; off under reduced motion (jump to the new spot).
- Battery and data: stop all polling when `document.visibilityState` is hidden, after 10 min without interaction
  ("Live paused, resume"), and when `navigator.connection.saveData` is set (show the button, don't auto-start).
- Static C overlays (hotspots per year) as PMTiles past ~10 k features, as the other big overlays (ADR-0016).

**Accessibility (WCAG 2.2 AA, ADR-0024):**
- Live layers are in the **table view** (`lx-feature-table` per live layer: what, where, time, source, age), so a
  keyboard or screen-reader user can read what the map shows.
- **No chatter**: the polite live region never reads every update. A "Live summary" button (and a map key, e.g. `L`,
  added to `MAP_KEYS`) reads: "Earthquakes, USGS, updated 14:32: 3 in the last 24 hours, the strongest magnitude 3.1,
  42 km north of Focșani, 2 hours ago." State changes (live → stale → failed) are announced once.
- **No flashing**: a new event gets one ring that grows and fades once (≤ 1 s, no repeat), never a blink; nothing at
  all under reduced motion. Motion never carries meaning (styles.scss rule); age is carried by opacity *and* text.
- Glyph shape + text label carry the kind; colour only adds magnitude (orange ramp). Red only for a cited severity
  (ANM code). Grey = stale/no data. Dark mode through `themedColor` / `mapInk` like every map colour.
- Webcam images: alt text "Webcam <name>, <operator>, image of <time>"; no autoplay of video streams; play is a button.

## 6. ADRs and owner decisions

**ADRs to write before building:**
1. **Live layers in a static site**: the allow-list rule for browser-direct sources (CORS open, keyless, terms allow
   display, no storage) vs proxy (M2); the label, states, polling and battery rules above; what may enter the URL.
   USGS quakes would be the first; ANM warnings fail the rule today (no `Access-Control-Allow-Origin`, probed).
2. **Scenes as content**: a `scenes[]` file per country pack; a scene is a URL + texts; validated in the build
   (every id in a scene must exist in the catalog, or the build report says so).
3. **Line overlays and time-filtered overlays** (ADR-0013 amendment): `geometry: line`, a `periodField` that the
   player filters on (roads by opening year, hotspots by year).
4. **Scheduled-movement layer**: computed in the browser from a published timetable, never called "live".
5. **Webcam discovery + health check** (live-webcams.md design): build-time discovery and check, browser re-check,
   publish only working cams, key exposure question.
6. **Proxy / M2 trigger**: "a live source needing a key or a proxy" as a trigger (relates to open item O10).

**Owner decisions:**
- **Commercial or not.** OpenSky, adsb.fi, airplanes.live, Open-Meteo's free API are non-commercial; this decides
  whether aircraft can ever be shown (live-transport.md).
- Live layers at all, or only C summaries? (The product promise "every value is cited and checked" vs "live, not
  checked by Locatrix".)
- A Windy key in browser code (exposed) or wait for a proxy; whether to create a Windy account (I may not).
- Taking ANM warnings via proxy vs a build-time snapshot (stale by hours: probably not worth it).
- Accepting sources with empty licence fields (CESTRIN) with "licence not stated" in the build report.
- Building age per UAT (census 2021 construction period) as the next census table, for scene 7.
- Using OSM rail lines (ODbL) to draw scheduled trains along track.
- Elections: turnout per UAT only, or party results too (05 §4 rule; discovery.md found per-station files with SIRUTA).
- "God's Eye" as the page name, given the "God's Eye View" trademark noted in §8.

## 7. Phased plan

| Phase | Ships | Backend? | New source? |
|---|---|---|---|
| **G0 Scenes** | panel "Scenes" + banner; scenes 1, 2, 3, 10 (and 4 with the fill only) as content | no | no |
| **G1 First live layer** | Live section, states, labels, Now/History switch, table rows, "Live summary"; USGS quakes 1 h/24 h/7 d browser-direct; dossier "Around here now" with quakes only | no | no (USGS already a source; feed probed) |
| **G2 C summaries** | `uat` property on `earthquakes`, `air-quality-stations`, `weather-stations`, `osm-transport-stops` (correlations D14: makes quakes per UAT and the dossier's "nearby" exact); FIRMS hotspots per UAT + yearly overlay (scene 6); RO-ADAPT (scene 5); EMSC cross-check (scene 7); rail stations + trains/day (scene 8); CESTRIN lines (scene 9); procurement per inhabitant (scene 4) | no | yes, each through the usual source checks |
| **G3 Timetable clock** | scheduled trains moving; departures in the dossier | no | rail GTFS (G2) |
| **G4 Proxied live** | ANM warnings, webcams (Windy), aircraft (adsb.lol after terms), city transit (mo-bi, Tranzy) | **M2 proxy** | yes; terms first |
| **G5 Replay** | stored snapshots where terms allow | M2 + storage | — |

## 8. Inspiration checked

- https://github.com/bilawalsidhu/gods-eye-view: code **MIT** (LICENSE read 2026-12-04); its LICENSE says the bundled
  data is **not** MIT (TeleGeography CC BY-NC-SA 3.0, OSM ODbL, FIRMS CC0); "God's Eye View™ is a trademark of
  Metaversity LLC" (README). Locatrix takes **ideas only**, no code or data: a live target is "a handoff, not a
  bookmark"; with nothing selected, an Inspect panel "describes the current view"; layers that are estimates say so.
  Not taken: ALPR cameras, CCTV poses, cockpit/FLIR modes (privacy and "never invented" rules). The page name "God's
  Eye" vs that trademark: an owner question (not a legal opinion).

## 9. Not verified

- Point counts at peak for aircraft over Romania, simultaneous scheduled trains, FIRMS rows per year: not measured.
- MapLibre limits above are working estimates, not benchmarks.
- GIBS terms of use and current VIIRS layer names; NASA licence taken from the earthdata page quoted in
  environment-hazards.md.
- ANM `meteoapi` terms beyond the data.gov.ro CC BY 4.0 of `alerte-meteorologice`; its sample `dataAparitiei` was
  `2026-12-04T40:00` **(probed)**: a malformed time, so a reader must validate times and report bad ones.
- EMSC: CORS `*` on the FDSN query **(probed)**; its real-time websocket not checked.
- Building-age (not found per UAT), CORINE (CLMS 503), ANCOM sources: not usable yet.
- Boundaries: ANCPI's geoportal is still down after the July 2026 attack, but the Esri-hosted UAT FeatureServer that
  Locatrix builds from answers (cadastre-land §1), so God's Eye is not affected.
