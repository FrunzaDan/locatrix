# Agent plan for the session of 2026-12-03 (wave 6: Romanian localisation of the whole app)

Started 2026-12-03 on the owner's request ("write the plan and start wave A"). Continues
[agent-plan-2026-12-03c.md](agent-plan-2026-12-03c.md): T built the localisation foundation (ADR-0026, `/en/` +
`/ro/`, `core` area translated); this wave marks and translates everything else and puts the catalog texts in
Romanian. Same isolation as before: one APFS clone per agent in the session scratchpad, a read-only base clone taken
at the same moment, three-way merge by the main session, which also regenerates data and runs `./build-test.sh`.

## Wave A: localisation (six agents at once)

| Agent | Task | Owns (writes) | Translation file |
|---|---|---|---|
| **X**, catalog texts | Catalog texts in Romanian from the pipeline: dataset/indicator names, descriptions, units, flag labels, value-band and category labels, source notes, overlay titles and properties, level names. Romanian from the source where it publishes it (TEMPO, data.gov.ro, ANCPI), otherwise a translation kept in pipeline configuration and marked as ours. Also status task 4: a name and a plural per level (Romanian one/few/other forms) and the headline datasets published in the catalog, so `APP_CONFIG.countryContent` can shrink. UI: the data layer hands the app a catalog already in the build's language, so no component changes | `Locatrix.Domain/Catalog`, `Publishing/`, dataset/overlay builders' text and configuration, their tests, `interfaces/catalog.ts`, `services/static-data-source.service.ts`, `services/catalog-store.service.ts`, a new `utils/catalog-text.ts`, `testing/fake-data-source.ts` (catalog fields only), ADR (next number) | none (pipeline configuration) |
| **GE**, God's Eye | Mark and translate `components/gods-eye` | that folder | `godsEye.ro.xlf` (new) |
| **U**, maps | Mark and translate `choropleth-map`, `map-legend`, `bivariate-legend`, `feature-table`, `overlay-feature-card`; utils `bivariate`, `map-places`, `overlay-format`, `map-keys`, `coverage-gaps` | those folders and files | `maps.ro.xlf` |
| **V**, places | Mark and translate `explore`, `geo-value-table`, `place-dossier`, `entity-panel`, `dashboard`, `kpi-card`, `bar-list`, `indicator-select`, `charts` (not the 4 `data.scatter3d` units, already in `data`); utils `trend-chart`, `value-bands`, `insights`, `place-profile`, `indicator-groups`; the texts of `environments/country-content.ts` | those folders and files | `places.ro.xlf` |
| **W1**, datasets | Mark and translate `dataset-detail`, `dataset-list`, `admin`, `source-attribution`, `data-disclaimer`, `status-tag`, `value-flag`, `view-state`, `link-notice`, `icon`, `copy-link`, `new-tab-link`; utils `export`, `attribution`, `dataset-outline` | those folders and files | `datasets.ro.xlf` (new) |
| **W2**, analysis | Mark and translate `analytics`, `compare-panel`, the rest of `correlation-panel` (40 marks and 134 units already there); utils `analytics-url-state`, `correlation-reading`; check `environments/correlation-templates.ts` | those folders and files | `data.ro.xlf` |

Size, template + code lines: GE ≈ 2,800; U ≈ 2,550; V ≈ 3,900; W1 ≈ 2,600; W2 ≈ 2,600 (part done); X is .NET work
plus a full data rebuild.

Rules for every agent: conventions in `ai_docs/i18n.md` (ids `<area>.<component or util>.<key>`, formal Romanian,
ș/ț with a comma below, Romanian plurals one/few/other, numbers only through `utils/format.ts`); edit only the files
you own and your own translation file; translate catalog texts nowhere in the app (X does that); no git, no e2e, no
`run.sh`; leave `status.md`, `handoff.md`, `index.md` and the roadmap to the main session. Each agent checks
`npm run i18n:missing` for its folders (zero missing, none misplaced), `npm test`, lint and format, and reports what
it could not translate or wants the owner to decide.

