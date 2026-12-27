# Your years here (ADR-0138)

A card on the place page's Overview: the reader writes a year of birth and reads a few facts about the place since then. Shown
where the generations or the childhood view has birth years to offer (localities, counties, the country; not regions).

- `years.ts`: which part of the views' numbers belongs to a birth year. It has no rule of its own for a figure: splits, breaks,
  small groups and averages are those of `../generations`, `../childhood` and `../../sheet`.
- `years-texts.ts`: the card's own words. The sentences about figures are the views' (`comparisonText`, `peopleSentence`,
  `thenText`, `recentText`), so one figure reads the same everywhere.
- `place-years.component.*`: the field, the facts, their sources and links. No request: the place's file and the content.

## Facts

- **Born in the same five years**: the generation's sentence. A count below 20: only that there were too few.
- **People registered here**: from the first published year on or after the birth. A split between: `cutText` says why nothing is
  compared. A break of the series between: no line.
- **Hot days** (frost days where they lead): for a year the childhood view does not offer, its own words say which it does.
- **Key events**: the age turned in that year, as the day of birth is not known. Of more than four: the first, the last and two
  evenly between, because the content does not say which matter more.
- Fewer than two of the first three can be said: the card says so. Reasons are not counted as facts.

## The field

- The birth years are those of either view (1931 to 2020 for most places). A whole year shows its facts at once: a phone's number pad
  has no Enter. Anything else, once the field is left, takes the facts away and says what the field takes.
- The year is in the address only (`years=1990`), nothing is stored; a year not on offer there counts as none. The links carry it to
  the views (`BORN_PARAM`, `CHILDHOOD_PARAM`).
- A screen reader hears one short line when the facts change. Without a year the card does not print.
