# ADR-0048: Sensitive indicators, category values, parts of a whole and elected officials' record

**Status:** Proposed (2026-12-04, wave 15); the rules follow the owner's decisions of 2026-12-04 (roadmap O12–O14).
Amends ADR-0015 (colours) and ADR-0037 (place files). Research 07 ADR 8.

Owner, 2026-12-04: "feel free to show sensitive data (as it is public data) but no person names and ages"; MPs'
names are kept. So: sensitive aggregates are shown, never suppressed; no person is named except members of
parliament in `representation`; nobody's age or birth date is published (aggregate age bands are fine).

## Context
- Wave 15 publishes turnout and the mayor's party per UAT, census 2021 ethnicity, mother tongue and religion per UAT,
  crime and justice counts per county, and deputies per county.
- Owner (O13, O14): turnout, mayor's party (party only) and census identity are shown as full bars of every group, in
  neutral colours, with no better/worse and no ranks; integrity and crime are counts only, never names, cases or
  accusations; indictments and convictions are never mixed or laid over the mayor's party; tiny counts are not
  suppressed. MPs' official records per county are public (cdep.ro, with credit); no personal details.
- A party is not a number, and a share of a group has no better side and must not be ranked "first".

## Decision
- **`IndicatorDefinition.Sensitivity`** (optional): `identity` (ethnicity, language, religion), `civic` (turnout,
  party), `justice` (crime, convictions, offences solved). A sensitive indicator has no `direction` (the loader refuses
  both), uses a neutral sequential ramp (never red/green), has no rank, percentile, band rank or stand-out, is left out
  of movers, KPIs and "highest" lists, and shows a fixed note per sensitivity ("Counts recorded by the police and
  courts measure their activity, not how much crime there is"; "An indictment is not a conviction"). Never suppressed.
- **Category values:** `IndicatorDefinition.Categories` (`[{code, label}]`): observations hold the integer code;
  `aggregation` `none`, no derived levels, value views, correlation axis or rank. Neutral qualitative palette in code
  order; labels printed everywhere; party abbreviations as the source writes them.
- **Parts of a whole:** `IndicatorDefinition.PartOf` names the total of the same dataset. Parts are drawn as one full
  bar (including "other" and "not declared"), shares computed in the browser (marked, ADR-0030). No part is singled
  out as "largest minority".
- **Never combined:** a `justice` indicator is never offered in a correlation, scene or template with a `civic` one,
  and no view lays the mayor's party over justice data. Justice stages are separate indicators, never summed.
- **Lower levels:** a UAT page shows a county-only indicator as "<County>'s value", never as the UAT's own.
- **Elected officials' record** (`representation/<CC>.json`): per legislature and constituency (mapped to a county),
  each member's name, party at election and now, group, official page URL and the chamber's counters (speeches, bills,
  of which promulgated, questions, motions), credited. No birth date, address, photo, CV, declaration or sanction; no
  score, rank or "most active".

## Consequences
- Ranks, colours, movers and correlation read one helper (`shared/indicators/indicator-traits.ts`; C# twin in the
  pipeline) instead of testing ids. Nothing on the site orders places by turnout or identity.
- Not reviewed by a lawyer; the owner may tighten any rule.
- As built (waves 15–16): cdep.ro is read at one request per 2 s; its captcha page is detected, never solved (the old
  file is kept). Its legal notice says non-commercial; the owner's reading (O12, on legal advice) is public
  information reusable with credit, recorded with the notice quoted. A party name containing a person's name is shown
  by its abbreviation (2012: PP-DD). National-minority deputies (2016–2024) form a `Minorități naționale` group with no
  place; the 2024 Senate is read from senat.ro (party now only).

## Amendment (2026-12-05, owner): the main parties' own colours
- On the mayor's-party map PSD red, PNL blue, USR cyan, AUR yellow, UDMR green; this replaces "never party brand
  colours" for those five only. The colour travels in the catalog (`ValueCategory.Color`, set by
  `AepMayorPartyBuilder.PartyColors`); the app pairs a dark-theme colour (`palette.ts` `OWN_COLOR_DARK`) and holds no
  party names. Alliances, independents and other parties get orange, pink, violet, then grey. Labels still printed.

## Amendment (2026-12-06, owner): identity × justice is never combined; ask and point
- Census identity indicators are never paired with justice indicators, in either order, anywhere (correlation
  pickers, examples, scenes, God's Eye's bivariate map, the links scan of ADR-0058): it is the classic stigmatising
  ecological correlation. One rule per layer: `isForbiddenPair` (web) and its C# twin. Identity stays pairable with
  everything else; civic × public money stays allowed.
- "Ask and point" for hard questions: titles may be pointed; results come only from computed readings and chips,
  never from an authored or generated finding sentence.
