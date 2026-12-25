# Handoff

Read when: you continue the last session's work.
Last verified: 2026-12-25, 1c49b69d

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, ai_docs/workflows/handoff.md, ai_docs/workflows/status.md and Documentation/Roadmap/roadmap.md. The owner's
> answers to "Ideas for visitors" in the roadmap come first. Git is mine.

## Open

- **Romanian texts waiting for the owner (O1)**
  - Changed names: "Mai mulți deodată…", "Indicator principal", the tab "Vecini", "Profit brut", "Din același set de date".
  - Links and value details: "Pe hartă", "În God's Eye", `valueDetails.which.onMap`, `valueDetails.flag.*`, `datasets.datasetDetail.flagsIntro`,
    `items.dialog.onMap*`, `maps.countedIn.label`, `partial` of the school units, `sources.chip.all`.
  - Place page: `placeOverview.neighbours.*`, `placeOverview.glance.heading`, `placeOverview.population.*`, `placeOverview.stats.heading`,
    `placeOverview.card.how`, `placeTabs.standOut.shownOf`.
  - Elsewhere: `nav.onThisPage.*`, `analyticsTabs.questions.*`, the four names for "Compare" ([language](../web/language.md)); the texts of ADRs
    0094, 0096-0098 and 0114-0117.
- **Choices marked "assumed"** in ADRs 0109-0127 stand until the owner overturns them; those of the relations wave are in the roadmap ("Wave F",
  "Wave F2", "Wave F3", "Leftovers", "Leftovers 2").
- **Release:** the pinned bundle is in `data-bundle.json`; a new one only on the owner's word. The local data is newer: content views `count-layers`
  (ADR-0120) and `key-values` (ADR-0127), timetable with `passes`, tracks, city shapes, CESTRIN icons.
- **"EU paid" above "EU contracted":** compare with `eu_projects_contracted` / `eu_contracted_per_inhabitant` (EU and national money): paid is above it in 42
  municipalities. POR: 534 projects are paid more than contracted, 121 of them within it with the own contribution; the rest unexplained, published
  as given. POIM isn't comparable: public beneficiaries' share is their own when contracted, national when paid.
- **Known, not changed:** `turnover_total`, `net_investment_total` and `gross_investment_total` in `concepts.json` stop in 2012; four household indicators are always
  0; INS counts minibuses with the buses only from 2005 (the break is not marked).
- **Next:** the roadmap's "Efficiency" line; readers of contract 4 go after one release. Still open: a host (O8), NASA's licence page, ADRs 0052, 0053,
  0069; 15 ski slopes and 11 resorts need an outside gazetteer. The IGSU flood expiry is set aside by the owner.

## Worth knowing

- Before merging a clone: `rsync -a --ignore-existing <clone>/data/raw/ data/raw/`. Generated files are regenerated
  after a merge, never hand-merged.
- `data/raw` holds the ANM grids (7.6 GiB), the flood and climate caches and ~10 GB of business sources; ONRC
  history reductions are cached in `_computed/ro-onrc-history-*`.
- Checking tiles independently: the `pmtiles` JS reader and `@mapbox/vector-tile` (npm); running a downloaded
  `pmtiles` binary is refused by the permission classifier.
- EU law texts: legislation.gov.uk `/eudr/<year>/<n>/annex/<roman>` (EUR-Lex answers fetchers with an empty 202).
