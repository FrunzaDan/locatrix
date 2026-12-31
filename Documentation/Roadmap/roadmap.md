# Roadmap

Open work and what waits for the owner. Current state and known issues: `ai_docs/workflows/status.md`. A prepared or running
wave: `agent-plan-<date>.md` in this folder.

## Milestones

| Milestone | Goal | State |
|---|---|---|
| M1 Static data platform | Real Romanian data end to end, every number cited | Done 2026-12-03 |
| M1.5 Public static release | Host, data out of git, Romanian reviewed | Owner-led; data bundle on (ADR-0039); nothing released |
| M2 Platform backend | API, PostgreSQL/PostGIS, jobs, geography versioning, auth, a proxy for live feeds | When a trigger holds |
| M3 Private data, advanced analytics | Uploads, spatial joins, composite indices, a second country | Later |

M2 triggers (ADR-0001): auth, uploads, spatial queries at run time, over ~10 MB per view,
admin-triggered imports, a source that cannot be reduced to aggregates at build time (O10), and a live source that
needs a key or a proxy (ADR-0053, proposed).

## Open work

Choices taken at the recommendation in waves are marked **assumed** in their ADRs; the owner may overturn any,
including the modularity layout (ADR-0062 amendment), the `-points` overlay names (ADR-0063) and "no data
partitioning now" (ADR-0064).

Leftovers from the waves:
- **Getting there (2026-12-23):** city trips with a single stop are not mentioned on the stop's card (needs a third `leftOut` reason).
  Bucharest's city feed ends 2027-01-05 and others from 2026-12-30: a new package is due in January.
- **Distance and similar places (ADRs 0146, 0147), choices the owner may want to change:** a large city from 150,000 residents; the five traits and nine measures of a similar place; from where on
  "few places are like this one". Smaller wishes the examples left in
  [Research 19](../Research/19-examples-for-every-analytics-tab.md): one indicator divided by another over time, sums over several years, road deaths per inhabitant.
- **Ideas for visitors (2026-12-23):** raw station names in Bucharest's trains; a birth year out of range in the address is ignored
  silently; the swipe bar gives no warning if the years between fail to load; "Unnamed pharmacy" stays English in the downloaded
  file; "What is here" is about 1,100 px tall on a phone, before the map.
- **Business (wave 24):** shares over fewer than 20 firms not ranked (ADR-0103); seat ≠ place of activity; MF 2025 still filling yet used by Links
  found; ANAF files 2018–2024 not read (46 % of 2008 MF filers counted nationally only); no foreign-parent ratio;
  sole traders could be added to ONRC registrations. Not opened in a browser.
- **Roads (wave 23):** 22 of 83 sections have no opening year (229.8 km); 15 ski slopes and 11 resorts unplaced
  (needs an outside gazetteer).
- **Build/e2e (wave 22):** full desktop e2e 615 s vs the 480 s target; per-step reachability hashing of `Core/`
  (ADR-0071 option 3) if a `Core/` edit's full build is too long.
- **Wave 21:** a sourced cause for turnout above 100 %; `ro-climate-uat` 2026 when complete.
- **Prosumers:** ANRE blocks automated access (403); only if it opens its files or publishes them on data.gov.ro.
- **Relations:** evidence ladder not on 3D.
- **Vote choice and links (2026-12-21, ADR-0096, ADR-0131):** seats of Bucharest's General Council of 2024 if AEP publishes them; the 2021 illiteracy share once
  INS's table looks complete; education by municipality if INS publishes it for 2021. Not opened in a browser.
- **Efficiency (2026-12-21, contract 5, ADR-0094):** a refresh of
  the sitting legislature only (an unfinished term asks for every page again); the rail timetable in the packed shape of
  the city feeds (~155 KB gzip less); `--changed` measured against live sources (calculated so far: 55 MB on a second run).
- **Found on the way, not started:** datasets that publish the same figure twice should say "same figure as …"; a key figure's comparison counts published periods, so a missing month would shift the 12-month comparison (unemployment); Explore's swipe picker still filters by the
  dataset's levels, not the indicator's.
