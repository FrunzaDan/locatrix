# Agent plan, 2026-12-11b (every value opens its details; counts say which ones)

Owner 2026-12-11, after the items wave (`agent-plan-2026-12-11.md`): "i expect for every such case to have a direct
link/list/more info regarding the units"; "whenever you have a value, also have a link with some details about that
value, and further, the sources". ADR-0084. Status: **merged 2026-12-11**, all six
agents, no conflicts.

## Owner answers (2026-12-11, not assumed)

1. Totals-only sources (INS, Eurostat): **the related register's list + a link to the source table**, labelled as the
   other source's, both counts shown; where no register exists, the explanation and the table link.
2. **Lists for every count that has a register** (SITUR types, food, information centres; school network; CNAS;
   ANMCS/MS hospitals; OSM clinics, doctors, supermarkets; county-council objectives; POIM). ONRC firms: totals only.
3. **A wave of parallel agents**; e2e skipped (no browser check).

## Phase 0 (main session, done)

`IndicatorDefinition.Table` (`SourceTable`), `.Listing` (`IndicatorListing`, `RelatedItems`), `RelatedItemsCheck` in
the catalog step (`items.related-missing`), tests 3/3, schema and TS regenerated, hand TS updated.

## Agents (briefs in the session scratchpad `briefs-details/`)

| Agent | Model | Work | Owns |
|---|---|---|---|
| G | Opus | `table` for TEMPO/Eurostat indicators; spec `listing`; listings and related links for INS, Eurostat, ONRC counts | `Core/Specs/*` (shared shapes, loader, checker, schema), TEMPO and Eurostat kinds, their spec files, `Onrc/*` |
| S | Sonnet | SITUR: every type/class, food service, information centres | `Countries/RO/Sources/Situr/*` |
| H | Opus | School network, CNAS providers, ANMCS and MS hospitals | `Edu/*`, `Cnas/*`, `Anmcs/*`, `Ms/*` |
| O | Sonnet | OSM clinics, doctors, supermarkets | their spec files, `Sources/Osm/OsmCountItems.cs` |
| M | Sonnet | County-council objectives, POIM county projects | `Mdlpa/*`, `Mipe/*` |
| V | Opus | Value details dialog beside every value (value, meaning, which ones, sources) | `shared/value-details/*`, `shared/items/*`, value displays, area `valueDetails` |

Merge order: G first (spec shapes), then S, H, O, M, then V. Then rebuild all touched datasets, `./build-test.sh
--skip-e2e`.

## Outcome (2026-12-11)

- Gate: `./build-test.sh --skip-e2e` passed (.NET 2412, web 2310, i18n 2741/2741); no browser check.
- 27 datasets list 463,436 records; records split per indicator and county (main session, after S's 38.8 MB file):
  3,059 files, largest 1.64 MB. 844 `table` links; 189 `listing`, 12 related links, all holding.
- Main session after merge: split files (`ItemsWriter`, `DataSource.items`, `itemParts`); "totals only" wording that
  also fits ONRC (Locatrix's choice); Romanian for the new SITUR notes.
- Owner 2026-12-11: unused `items-button` / `ItemsDialogComponent` deleted (list tests moved to
  `items-list.component.spec.ts`, 8 stale i18n units removed).
- Open for the owner: CNAS: 13,096 records from 2024 lists with no type and no name; clinic names use the lighter person rule;
  MS bed lists cover only 2 of 8 years (none published); INT101Y entrepreneurs marked as counts.
