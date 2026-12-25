# Conventions

Read when: you change any code, data or text here.
Last verified: 2026-12-25, 1c49b69d

- Two names: visitors see **Clar** (`appName`, `PublishedCredits.AppName`, every text in `src/locale`, specs and
  `Core/Localisation`); code, folders, namespaces, the repo, storage keys (`locatrix.*`) and User-Agents stay Locatrix.
- No fake analytics: every figure traces to a catalog source and is shown with its attribution. Verify a source's
  capabilities and cite URLs in `Documentation/Research`. Fail loudly: problems go to `IssueLog` → build report →
  Data operations; a failed dataset stays stale.
- More of a bad thing is never green (ADR-0097): deaths, divorces, losses, unemployment, crime (ADR-0098) get
  `lower-is-better`, totals too.
- Indicator traits (ADR-0048) only through `shared/indicators/indicator-traits.ts` (`isRanked`, `traitNotes`,
  `isForbiddenPair`: justice × civic and justice × identity), never by testing ids.
- People: only MPs and presidential candidates (ADR-0096) are named; nobody's age or birth date anywhere.
- No hard-coded country in the app (`APP_CONFIG`, the catalog); country logic lives in `Countries/<CC>/`
  (`ICountryPack`, ADR-0032). Population/area denominators come from the catalog's `concept` (ADR-0057).
- Numbers in the pipeline: parse only with `Text/Numbers.TryParseFinite` (enforced by `NumberParsingTests`).
- Licences: runtime UI deps MIT, Apache-2.0 or BSD (`npm view <pkg> license`); data sources need a licence, a
  commercial-use status and an attribution string.
- C#: nullable, warnings as errors, `latest-recommended` analyzers, records, central package versions. TS: strict, no
  `any`, pure functions in `shared/` or the page folder.
- Romanian catalog texts: one English text has one translation; two `Localisation/ro/*.json` files with the same key
  fail loading; at a merge keep one copy.
- Tests: parsers and analytics get unit tests from real sample data; UI specs use `FakeDataSource`.
- UI specs run isolated (`angular.json` → test `isolate: true`): jsdom 31.1+ takes its frame timer from the global
  `setTimeout`, so a spec that fakes it while a frame is due stops frames in its window for good; shared, that hung
  whichever spec ran next in the worker. Within one file, put timers back before a test that needs a frame.
- The owner handles git and CI: don't commit unless asked.