Main session before cloning: `godsEye` and `datasets` area files added to `angular.json`, `./build-test.sh` green.
After: merge, rebuild the data from X's pipeline, `i18nMissingTranslation` → `error`, `i18n:missing --strict`, full
`./build-test.sh` (e2e on an idle machine), `ai_docs/i18n.md` and `status.md` updated.

## Wave B: after A is merged (three agents, separate files)

- **K2**: Explore's period and selected place in its URL; ADR-0024 amendment for the "Map keys" help and `?`.
- **Q2**: credits inside the published overlay and observation files (after X, both write `Publishing/`).
- **C**: correlation next steps: log axes, lag control (r per k years), % change between two periods computed in the
  browser and marked as computed (ADR first), bubble size by population.

Then pipeline ratios with their examples and new-source research (status.md task 6). Owner decision, no agent:
whether a ratio inherits a flagged input's flag.

## Progress

- 2026-12-03: plan written; area files `godsEye.ro.xlf` and `datasets.ro.xlf` added; `./build-test.sh` started on
  the working tree (includes the uncommitted correlation work, ADR-0028).
- `./build-test.sh` green before cloning: .NET 470, web 349, e2e 74 passed + 1 skipped. Clones `base`, `X`, `GE`,
  `U`, `V`, `W1`, `W2` taken at the same moment (session scratchpad `waveA/`); the six agents started.
- U merged (14 files, no conflicts): 70 `maps.*` units; agent's checks green (web 349, lint, format, en+ro build).
  Changes beyond marking: MapLibre control tooltips translated through its `locale` option; bivariate legend count
  now an ICU plural formatted by `formatNumber` ("3,181"); one-word third labels (no first-word split); feature-table
  texts built in code; coverage-gap "or" joined by a marked message; a `prettier-ignore` before one plural paragraph.
  Open: Romanian "de" for 20+ in "{shown} din {all} {noun}" (same as T's paginator; needs a message per plural form,
  owner decision); "place" = "localitate" even for counties (native speaker); `formatOverlayDate` uses
  `toLocaleDateString(formatLocale())`, not `utils/format.ts`. Text owned by others: God's Eye `entityLabel`
  'points'/'areas' and its 'No data' tooltip (GE); Explore table captions built with ' in ' (V).
- GE merged (3 files, no conflicts): 90 `godsEye.*` units; agent's checks green (web 349, lint, format, en+ro
  build). Template-built strings moved to component helpers; plurals by `pluralCategory`; `quoted` localised („…”);
  the period link notice is two whole messages. Asked V to translate "Map colour" as „Culoarea pe hartă” (quoted by
  GE's bivariate hint) and to make the dossier's "{title} could not be loaded." read with a plural subject. Main
  session: `lowerFirst` keeps a leading acronym ("UAT" no longer becomes "uAT"), spec added. Open: opacity link
  notice numbers in machine format (they describe the link syntax); terms for the native speaker in GE's report
  (Straturi suprapuse, Hartă de bază, dale de hartă, generare for "build", Valorile mai rele…).
- W1 merged (15 files, no conflicts): 131 `datasets.*` units; agent's checks green (web 349, lint, format, en+ro
  build). Count+noun messages are plurals with "de" for 20+ (ICU in templates, `pluralCategory` in code, new
  `rowCount()` in `export.ts`); template ternaries became `@if` blocks; concatenated aria-labels became `$localize`
  methods; counts and durations through `formatNumber`; an unknown severity no longer gets an English "s". Native
  speaker: "Stale" = "Neactualizat" (or "Învechit"), "Last build" = "Ultima rulare", "Publisher" = "Publicat de",
  "credits" = "mențiunile despre surse". (The main session's notes for V had first gone to W1 by mistake; resent.)
- W2 merged (8 files, no conflicts): 74 new `data.*` units, 26 existing corrected (ids kept): sentences no longer
  depend on an indicator name's gender; "R² pe baza lui X"; "Linia întreruptă". Counts through `formatNumber`;
  "1 place is left out" (was "1 places are"). Agent's checks green (web 349, lint, format, en+ro build).
  Open, owner: one Romanian word for "places" across areas — today U "localitate" (11), GE "locuri" (7), W2
  "unități teritoriale" (29; "localități" kept where the text is about municipalities).
- V merged (16 files, no conflicts): 134 `places.*` units; agent's checks green (web 349, lint, format, en+ro
  build). Explore captions one message each (`drillLabel()`); "Map colour" = „Culoarea pe hartă” (matches GE);
  dossier load error impersonal; count+noun via `pluralCategory` ("42 de județe"); "1 dataset" (was "1 datasets");
  `country-content.ts` texts marked. Open: a count of 1 reads "1 județe" (only a plural noun is passed; fix once X
  publishes singular + plural per level); dashboard compares `unit` text ('EUR per inhabitant'), sent to X; whether
  `country-content.ts` keeps level plurals once X publishes them (owner). V uses "loc"/"unitate" variously too.