- **From the owner's decisions of 2026-12-17** (to build; first check none was built as an assumed choice): a `match`
  flag on Groups examples (`gmatch`); OSM sums at county/country level flagged "lower bound", "none mapped" kept out of
  ranks (O3); TEMPO county sum checks scoped to indicators every county has (wave 18); the ODbL line in Analytics
  CSVs with OSM-derived values (O4).

Next datasets ([Research 16](../Research/16-next-sources.md) is built except what its sources block; no limit on the number, owner 2026-12-26):
1. Its reserve (§2), the labour bulletin's other county tables (heating aid, benefits; open licence) and EEA's deaths linked to PM2.5 per county (the site was down).
2. From the INSPIRE geoportal ([Research 17](../Research/17-inspire-geoportal.md) §3; everything worth building is built). ANAR's newer flood zones are a second
   layer (ADR-0143). **For the owner:** what to do with IGSU's when they expire on 2027-02-24.

Other candidates (each needs its licence checked by the agent):
- **Data:** CORINE land cover shares (ADR-0069 proposed; EEA services answered 503, retry; CLMS login untried);
  business follow-ups (ANAF identification files 2018–2024, MF statements of NGOs, banks and insurers, ONRC
  authorised activities, insolvency bulletin, onrc.ro monthly statistics); Research 11's rest (ANRSC); noise contours.
