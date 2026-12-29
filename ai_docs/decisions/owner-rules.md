# Owner's standing rules

Read when: you add a source, name a person, colour or combine figures, plan a wave, or ask the owner something already decided.
Last verified: 2026-12-29, 20869cc8

The newest decision wins. O1-O19 are the owner's numbered decisions in `Documentation/Roadmap/roadmap.md`; reasons are in `Documentation/ADR/`.

- Git and CI are the owner's: never commit, push or add CI files unless asked. No AI attribution in commit messages.
- A wave starts only on the owner's go. Inside a started wave, owner questions are taken at the recommendation and
  marked "assumed" (O19). Waves usually skip e2e: gate with `--skip-e2e` and say no browser check was made.
- Never invented numbers; every value cited; source problems reported in the build report, never dropped.
- Take all public data (every year and column; OGL-ROU-1.0 is fine); never ask publishers; when both options are
  cheap, publish both. Blank-licence sources are used with "licence not stated" recorded (O16).
- Locatrix is free and non-commercial for now: non-commercial-only sources are allowed with their terms recorded.
  Check every new dependency's and source's licence.
- INS (TEMPO, census) is public, used unaltered, commercial use allowed: "Source: INS (www.insse.ro), TEMPO-Online".
  cdep.ro is public information, reusable with credit. Romanian public-institution data is free to use with the
  source given and the data unaltered (Research 06). That includes ANAR and ANCPI, also where their terms speak of
  "delivered materials" (owner, 2026-12-29; Research 17 §4-5). Shapes simplified for drawing: say so on the layer.
- People: only MPs (name, party, group, official link, counters) and presidential candidates (vote results only,
  ADR-0096) are named. Nobody's age, birth date, address,
  photo or CV. A party name containing a person's name is shown by its abbreviation.
- Identity × justice and justice × civic are never combined (ADR-0048). Hard questions stay ask-and-point.
- Sensitive public aggregates are shown: no rank; identity and civic no direction, violet; crime and justice red when high (ADR-0098); no suppression of tiny counts;
  justice stages never mixed; never laid over the mayor's party; exams with < 10 candidates withheld.
- Colours say better or worse against a cited reference (red only for worse); no direction: green above, yellow
  below; grey = no data; a rule in force only later is amber, never red.
- Live data: browser-direct only, no key in the browser; the rest waits for a proxy (M2).
- Published data is a bundle outside git (ADR-0039); only `/embed/*` may be framed.
- No hard-coded country in the web app; .NET 10 only, no Python in the product.
- Many agents per wave in APFS clones ([agent-waves](../workflows/multi-agent.md)): Sonnet for well-specified work, Opus for
  pipeline and cross-cutting.
- Romanian: "loc" for place, "localitate" for a town, "județ" for a county; "God's Eye" untranslated; the owner
  reviews it before release (O1).
- Decided 2026-12-17: ratios carry only the flags their spec names (O2); OSM sums above UAT are a "lower bound" (O3);
  no guessing of unplaceable names or of 2025 CAEN codes whose two readings disagree; a source value that is visibly
  the wrong column is withheld and reported, not published; plain builds stay offline; cited targets stay where
  their law or plan sets them, also shown on regions for context (26 m² green space, R&D 3 %).
