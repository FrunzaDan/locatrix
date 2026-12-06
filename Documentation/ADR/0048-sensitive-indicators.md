# ADR-0048: Sensitive indicators, category values, parts of a whole and elected officials' record

**Status:** Proposed (2026-12-04, wave 15 (`Documentation/Roadmap/history.md`)); the rules follow the owner's decisions of
2026-12-04 (roadmap O13, O14, O12). Amends ADR-0015 (colours) and ADR-0037 (place files). Research 07 ADR 8
(`spending-politics.md` §6–7, `parliament.md`, `08-integrity-per-uat.md`).

Owner, 2026-12-04 (during wave 15): "feel free to show sensitive data (as it is public data) but no person names
and ages"; asked about the deputies, the owner kept their names. So: sensitive aggregates are shown, never hidden or
suppressed; no person is named except members of parliament in `representation`; nobody's age or birth date is
published (aggregate age bands are fine).

## Context
- Wave 15 publishes election turnout per UAT, the mayor's party per UAT, census 2021 ethnicity, mother tongue and
  religion per UAT, crime and justice counts per county, and the deputies elected per county.
- The owner decided (O13, O14): turnout, the mayor's party (party only) and census identity are shown, as full bars of
  every group, in neutral colours, with no better/worse and no ranks; integrity and crime counts are counts only, never
  names, cases or accusations, indictments and convictions never mixed, never laid over or templated with the mayor's
  party, and tiny counts are not suppressed. MPs' official records per county are public (cdep.ro, with credit); no
  personal details (birth date, addresses, CV) are published.
- Today every indicator is a number, coloured better/worse or by magnitude, ranked in place files and listed in movers
  and stand-outs. A party is not a number, and a share of Roma or of Catholics has no better side and must not be
  ranked "first".

## Decision
- **`IndicatorDefinition.Sensitivity`** (optional): `identity` (ethnicity, language, religion), `civic` (turnout,
  party), `justice` (crime, convictions, offences solved). A sensitive indicator has no `direction` (the loader refuses
  both), is coloured by magnitude in a neutral sequential ramp (never red/green), has no rank, percentile, band rank or
  "stand-out" in place files or pages, is left out of movers, KPIs and "highest" lists, and shows a fixed note per
  sensitivity ("Counts recorded by the police and courts measure their activity, not how much crime there is";
  "An indictment is not a conviction" where stages appear). Values are never suppressed.
- **Category values:** `IndicatorDefinition.Categories` (optional, `[{code, label}]`) makes an indicator
  categorical: its observations hold the integer `code`, `aggregation` is `none`, it has no derived levels, no value
  views, no correlation axis, no rank. Maps use a neutral qualitative palette assigned in the catalog's code order
  (never party brand colours); legends, tables and cards print the label. Labels are translated like other catalog
  texts; party abbreviations stay as the source writes them.
- **Parts of a whole:** `IndicatorDefinition.PartOf` (optional) names the total indicator of the same dataset. A
  dataset's parts with one total are drawn as one full bar of every part (including the source's "other" and "not
  declared"), with counts and the share of the total computed in the browser (marked as computed, ADR-0030). No part
  is singled out as "largest minority".
- **Never combined:** a `justice` indicator is never offered in a correlation, scene or template with a `civic`
  indicator, and no view lays the mayor's party over justice data. Different justice stages (recorded offences,
  people convicted, offences solved) are separate indicators, never summed or put in one bar.
- **Lower levels:** a UAT page shows a county-only indicator (justice) as "<County>'s value", labelled, never as the
  UAT's own.
- **Elected officials' record** (`representation/<CC>.json`, its own artifact): per legislature and constituency
  (mapped to a county id where one exists), each member's name, party at election and now, parliamentary group, the
  official page URL, and the official counters the chamber publishes (speeches, bills initiated, of which
  promulgated, questions, motions), with the chamber's credit. No birth date, address, photo, CV, declaration or
  sanction; no score, rank or "most active". Shown on county pages and on a UAT page as its county's.

## Consequences
- The pipeline's place-file ranks, the web app's rank, colour, movers and correlation code read one helper each
  (`utils/indicator-traits.ts`) instead of testing ids.
- Turnout and identity maps exist, but nothing on the site orders places by them.
- A party map is possible; any "money by party" view stays a question (ADR-0046) and is not built in wave 15.
- Not reviewed by a lawyer; the owner may tighten any rule.

## Implementation notes (wave 15, agents V and M; main session)
- Deputies are read from cdep.ro at one request per 2 s; its firewall's captcha page is detected and never solved (the
  step keeps the old file). Its legal notice says non-commercial; the owner's reading (roadmap O12, on legal advice) is
  public information reusable with credit, commercially too, so it is recorded as allowed with the notice quoted; every
  card names and links the Chamber.
- A registered party name that contains a person's name is shown by the party's abbreviation (2012: PP-DD).
- Wave 16 (agent D): national-minority deputies (2016–2024) as a `Minorități naționale` group with no place; the 2024
  Senate (senat.ro, party now only); the place card shows both chambers. Senate legislatures before 2024 are not read
  (they need a form post). No age or birth date is read.

## Amendment (2026-12-05, owner): the main parties' own colours
- The owner chose own colours for the five main parties on the mayor's-party map: PSD red, PNL blue, USR cyan, AUR
  yellow, UDMR green. This replaces "never party brand colours" for those five only.
- The colour travels in the catalog: `ValueCategory.Color` (optional, light theme `#rrggbb`), set by the pipeline
  (`AepMayorPartyBuilder.PartyColors`, matched on the party's normalised name), so the web app holds no party names.
  The web app pairs each with a dark-theme colour (`palette.ts` `OWN_COLOR_DARK`).
- Alliances (e.g. PSD PNL, USR-PMP), independents and other parties keep neutral slots, limited to orange, pink and
  violet (then one "other" grey) so none looks like one of the five. Labels are still printed everywhere.

## Amendment (2026-12-06, owner): identity × justice is never combined
- Census identity indicators (ethnicity, mother tongue, religion) are never paired with justice indicators (offences,
  victims, convictions), in either order, just as justice × civic never is: not in a correlation axis picker, an
  example, a scene, God's Eye's bivariate map or the build's links scan (ADR-0058). It is the classic stigmatising
  ecological correlation: a share of a group in a county against a count of police or court activity there says nothing
  about the people of that group, and reads as if it did.
- One rule in each layer: `isForbiddenPair` in `utils/indicator-traits.ts` (web) and its C# twin used by the links step.
- Identity stays pairable with everything else, with the identity note; civic × public money stays allowed.
- The same day the owner kept the "ask and point" rule for "hard questions": titles may be pointed, results come only
  from computed readings and chips, never from an authored or generated finding sentence.
