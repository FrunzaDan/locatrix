# Key events on time charts (ADR-0093)

Read when: you change events marked on time charts.
Last verified: 2026-12-31, 6a4b0e72 and the uncommitted work

## What it is

The country's key events (joining NATO, the EU, Schengen) marked on every 2D chart over time: cited dates from the
country content, never values.

## Key files / paths

- `Countries/<CC>/Content/events.json` (schema `Products/Content/events.schema.json`); sources in
  `Documentation/Research/15-key-events.md`.
- `ContentChecks.Problems(ContentEvent)`, `ContentStep` → `content/<CC>.json` `events` (optional, oldest first).
- Web: `core/stores/key-events.ts` (`KEY_EVENTS`, provided in `app.config.ts` as `ContentStore.events`),
  `shared/charts/key-events.ts` (placement, ECharts series, tooltip lines), `shared/charts/key-events-key/`.

## How it works

- An event: id, day (`yyyy-MM-dd`), label `{en, ro}`, icon name, `sourceName`, https `sourceUrl`. A bad one is left
  out and reported (`content.invalid`); an unknown icon shows `event`.
- Placed at the axis period that holds its day: `yyyy-MM`, else `yyyy-Qn`, else `yyyy`. Off the axis or on spans
  (`1971-2000`): not drawn.
- `lx-line-chart`, `lx-rank-chart`: one hidden series per event (`id: key-event:<id>`, no data, no name) whose
  markLine is a dotted line with the icon (`path://` of the icon table) upright at the top; the period's tooltip
  names it; `lx-key-events-key` under the chart lists icon, words, day and source link.
- On/off: `KeyEventsSetting` (`core/stores/key-events.ts`, `localStorage` `lx-key-events` = `on`/`off`, default on),
  switched by the `mat-slide-toggle` in `lx-key-events-key`. Charts keep `placed` (for the key) apart from `events`
  (drawn, empty while off); off, the key shows only the switch.
- `lx-sparkline`: a faint dotted tick, words in `<title>` and in the hidden summary; no icon (too small); follows
  the switch.

- Ready-made charts around joining the EU: the `over-time` view ([web-analytics](web-analytics.md)).
- Example: motorway km against NATO, the EU and Schengen: Analytics → Over time,
  `analytics?tab=compare&indicator=ro-motorways-country/motorways_eurostat_km&places=RO`; by county
  `ro-public-roads-county/motorways_km`.

## Gotchas / conventions

- ECharts takes a single-value markLine's end symbols from the series, not from the item: hence one series per
  event. `symbolRotate: 0` keeps the icon upright; on an inverse y axis (ranks) the icon goes on the first end.
- The day is formatted as a UTC calendar day (`eventDay`): `formatDate('2007-01-01')` would show 31 Dec 2006 west of
  UTC.
- Charts inject `KEY_EVENTS` optionally: component specs without the provider draw no events.
- Neutral ink only; an event is context, never a cause and never better or worse. Add one only with an official page
  that states its date.
