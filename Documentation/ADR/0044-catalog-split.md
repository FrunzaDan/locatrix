# ADR-0044: Catalog split (a small core, texts per language, details on demand)

**Status:** Accepted (owner, 2026-12-04, "accept the ADRs as proposed"; wave 13 (`Documentation/Roadmap/history.md`)). Amends ADR-0009 (catalog) and ADR-0029
(catalog texts).

## Context
- `catalog.json` loads on every page, before anything else. Measured 2026-12-04: 1.8 MB as written (indented),
  1,438,160 B minified, 272,188 B gzip. Of the minified bytes: `texts` (Romanian only) 642,439; dataset
  `provenance` 294,331 (`notes` 159,681, `sourceUrls` 116,554); indicator `description` 132,418; overlays 39,961.
- An English page downloads the Romanian translations; every page downloads notes and source URLs that only the
  dataset page, About and downloads read. The catalog is the largest download on a place page (status.md).
- Wave 13+ grows it (scenes, kinds; waves 14–15 add ~50 datasets and 7 categories).

## Options
1. Minify only. Rejected alone: −20 % raw, almost nothing gzipped.
2. One full catalog per language. Rejected: data is served once for both languages (ADR-0026), and every
   language repeats the notes.
3. **Core + texts per language + details on demand.** Chosen.
4. One metadata file per dataset. Rejected for now: the dataset list and search need every title at once.

## Decision
- `catalog.json` (written compact): what lists, maps, search and the dashboard need: datasets with their indicators,
  periods, flags, licence, status and version, overlays, sources, categories, countries, scenes. Provenance keeps
  `retrievedAt`, `sourceUpdatedAt` and `geographyEdition`. `schemaVersion` becomes 2; the app refuses other versions.
- `catalog-details.json`: per dataset and overlay the members moved out of the core: provenance `notes` and
  `sourceUrls`, and any member whose only readers are the dataset page, About, the credits of downloads and the Data
  operations page (the wave 13 agent audits every reader and lists what moved and why). Loaded on first need and cached.
- `catalog-texts/<lang>.json`: the translation table (ADR-0029) for that language, split by file it translates
  (`core` and `details`: `catalog-texts/<lang>.json` and `catalog-texts/<lang>.details.json`), loaded only by that
  language's build; English loads none.
- Every file carries `generatedAt` of the build; the app refuses to mix files of different builds (it reloads once).
- Schemas for the new files in `schema/`; the .NET tests validate them; the place-file and download code read the
  details where they need notes.

## Consequences
- Target: an English first page loads ≤ 40 % of today's catalog bytes gzipped, a Romanian one ≤ 55 %; the
  performance budgets (`e2e/performance-budget.json`) are re-measured and tightened.
- Readers of the old single file (tests, tools) move to the new files in the same wave.

## Implementation (wave 13, agent A, 2026-12-04)

Files (all compact, no `\u` escapes, every one with the build's `generatedAt` and `schemaVersion` 2; schemas in
`schema/catalog.schema.json`, `catalog-details.schema.json`, `catalog-texts.schema.json`):
- `catalog.json`: the core (`PublishedCatalog`; `Provenance` = `retrievedAt`, `sourceUpdatedAt`, `geographyEdition`).
- `catalog-details.json`: `CatalogDetails` = `{schemaVersion, generatedAt, datasets[], overlays[]}`, each entry
  `{id, sourceUrls, notes}`, one per catalog entry in catalog order.
- `catalog-texts/<lang>.json` (part `core`) and `catalog-texts/<lang>.details.json` (part `details`): `CatalogTexts` =
  `{schemaVersion, generatedAt, language, part, texts}`. A text used by both files is in the core part only; the app
  translates the details with both parts.