- **Pipeline:** consistency checks for schools, pharmacies and hospitals (Research 11); more cited targets (Romania's 2030 commitments, if the owner wants them).
- **Site:** map questions (guided views that ask and point, never state a result); Explore's category filter in the
  link (only if the owner wants it).
- **Release (owner-led):** a host (`Documentation/Hosting.md`, `tools/host/check-host.sh`); the owner's own review
  of the Romanian before release (O1); scheduled `build --changed` and basemap refresh in the owner's CI.

## Not possible now (and why)

- Crime per UAT: no source publishes it (Research 08); county only. A Law 544/2001 request is the owner's to send.
- Webcams: no source passes ADR-0050's allow-list (Research 09); at most a link out.
- Aircraft, ANM warnings, transit GTFS-RT: need a key or a proxy (no CORS); wait for M2 (ADR-0053).
- Building age per UAT: census 2021 publishes it by county only.
- ANRE energy per UAT, ANCOM coverage, Urban Atlas: no usable file found (Research 11 §1). ANRE prosumers per county do exist (Research 16).
- Bucharest's general mayor 2024: no AEP file. Locals 2008: no reachable source (roaep.ro reCAPTCHA).
- Senators' party at election: senat.ro publishes only the party now.

## Owner decisions open (recommendation first)

| # | Decision | Options |
|---|---|---|
| Analytics | Romania's share of registered land has no value, because one commune's impossible figure is in it (ADR-0145) | Keep withheld / show with a warning |
| Analytics | Eurostat's median age of 2017 looks wrong in regions and counties | Withhold / leave the build warning |
| Analytics | "Keeps its link" in Relations: one threshold (0.10) for 42 counties and 3,181 municipalities | A threshold by the number of places / keep |
| Analytics | The Romanian of the examples and of the new notes on data (ADR-0145) | Read before a release |
| Ideas for visitors | "UAT-uri" in the rank sentence (the rest of the wave's Romanian is read) | Owner decides, before a release |
| Ideas for visitors | Budget beside similar places: 2025 only (three years are about 430 kB on a phone) | Keep / three years |
| Ideas for visitors | People bars: registered people of the nearest year | Keep / residents of the 2021 census |
| Ideas for visitors | The limit of 20 (ADR-0103) also for totals in other units (10 ha, 13 km) | Keep / people and firms only |
| Ideas for visitors | Eurostat's 2013 break in the country's population, where the figures show no step | Keep the mark / leave it out |
| Batch 3 | Air since 1998 per locality: not built. SatPM estimates (V6.GL.03 / V5.GL.07.02, CC BY 4.0), checked 2026-12-23 against our 50 PM2.5 stations of 2024: r = -0.06 / 0.28, mean error 3.1 / 3.2 µg/m³ | Decided 2026-12-23: "The air at the nearest station" instead, built and tested (ADR-0108); the 10 km limit confirmed by the owner |
| O4 | Basemap/OSM leftovers not chosen | Clip margin, stops as tiles, operator names: none for now |
| O8 | Production host | Cloudflare Workers (owner's preference 2026-12-21; prepared and checked locally, `Documentation/Hosting.md`): the first preview deploy decides / Firebase (prepared) / own server |
| Licence | NASA's licence page answers 403 to tools | The owner reads it in a browser |
| Family doctors | CNAS's list of places short of family doctors: finished, held back (ADR-0133). `robots.txt` of cnas.ro refuses AI crawlers by name; its terms ask for agreement for non-personal use | Publish / ask CNAS / leave it out |
| Mountain areas | The official order is not readable by the agent (ADR-0133); lists of land eligible for EU mountain payments exist | Owner supplies the order's file / use the EU list, named as such / leave it out |
| ADRs | 0052 (webcams), 0053 (proxy as an M2 trigger), 0069 (CORINE) still proposed | Accept when built or when M2 comes |

## Owner decisions taken (2026-12-17)

| # | Decision | Work |
|---|---|---|
| Getting there (2026-12-23) | The download limit of God's Eye with the trains on is raised for the railway tracks. Kept as built: marked doubtful train times stay in ranks; the capital's stations are those inside its boundary; replacement buses not counted; time to the capital not in Links found; city trips with over 3 hours between two stops listed and marked; the "Water and floods" set with its size shown | None |
| Relations | At most 20 links per dataset per level (built 2026-12-22, ADR-0101; the owner raised it from ~10); a `match` flag on Groups examples; the referendum-by-mayor's-party title stays as it is (`civic-ballot-refusal-2019` was removed on 2026-12-31, ADR-0144) | Flag to build |
| F3 | MF 2025: keep the strict CAEN rule (a code counts only where both readings agree); withhold local-budget totals printed smaller than their parts (reported, not published); the plain build stays offline (`--changed` finds new ONRC packages); keep the 10 short-form budget aliases | None |
| Places | Payment and budget names that cannot be placed stay unplaced (kept in totals, `geo.unmatched`) | None |
| O1 | The owner reviews the Romanian before release | Owner |
| O2 | A ratio carries only the flags its spec names (`carriedFlags`) | None |
| O3 | OSM sums at county/country level flagged "lower bound"; "none mapped" kept out of ranks | To build |
| O4 | The ODbL line goes in Analytics CSVs with OSM-derived values | To build |
| O10 | ADR-0001 trigger 3 reads "a source that cannot be reduced to aggregates at build time" | Done |
| Wave 18 | TEMPO county sum checks scoped to indicators every county has; keep the 26 m² green-space target; keep R&D 3 % on regions | Scoping to build |
| Live | USGS events from other catalogues: shown live, not stored, not filtered | None |
| DPIA | Research 13 (business registers) accepted as written | None |
| ADRs | Every built proposed ADR accepted (0046–0092, except 0052, 0053, 0069) | Done |

Decided rules the work follows are in `ai_docs/decisions/owner-rules.md`.

## Owner decisions taken (2026-12-26)

| Decision | Work |
|---|---|
| Next datasets: economy, politics, energy, then the rest; open licences first inside each group | Research 16, on the owner's go |
| Sources whose sites say "all rights reserved" may be used, terms recorded, after the open ones | None |

## Risks

| Id | Risk | Mitigation |
|---|---|---|
| R-01 | TEMPO's API is undocumented; its pivot can hang or answer empty | Shape checks, retries, raw cache, fail loudly |
| R-02 | data.gov.ro publishers change layouts | Header detection, range checks, per-dataset failure |
| R-05 | Administrative changes break series | Former ids kept (ADR-0023); geography versioning in M2 |
| R-06 | Basemap availability | Self-hosted extract, OpenFreeMap fallback, boundaries only last |
| R-07 | Artifacts outgrow the browser budget | Per-year files, place files, e2e budgets; an API at the trigger |
| R-08 | ONRC holds personal data | Aggregates and company columns only, DPIA first |
| R-11 | Aggregated sources mix licences (USGS ComCat) | Yearly overlay: only `net = us`; live: shown, not stored |
| R-14 | Spec files grow into a home-made language | Only existing builder kinds; strict loader and schema |
| R-15 | A source redirects https to http | Same-host retry over https only; otherwise fail loudly |
