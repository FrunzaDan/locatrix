# Handoff (2026-12-17)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, this file and ai_docs/status.md, then wait for what I ask. Git is mine.

## Where it stopped

- Relations wave (2026-12-17, uncommitted): research on every published value (Research 14, nine reports), the Relations
  tab, the evidence ladder, computed axes, age as a link control, census identity shares, Groups `gmatch`, 81 new
  examples; full plain build and `./build-test.sh --skip-e2e` passed; **no browser look** (first thing to do: the
  Relations tab and the 2D ladder on UATs, light/dark/phone/ro). Open owner items: roadmap row "Relations".
- Finishing waves 1–3 are committed (`e005576b`). Uncommitted: the leftovers session (2026-12-14: MDLPA unreadable
  files skipped, weighted Gaps from the file, 37 payment spellings, SITUR "-" as no value) and the leftovers wave
  (2026-12-15, agents P, V, E: packed polygons and `PointInAreaIndex`, browser look with 5 UI fixes, axe in the page,
  infant mortality lower-is-better, `StepFingerprint.DatasetPart`). Assumed choices: roadmap rows "Wave F", "Wave
  F2", "Wave F3", "Leftovers", "Leftovers 2"; state and issues in [status](status.md).
- The local data (full plain build 2026-12-15 00:20 after the leftovers wave) is newer than the pinned bundle
  `data-2026-12-11T07-09-54Z`; a new release only on the owner's word.
- Open owner items (roadmap): ADRs 0071–0089 still "proposed", a host (O8), review of Research 13 (business DPIA), and
  from F3: MF 2025 by CAEN strict rule vs reading shared codes as Rev.2; withholding local-budget totals printed below
  their parts; a plain build probing ONRC's catalogue (Core change); 10 short-form budget aliases to review; placing
  15 ski slopes and 11 resorts needs an outside gazetteer; the doubtful PNDL/PNRR payment names (roadmap, "Leftovers"
  row). The IGSU flood expiry is set aside by the owner.
- Next leftovers: a person's look in a real browser (the headless look cannot hover the 3D chart); e2e full desktop
  666 s vs 480 target; with 12+ agents on 8 GB, builds
  need `tools/agents/dotnet-queued.sh` (two slots) from the start.

## Owner rules (standing; newest decisions win)

- Git and CI are the owner's: never commit, push or add CI files unless asked. No AI attribution in commit messages.
- A wave starts only on the owner's go. Inside a started wave, owner questions are taken at the recommendation and
  marked "assumed" (O19). Waves usually skip e2e: gate with `--skip-e2e` and say no browser check was made.
- Never invented numbers; every value cited; source problems reported in the build report, never dropped.
- Take all public data (every year and column; OGL-ROU-1.0 is fine); never ask publishers; when both options are
  cheap, publish both. Blank-licence sources are used with "licence not stated" recorded (O16).
- Locatrix is free and non-commercial for now: non-commercial-only sources are allowed with their terms recorded.
  Check every new dependency's and source's licence.
- INS (TEMPO, census) is public, used unaltered, commercial use allowed: "Source: INS (www.insse.ro), TEMPO-Online".
  cdep.ro is public information, reusable with credit. An INS statistician confirmed by phone (2026-12-08) that
  Romanian public-institution data is free to use with the source given and the data unaltered (Research 06).
- People: only MPs are named (name, party, group, official link, counters). Nobody's age, birth date, address,
  photo or CV. A party name containing a person's name is shown by its abbreviation.
- Identity × justice and justice × civic are never combined (ADR-0048). Hard questions stay ask-and-point.
- Sensitive public aggregates are shown: no direction, no rank, neutral colours, no suppression of tiny counts;
  justice stages never mixed; never laid over the mayor's party; exams with < 10 candidates withheld.
- Colours say better or worse against a cited reference (red only for worse); no direction: green above, yellow
  below; grey = no data; a rule in force only later is amber, never red.
- Live data: browser-direct only, no key in the browser; the rest waits for a proxy (M2).
- Published data is a bundle outside git (ADR-0039); only `/embed/*` may be framed.
- No hard-coded country in the web app; .NET 10 only, no Python in the product.
- Many agents per wave in APFS clones ([agent-waves](agent-waves.md)): Sonnet for well-specified work, Opus for
  pipeline and cross-cutting.
- Romanian: "loc" for place, "localitate" for a town, "județ" for a county; "God's Eye" untranslated; native review
  before release (O1).

## Worth knowing

- Before merging a clone: `rsync -a --ignore-existing <clone>/data/raw/ data/raw/`. Generated files are regenerated
  after a merge, never hand-merged.
- `data/raw` holds the ANM grids (7.6 GiB), the flood and climate caches and ~10 GB of business sources; ONRC
  history reductions are cached in `_computed/ro-onrc-history-*`.
- Checking tiles independently: the `pmtiles` JS reader and `@mapbox/vector-tile` (npm); running a downloaded
  `pmtiles` binary is refused by the permission classifier.
- EU law texts: legislation.gov.uk `/eudr/<year>/<n>/annex/<roman>` (EUR-Lex answers fetchers with an empty 202).
