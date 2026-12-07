# ADR-0070: Additive optional members within a released contract version

**Status:** Accepted (wave 22 plan question 15, owner's go "do wave 22", 2026-12-07). Proposed in wave 21
(2026-12-07, plan question 6 assumed). Builds on ADR-0063
(contract v4) and ADR-0065 (v4 amended before release).

## Context
- Contract v4 (as amended by ADR-0065) is released: the pinned bundle `data-2026-12-07T05-09-48Z` is v4, and readers
  accept v3–v4. ADR-0065 could amend v4 only because nobody held v4 data yet; that is no longer true.
- Wave 21 adds examples to the Gaps tab. They fit the examples file (`content/<CC>.examples.<language>.json`) as one more
  list. Nothing in v4 is changed or removed.
- A version bump for each new list would make every reader accept one more version and every release re-test the window,
  for a change old readers can ignore.

## Options
1. **Additive optional members within the released version:** a new member is allowed without a `schemaVersion` bump
   when it is optional and its absence means "none".
2. Contract v5 for each addition: readers accept v3–v5; the window grows with every new list.
3. A separate file per new kind of content: more requests, and the same question for the next member.

## Decision
- Option 1, under these rules:
  - **Allowed:** a new member whose absence means "none" (an empty list, no value). Never a changed, renamed or removed
    member, never a member that changes the meaning of another one, never a new required member: those need a new
    version (ADR-0063).
  - **Writer:** the C# record carries the member as nullable or with an empty default, omitted when null
    (`JsonIgnoreCondition.WhenWritingNull`); `schemaVersion` stays as it is.
  - **Schema:** the member is optional in the generated JSON Schema (not in `required`); `npm run schema:check` keeps the
    published files valid against it.
  - **Reader:** treats a missing member as "none" and never fails on it; an old reader ignores members it does not know
    (the web app's readers do).
  - **Release:** `tools/data/pack.sh` releases carry the member with the same `schemaVersion`; the release notes name it.
- First use: `gaps`, the Gaps tab's examples, in `content/<CC>.examples.<language>.json` (record `GapsExample`).

## Consequences
- Data with the new member and data without it are both valid v4; an app built before the member shows nothing new, an
  app built after it on old data shows none.
- Every addition under this rule is listed in `ai_docs/artifact-contract.md` with the wave that added it.

## As built (wave 21 G, 2026-12-07)
- `ContentExamplesArtifact.Gaps` (`IReadOnlyList<GapsExample>?`, `WhenWritingNull`): written when the country has a
  `Countries/<CC>/Content/gaps.json` (`Products/Content/gaps.schema.json`), left out otherwise; `schemaVersion` stays 4
  and `content-examples.schema.json` lists `gaps` outside `required` (`ContentStepTests` checks both files: with the
  member, and without it as before). `GapsExample`: id, title, question, indicator, level, lookFor, optional theme
  (`CorrelationThemes`), measure (`GapsMeasures`), Lorenz period, `catchUp`, `from`, `change` (`GapsChanges`), caveats.
- The content step checks each entry like the other examples and also refuses a sensitive or categorical indicator, a
  start at the dataset's latest period and `from`/`change` without `catchUp` (`content.invalid`, entry left out).
- Reader: `gapsTemplates` reads `examples.gaps ?? []`; the Gaps tab shows no gallery without it.
- Romania: four examples (the wave 20 links). `content` step: 97 entries read and published, 0 issues;
  `RO.examples.en.json` 77,311 → 80,485 bytes (gzip 16,587 → 17,387), `.ro.json` 86,067 → 89,466 (18,813 → 19,727).
