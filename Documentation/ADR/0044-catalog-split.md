# ADR-0044: Catalog split (a small core, texts per language, details on demand)

**Status:** Accepted (owner, 2026-12-04, "accept the ADRs as proposed"; wave 13 plan `agent-plan-2026-12-04h.md`). Amends ADR-0009 (catalog) and ADR-0029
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
