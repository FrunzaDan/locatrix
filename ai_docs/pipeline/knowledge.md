# Knowledge: how the data connects

Read when: you change concepts, themes or `knowledge/<CC>.json`.
Last verified: 2026-12-25, 1c49b69d

## What it is

One file per country, `knowledge/<CC>.json` (ADR-0100), that says what each indicator measures (**concept**), how
indicators belong together (**relation**) and which questions about a place chain them (**theme**). Names only: values
come from the place files, coefficients from `links.json`.

## How it works

- Step `knowledge` (`Products/Knowledge/`, phase `Content`, after `links` and `checks`; `--only knowledge` takes seconds).
- Concepts: `Countries/<CC>/Content/concepts.json`, patterns on `dataset` / `indicator` (exact, `x*`, `*x`, `*`). Closest
  wins: exact ids before wildcards, then the longer text. No pattern: the concept of a ratio's numerator, or of the
  `partOf` total. `lead` lists the indicators that show the concept best, best first.
- Relations by kind: `made-from`, `divided-by`, `part-of` (specs), `same-thing` (`checks.json`), `goes-with`
  (`links.json`), `asked-with` (the correlation examples). Left out: an unpublished indicator, justice × civic or identity.
- Themes: `themes.json`, a question and a chain of concepts, each with its own short question. RO has four, 31 steps.
  The place page's address names the one shown (`topic=<theme id>`; `theme` is light or dark in embeds).
- Web (`shared/knowledge/`): `KnowledgeService` reads the file once, when asked; `ConnectionsService` adds the
  patterns of `links.json` (apart: the search box is on every page and must not read that file). `connectionsOf` groups
  an indicator's connections, each other indicator once. "Another source" and "the same source's other figures" come
  from the shared concept. `patternFit`: is the place on the side of the
  middle the pattern says (`middleX`/`middleY` of the link), by its values of the pattern's own years, which the row
  shows (ADR-0101).
- Shown in: `lx-connected-data` (a value's details, a dataset's page), the search palette (a concept once), and
  "Understand this place" (`features/place/overview/themes/`).
- Under each theme value, "What is it connected to?" opens its details at the connected data. Whether there is any comes
  from the knowledge file alone (`KnowledgeService.isConnected`), so the page never reads `links.json`.
- A theme step takes the first `lead` with a value of the place's own, else of the place it lies in (named as such), else
  another figure of the concept, else the step's `none` text (why the app withholds it, ADR-0102), else "no source". "Since" is the oldest value 3 to 10 years back, never across a
  break. The question is a plain pair of the correlation examples, one inside the theme first.

## Adding data

1. Nothing, usually: patterns and inheritance place it. Run `build --only knowledge` and read the build report:
   `knowledge.no-concept` (add a pattern), `knowledge.pattern` (matches nothing, or two concepts equally close).
2. Check where a wildcard put the new indicators.
3. Put the new indicator in a concept's `lead` only when it shows it better than the ones there, at a level.

## Gotchas

- `concept` on an indicator (ADR-0057: population, area) is another thing: the denominators of per-inhabitant values.
- A theme names concepts, never datasets. A step's question must fit a rate and a total, and ask only what
  the figure measures: km of pipe is a length, not a reach; "own revenue" includes the shares of income tax.
- Text in `$localize` descriptions: no colon, it ends the description and the rest shows on the page.
- `Overview` of a place never shows a sensitive figure beside a question (ADR-0048).
