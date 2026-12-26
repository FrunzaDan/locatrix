# ADR 0129: A note about some places stands on their values, and codes are published as words

- Status: accepted (owner took the recommendations, 2026-12-24; the form of the two options is assumed)
- Changed by: ADR-0130 (two more kinds of files; a value that already has a flag carries both)
- Extends: ADR-0009 (status flags), ADR-0061 (`points` specs), ADR-0083 (records)

## Context

INS says that Bucharest's public transport vehicles include Ilfov county's in 1990–1996 and 2000–2016. Only the dataset's
notes said it, so a reader of the value, the chart or a comparison did not see it. A `seriesBreaks` flag marks a year for
every place, which would be wrong here.

Some layers and lists also showed the source's codes: "1" and "0", "DA" and "NU", "PJ" and "AR". The property names
carried the key ("Parking (1 present, 0 absent)").

## Decision

- `tempo-locality` files take `placeFlags`: place ids, year spans, a code and a label in both languages. The values do not
  change; they carry the flag and its label wherever flags are shown. It is not a series break: comparisons stay possible.
- A value with a series break's flag keeps it. The build report counts the values flagged and those that kept another flag;
  a flag that no value carries is a warning.
- A text property of a `points` file takes `values`: the source's codes and the words published for them. The words are
  `yes` and `no`, which the web app has in both languages. A code without a word is shown as written and reported.
- The school network's status is published as "legal entity" or "attached structure"; the web app translates it.
- The notes still say what the source writes and how Clar reads it, because the CESTRIN layers have no legend.

## Consequences

- No Romanian code is known to the web app.
- A note about some places in other kinds of files needs the same option there; none is known today.
