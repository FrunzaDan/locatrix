# ADR-0048: Sensitive indicators, category values, parts of a whole and elected officials' record

**Status:** Accepted (owner, 2026-12-17); proposed (2026-12-04); the rules follow the owner's decisions (roadmap O12–O14). Amends ADR-0015 (colours)
and ADR-0037 (place files). Amended by ADR-0096: presidential candidates are named in the vote datasets. Amended by ADR-0098: `justice` indicators have a direction and are coloured better or worse.

## Decision
- **Owner rule:** sensitive aggregates are shown, never suppressed; no person is named except members of parliament
  in `representation` and presidential candidates in `ro-vote-presidential` (ADR-0096); nobody's age or birth date is published (aggregate age bands are fine).
- **`IndicatorDefinition.Sensitivity`** (optional): `identity` (ethnicity, language, religion), `civic` (turnout,
  party), `justice` (crime, convictions, offences solved). A sensitive indicator has no `direction` (the loader refuses
  both), uses a neutral sequential ramp (never red/green), has no rank, percentile, band rank or stand-out, is left out
  of movers, KPIs and "highest" lists, and shows a fixed note per sensitivity ("Counts recorded by the police and
  courts measure their activity, not how much crime there is"; "An indictment is not a conviction"). Integrity and
  crime are counts only, never names, cases or accusations.
- **One helper:** ranks, colours, movers and correlation read `shared/indicators/indicator-traits.ts` (C# twin in the
  pipeline), never by testing ids. Nothing on the site orders places by turnout or identity.
- **Category values:** `IndicatorDefinition.Categories` (`[{code, label}]`): observations hold the integer code;
  `aggregation` `none`, no derived levels, value views, correlation axis or rank. Neutral qualitative palette in code
  order; labels printed everywhere; party abbreviations as the source writes them. Exception, the mayor's-party map:
  PSD red, PNL blue, USR cyan, AUR yellow, UDMR green (`ValueCategory.Color` in the catalog, set by
  `AepMayorPartyBuilder.PartyColors`; dark pair `palette.ts` `OWN_COLOR_DARK`; the app holds no party names);
  alliances, independents and other parties get orange, pink, violet, then grey.
- **Parts of a whole:** `IndicatorDefinition.PartOf` names the total of the same dataset. Parts are drawn as one full
  bar (including "other" and "not declared"), shares computed in the browser (marked, ADR-0030). No part is singled
  out as "largest minority".
- **Never combined:** `justice` × `civic` and `justice` × `identity` are never paired, in either order, anywhere
  (correlation pickers, examples, scenes, templates, God's Eye's bivariate map, the links scan of ADR-0058).
  One rule per layer: `isForbiddenPair` (web) and its C# twin. No view lays the mayor's party over justice data.
  Justice stages are separate indicators, never summed. Identity stays pairable with everything else; civic × public
  money stays allowed.
- **Ask and point:** titles may be pointed; results come only from computed readings and chips, never from an
  authored or generated finding sentence.
- **Lower levels:** a UAT page shows a county-only indicator as "<County>'s value", never as the UAT's own.
- **Elected officials' record** (`representation/<CC>.json`): per legislature and constituency (mapped to a county),
  each member's name, party at election and now, group, official page URL and the chamber's counters (speeches, bills,
  of which promulgated, questions, motions), credited. No birth date, address, photo, CV, declaration or sanction; no
  score, rank or "most active". A party name containing a person's name is shown by its abbreviation. cdep.ro is read
  at one request per 2 s; its captcha page is detected, never solved (the old file is kept).