Pipeline: in memory the catalog stays one record (`PublishedCatalog.Texts` and `Provenance.SourceUrls`/`Notes` are
`[JsonIgnore]` members); `Publishing/CatalogFiles` splits it (`Serialize`: texts, details, then the core last) and reads
it back (`Read`, used by `ArtifactPublisher.ReadPreviousCatalog`, `PublishCatalog` and the tests' `RepoPaths.Catalog`),
the single file of schema version 1 too (first build after the split). `PublishCatalog` keeps every file's bytes when
all equal the ones on disk apart from `generatedAt`; otherwise it writes all with the new time and deletes a texts file
of a language the catalog no longer has. `CatalogLocaliser` gives `CoreTexts`, `DetailTexts` and `Split`.

Web: `StaticDataSource.catalog()` loads the core and, off English, `catalog-texts/<lang>.json` (a 404 shows English);
`catalogDetails()` (new on `LocatrixDataSource`; `FakeDataSource` from `testDetails()`) loads the details and the
details texts once, on first need. A file whose `generatedAt` differs from the core's is read again once past the
cache (`?reload=`), then refused ("the published data changed while the page was open"). `CatalogStore`:
`loadDetails()`, `detailsResource`, `datasetDetails(id)`, `overlayDetails(id)`.

What moved, after auditing every reader (web and .NET):
| Member | Readers | Decision |
|---|---|---|
| dataset/overlay `provenance.notes` | dataset page, About (privacy notes, `utils/methodology.ts`), God's Eye overlay card, `CatalogLocaliser` | moved to details; the card gets them as an input from God's Eye, which loads the details when a feature is selected |
| dataset/overlay `provenance.sourceUrls` | dataset page; `RatioDatasetBuilder` (in memory) | moved to details |
| `texts` | `localiseCatalog` | moved to `catalog-texts/` |
| indicator `description` | Explore (indicator panel), dataset page | kept: Explore shows it on every load |
| `formula`, dataset `description`, `updateFrequency`, `entityCount`, `sourceUpdatedAt`, `geographyEdition` | Explore, place page, dashboard, About, downloads, dataset list; `updateFrequency` and `entityCount` only the dataset page | kept: small (3.6 KB and 0.5 KB raw) or read outside the details pages |
| download credits, Data operations | read no moved member | unchanged |

Measured 2026-12-04 (agent A's clone, after `build --only ro-tourism-intensity`; gzip with node zlib as
`e2e/performance.spec.ts` computes it; "before" is the indented single file, 1,813,665 B / 270,699 B gzip):
| File | Raw | Gzip |
|---|---|---|
| `catalog.json` | 499,724 | 62,609 |
| `catalog-details.json` | 304,398 | 47,455 |
| `catalog-texts/ro.json` | 463,123 | 84,041 |
| `catalog-texts/ro.details.json` | 201,381 | 55,427 |

Catalog bytes per page (`catalogRaw`/`catalogGzip` in the performance budget, new): every English page except the
dataset page and About loads 62,609 B gzip, **23 %** of the 272,188 B target base (target ≤ 40 %); the English dataset
page and About 110,064 (40 %; they read the details). Romanian dashboard 146,650 B gzip, **53.9 %** (target ≤ 55 %);
Romanian dataset page 249,532 (92 %). The split files hold the same content as the old file (compared entry by entry:
no difference apart from `generatedAt` and `schemaVersion`).

Risk: the Romanian margin is about 3 KB gzip; waves 14–15 add datasets whose texts are core texts. The next step,
if needed, is moving indicator `description` (19 KB gzip in the core, its translations about as much) into the
details, which needs Explore to read it from there.

## Amendment (2026-12-04, after wave 13; owner: "go with your recommendations"): indicator descriptions move to the details

After the merge of wave 13 the Romanian dashboard loads 154,326 B gzip of catalog (core 65,304 + `ro.json` 89,022):
56.7 % of the base, over the 55 % target, because the new datasets, kinds and scenes added core texts. Decision:
each indicator's `description` (and its translations) moves from the core to `catalog-details.json` (per dataset,
`indicators: [{id, description}]`) and `<lang>.details.json`. Explore, God's Eye and the place page, which show a
description, load the details when a description is shown (not before first paint); the dataset page and About
already load them. Target unchanged (≤ 55 %), re-measured in wave 14 (agent Z). `formula`, names and units stay in
the core.

Implementation (wave 14, agent Z; measured by the main session after the wave 14 merge and a full rebuild):
`IndicatorDefinition.Description` is `[JsonIgnore]` in the core; `CatalogEntryDetails.indicators` holds
`[{id, description}]` per dataset; `schemaVersion` 3 (`CatalogFiles.Read` still takes descriptions from a v1 or v2
core); `CatalogLocaliser.DetailTexts` covers the descriptions. Web: `lx-indicator-description` loads the details after
its first render ("Loading the description…" or an error line). After wave 14 (155 datasets, 1,105 indicators): core
52,939 B gzip, `ro.json` 55,906, so the Romanian dashboard loads 108,845 B (40.0 % of the old catalog) and English
pages 19.4 %. Explore and the dataset page load the details too (details 94,543 + `ro.details.json` 124,011): a
separate descriptions file per language is the next step if that weighs (owner).