- Real tree with U, GE, W1, W2, V merged: format and lint clean, web 350 (349 + the `lowerFirst` spec),
  `i18n:missing`: ro 705 of 705 messages translated, none stale or misplaced. X still running.
- Owner (2026-12-03): "place" = "loc"/"locuri" (or "locație"); "localitate" only for a town or city; "județ" for a
  county. Main session aligned 54 units (43 `data`, 11 `maps`: "unități teritoriale" and generic "localitate" →
  "loc"); texts about municipalities (correlation examples) keep "localități"; rule in `ai_docs/i18n.md`; sent to X.
  "de" after 20+: left as it is for now (owner may come back to it). Still 705 of 705.
- Owner (2026-12-03): `country-content.ts` keeps its level plurals for now, even once the catalog publishes them.
- X merged (31 files, no conflicts; `CatalogModels.cs`, `ArtifactPublisher.cs`, `interfaces/catalog.ts`, `i18n.md`
  three-way merged with another session's rating-colour work, `OverlayHue`). ADR-0029: `catalog.texts`
  `{lang: {English: translation}}` (English is key and fallback, schemaVersion stays 1), `categories`, level `plural`
  and `counts` per language and plural category, `country.featured` (KPIs, rankings; checked, `catalog.featured_missing`).
  Pipeline step `catalog-texts` on every build; translations in `BusinessLogic/Localisation/ro/*.json` (origin
  locatrix or source); 1,394 of 1,394 texts (9 in the source's own Romanian); `text.untranslated` per missing text and
  `CatalogLocaliserTests` fail on one. Levels ro: Țară/Țări, Județ/Județe, Localitate (UAT)/Localități. Agent: .NET
  497, web 360, lint, format, en+ro build green. Pending, main session: data rebuild (`build --only` one id) and full
  `./build-test.sh` once the other session (locatrix-f2) is idle; dashboard wiring to `catalog.dashboard()` and the
  'EUR per inhabitant' comparison (`/^EUR\b/`); category names via `catalog.categoryName()` in dataset-list,
  dataset-detail and Explore — those files are being edited by locatrix-f2.
- Main session, after locatrix-f2 finished: dashboard reads `catalog.dashboard()` (catalog's headline indicators,
  config as fallback); KPI unit `/^EUR\b/` → "EUR" (the Romanian unit reads „EUR pe locuitor”); category names from
  `catalog.categoryName()` in dataset-list, dataset-detail (eyebrow) and the Explore picker. Specs: the dashboard's
  coverage tile found as the last tile; `ProvincesAndParishes` publishes no `featured` (another deployment → config).
  Web 366. Data rebuilt (`build --only ro-registered-unemployment`): `catalog-texts` published, "ro: 1394 of 1394
  distinct texts translated (1385 by Locatrix, 9 in the source's own words)"; 11 categories, 3 KPIs, 4 rankings;
  protected areas keep `hue: green`. `i18nMissingTranslation` → `error`; `build-test.sh` step 4 runs
  `npm run i18n:missing -- --strict`. Full `./build-test.sh` started.
- Full `./build-test.sh` after wave A: green. .NET 497, web 366, `i18n:missing --strict`: ro 713 of 713 (the other
  session's new texts included), e2e 74 passed + 1 skipped. Wave A done; status.md and handoff.md updated.
