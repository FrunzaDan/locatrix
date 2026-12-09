# Two-source checks (ADR-0042)

## What it is

Where two published sources count the same thing (schools: ministry vs OSM; pharmacies: INS vs OSM; hospitals, beds,
family doctors, population; accommodation: INS TUR101C vs SITUR, wave 23; firms, wave 24: MF filers vs INS active enterprises with MF as A, Eurostat births vs ONRC
company registrations 2020, INS local-unit staff vs MF employees of the same CAEN sections), the build compares them per place and reports where they disagree. A finding is never a
value or a rank: it is a source problem, shown on Data operations and the dashboard.

## Key files / paths

- `Countries/<CC>/checks.json` (schema `Core/Specs/checks.schema.json`): per check `a`/`b` = dataset, indicator, optional
  `plus` (more indicators of the same dataset summed, e.g. OSM schools + kindergartens), level, period rule `latest` |
  `latest-shared`; texts in English with Romanian inline.
- `Products/Checks/ChecksLoader.cs` (strict; a bad file stops the CLI at start-up naming it; sides checked against what the
  pipeline builds), `Products/Checks/TwoSourceCheck.cs` (side sums, periods, tests, summary, Pearson r for information only).
- `Products/Checks/ChecksStep.cs`: step `checks`, after validity; a dependent of its input datasets (`--only <input>`,
  `--only checks`); fingerprint = the Checks module's code hash + geography + checks-file hash + input versions/statuses.
- `checks.json` (artifact, `Domain/Build/Checks.cs`, schema `checks.schema.json`): `findings[]` with summary (totals,
  places with both, agreeing, `pearsonR?`) and `tests[]` (`b-above-a`, `a-only`, `b-only`, every place with both
  values), credits, `texts`. Compact, ~168 KB / 28 KB gzip; rewritten only when its content changes.
- Web: dashboard tile `features/dashboard/data-checks-tile` (hidden on error or no finding; counts distinct places) and Data
  operations `features/admin/two-source-checks` (20 rows, then "Show all"; no colours or ranks);
  `shared/analytics/two-source-checks.ts` (`localiseChecks`); i18n area `checks`.

## How it works

- Tests count only places with a value on both sides; one `info` issue `two-source` per finding, and a missing input
  gives the warning `two-source.missing_input` and skips the check.
- Analytics → Correlation also has four "same thing, two sources" templates with a 45° line ([web-analytics](web-analytics.md)).

## Gotchas / conventions

- A `b-only` place is also `b-above-a`; per-test counts are on Data operations.
- Place page (wave 15): a "Two sources" section lists the place's findings (only places a test lists; agreeing places have none).
- Place page (wave 16, owner Q5 assumed): `checks.json` loads only when the `.checks-anchor` above "Two sources" comes
  within 600 px of the viewport (`features/place/when-visible.ts`; at once without IntersectionObserver). A page printed before
  scrolling there prints without the section. e2e scrolls to the anchor first.