## Amendment (2026-12-04, wave 15 (`Documentation/Roadmap/history.md`); owner: "ok. proceed" after the recommendation): descriptions per language

Explore shows one indicator's description but loads the whole details file for it: +58 KB gzip in English and
+184 KB in Romanian (wave 14 measurement). Decision: the indicator descriptions are also written to
`catalog-descriptions.json` (`{datasetId: {indicatorId: description}}`) and `catalog-texts/<lang>.descriptions.json`
(only the descriptions that differ from the English); `lx-indicator-description` reads those, and only the dataset
page and About read `catalog-details.json`. The details file keeps the descriptions too (one source of truth for
downloads and older readers). Target: Explore's catalog bytes back within 10 % of the dashboard's in both languages;
re-measured by agent O with `UPDATE_BUDGET=1`.

Changed when built (see "Implementation" below): one file per dataset (`catalog-descriptions/<id>.json` and
`<id>.<lang>.json`) instead of one file per language. One file of every English description is 28,882 B gzip on its
own (Explore +54 % over the dashboard); per dataset Explore fetches about 434 B and lands at +0.9 %. Owner to confirm
(recommendation: keep per dataset).


Implementation (wave 15, agent O, 2026-12-04): **one file per dataset**, not one per language. Measured first: all
1,105 descriptions as one `{datasetId: {indicatorId: description}}` file are 178,099 B raw / 28,882 B gzip, and the
Romanian differing translations 187,385 / 31,216 (keyed by id; 264,471 / 45,293 keyed by English text). Explore would
then load the dashboard's catalog + 29 KB in English (+54 %) and + 60 KB in Romanian (+55 %): the 10 % target cannot be
met with one file per language. Split by dataset, Explore loads the few hundred bytes of the one dataset it shows.
- Files: `catalog-descriptions/<dataset id>.json` (every description of the dataset in English, `language: null`) and
  `catalog-descriptions/<dataset id>.<language>.json` (only the translations that differ; written for every dataset of
  every language, empty `descriptions` when none differ, so the app never meets a 404 there). Record
  `CatalogDescriptions {schemaVersion, generatedAt, datasetId, language, descriptions}` (indicator id → text, sorted by
  id), schema `schema/catalog-descriptions.schema.json`. Written by `CatalogFiles.Serialize` after the texts and before
  the details and the core, same `generatedAt`; `PublishCatalog` counts and deletes stale files of the folder like the
  texts (a dataset gone takes its files with it). `CatalogFiles.Read` does not read them: the details keep the
  descriptions and `<lang>.details.json` their translations (one source of truth).
- Web: `LocatrixDataSource.descriptions(datasetId)` (static: the English file and, off English, the language's file
  over it, a 404 shows English; another build's file read again once with `?reload=`, then refused; cached per
  dataset). `CatalogStore.loadDescriptions(id)`, `descriptionsState(id)`, `detailsRequested`; `indicatorDescription`
  reads the details when loaded, else the dataset's descriptions. `lx-indicator-description` asks for its dataset's file
  after its first render unless the page asked for the details (dataset page, About: they read the details as before).
  Only the dataset page, About and God's Eye's feature card (overlay notes) load `catalog-details.json`.
- Measured (`UPDATE_BUDGET=1 npm run e2e -- e2e/performance.spec.ts`, catalog gzip as the spec computes it): 155
  English files 196,774 B raw / 67,238 gzip in all (434 B gzip on average, largest 1,786), Romanian files 214,152 /
  73,081. English Explore 148,289 → **53,734** (dashboard 53,270: +0.9 %); Romanian Explore (new case `explore-ro`)
  328,567 (computed from the files before: core + `ro.json` + details + `ro.details.json`) → **110,271** (Romanian
  dashboard 109,319: +0.9 %). Dataset page and About unchanged (148,289 English, 328,566 Romanian dataset page).
