# Agent plan, 2026-12-11 (records behind counts: "which ones?")

Owner request 2026-12-11: click a count such as "3 museums" to see which ones, with their source; the same for other
such counts. Protocol: `ai_docs/agent-waves.md`. ADR-0083, note `ai_docs/items.md`. Status: **merged 2026-12-11**, all six
agents, no conflicts (owner chose a wave of parallel agents).

## Owner answers (2026-12-11, not assumed)

1. Run mode: **a wave of parallel agents**; phase 0 by the main session.
2. Where: **everywhere counts show**: place page sections, Compare page, Explore's place panel, God's Eye dossier,
   through one shared button and dialog loaded on click.
3. Names: **legal entities only**. No beneficiary's or owner's name, no name that is a person's (sole trader PFA/II,
   a practice named after its doctor): such records show type and address.
4. Events: **earthquakes yes** (date, magnitude, depth), **fires no** (count only).

## Phase 0 (main session, done)

- Records, checks and file: `Locatrix.Domain/Items/ItemModels.cs`, `DatasetBuildOutput.Items`,
  `Core/Publishing/ItemsWriter.cs`, version hash, kept check, `DatasetInfo.Items`, `schema/items.schema.json`,
  issue codes `items.mismatch` / `items.published`.
- Reference builder: `InpMuseumsBuilder` (1,100 museums in 592 places; Cisnădie 3, Rășinari 2, Sadu 1).
- Web: `DataSource.items`, `shared/items/*` (`lx-items-button`, `ItemsDialogComponent`, selection, field labels),
  translation area `items`; used on the Compare page.
- Gate before the wave: .NET build clean, ItemsWriter/museums/schema tests 40/40, web specs 27/27, i18n 2703/2703,
  eslint, Prettier and dotnet format clean.

## Agents (briefs in the session scratchpad `briefs-items/`; e2e skipped this wave)

| Agent | Model | Work | Owns |
|---|---|---|---|
| A | Opus | Records for the spec kinds: `osm-count` (schools, kindergartens, hospitals, pharmacies, fuel and charging), `point-count` (Wikidata monuments, earthquakes; fires opt out), `gtfs-static` (stops) | `Sources/Osm/*`, `Products/PointCounts/*`, `Sources/Gtfs/*` and their tests |
| B | Sonnet | INP places of worship and RAN archaeological sites per UAT | `Countries/RO/Sources/Inp/*` except `InpMuseumsBuilder.cs`, their tests |
| C | Opus | MDLPA allocations (PNDL, Anghel Saligny), PNRR chargers, MIPE EU projects (beneficiaries never named) | `Countries/RO/Sources/Mdlpa/*`, `Countries/RO/Sources/Mipe/*`, their tests |
| D | Sonnet | SITUR: travel agencies, resorts, ski slopes, delisted, accommodation (spaces weighted) | `Countries/RO/Sources/Situr/*`, its tests |
| E | Sonnet | Infofer: rail stations per UAT (train calls weighted when itemised) | `Countries/RO/Sources/Infofer/RailPerUatBuilder.cs`, `RailStations.cs`, their tests |
| F | Opus | Web: the button on place page rows, Explore's place panel, God's Eye dossier; dialog title for nameless records | `features/place/place-dataset.*`, `place-row-view.ts`, `features/explore/entity-panel/*`, `features/gods-eye/dossier/*`, `shared/items/*` |

Shared files only the main session edits: `Locatrix.Domain/Items/ItemModels.cs` (a missing field id goes under
"Outside my files"), `ItemsWriter.cs`, `src/locale/items.ro.xlf` (F may add units), the generated schema and types.

Merge order: A–E (data, any order), then F. Then the main session rebuilds the touched datasets with
`build --only`, regenerates schema and types, and runs `./build-test.sh --skip-e2e` (no browser check this wave).

## Outcome (2026-12-11)

- 20 datasets publish `items.json`: 209,184 records, 43.6 MB in all (largest: SITUR accommodation 13.5 MB, RAN
  7.0 MB, PNDL 5.4 MB), each loaded only when a "which ones" button is clicked. Build report: 20 `items.published`,
  0 `items.mismatch`.
- Main session after merge: `ItemsWriter` level check per indicator (C's finding); Romanian for the new notes
  (museums, worship, RAN, rail).
- Left without records, by design: fire detections; transit routes and departures; clinics, doctors, supermarkets;
  MDLPA county-council indicators; MIPE funds and payments; SITUR spaces, types and classifications.
- Open for the owner: SITUR addresses of person-run units (shown, by the 2026-12-11 answer); hospital name filter
  is cautious (a few institution names dropped); monuments have no LMI code field (`ItemFields.Code` suggested).
