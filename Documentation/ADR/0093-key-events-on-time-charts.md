# ADR-0093: Key events on time charts

**Status:** Accepted (owner request, 2026-12-21; leu, COVID-19 and the on/off switch added the same day).

## Context

A time chart of a place shows a line, but not what happened to the country along the way. The owner asked for the
key events (NATO 2004, EU 2007, Schengen 2025…) to be marked with icons on every 2D chart over time. The web app may
not name a country (no hard-coded geography), and every fact it shows must cite a source.

## Options

1. A list of events in the web app's code: fastest, but hard-codes Romania and has no source per fact.
2. A dataset of events through a source spec: heavy for a handful of dates with no values, and a "dataset" would
   be offered on maps and in rankings.
3. Country content (ADR-0063): an `events.json` in the pack's content folder, checked by the content step and
   published as an optional member of `content/<CC>.json`.

## Decision

Option 3.
- `Countries/<CC>/Content/events.json` (`Products/Content/events.schema.json`): per event an id, the day it took
  effect (`yyyy-MM-dd`), a short label in every catalog language, a Material Symbols icon name, and the publisher
  and https page that state the date. An event without an official page stating its date is not added.
- The content step checks each event (real day, texts, icon name, https source, unique id), leaves out and reports a
  bad one (`content.invalid`) and publishes the rest oldest first as `CountryContentArtifact.events`, an additive
  optional member of contract v4 (ADR-0070).
- Web: `ContentStore.events` → `KEY_EVENTS` (provided in `app.config.ts`) → `lx-line-chart`, `lx-rank-chart` and
  `lx-sparkline` (`shared/charts/key-events.ts`). An event is drawn at the axis period that holds its day (month,
  quarter or year); one outside the axis is not drawn; an axis of multi-year spans draws none.
- Large charts: a dotted vertical line with the icon upright at the top, the event and its day in the period's
  tooltip, and `lx-key-events-key` under the chart (icon, words, day, source link). Sparklines: a faint dotted tick
  with the words in a `<title>` and the screen-reader text (an icon would cover the line).
- The reader can switch the events off with the "Key events" switch in the key under any chart: one setting for
  every chart (sparklines too), on by default, remembered in `localStorage` (`lx-key-events`) like the sidebar mode;
  not in the URL, as a display preference. Off, a chart keeps only the switch.
- A long-lasting event (the pandemic) is marked once, at its first official date, not as a span.
- Events are neutral context: neutral ink, never a colour that says better or worse, never a claim that an event
  caused a change.

## Consequences

- Every time chart, now and later, marks the events without its page doing anything.
- A new country adds its own `events.json`; a country without one shows none.
- Two events close in time can touch on a narrow chart (2024 and 2025 on a phone); the key under the chart still
  lists them apart.
- Sources: `Documentation/Research/15-key-events.md`.
