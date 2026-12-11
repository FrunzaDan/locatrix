# Handoff (2026-12-11)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, this file and ai_docs/status.md, then wait for what I ask. Git is mine.

## Where it stopped

- The analytics wave (ADRs 0086–0089) is merged but uncommitted (no e2e, not seen in a browser); its assumed
  decisions are roadmap O27; state and issues in [status](status.md).
- The local data is newer than the pinned bundle `data-2026-12-11T07-09-54Z` (7 new datasets, `clusters/`,
  `standouts/`, links and content rebuilt); a new release only on the owner's word.
- Open owner items (roadmap): ADRs 0071–0089 still "proposed", the IGSU flood package (warns from
  2026-12-26), a host (O8), review of Research 13 (business DPIA).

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
