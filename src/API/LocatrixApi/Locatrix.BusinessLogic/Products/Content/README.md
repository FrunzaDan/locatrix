# Products/Content: country content as published data

`ContentStep` (ADR-0063) reads each pack's `ContentFolder` (`Countries/RO/Content/`): `dashboard.json`,
`correlations.json`, `groups.json`, `gaps.json` and `events.json` (key events on time charts, ADR-0093), texts
`{en, ro}`. `ContentChecks` checks every entry against the
build's catalog; a bad entry is left out and reported (`content.invalid`). Writes `content/<CC>.json` and
`content/<CC>.examples.<language>.json`.

`views/<view id>.json` (ADR-0104, schema `view.schema.json`): the figures and words of a written view of the app, named after
its file; published as `views` in `content/<CC>.json`. A view with a problem is left out whole.
A figure names map layers in `layers` (overlay ids), `scheduled` (`trains`, `transit`) and `live` (live layer ids);
an id the catalog lacks is such a problem (ADR-0117). `views/layer-sets.json` is the ready-made sets of the layer panel:
each figure is a set with `label`, `icon`, `texts.about` and the layers it switches on.
`views/count-layers.json` (ADR-0120) pairs counts (`refs`) with the map layers that show exactly what they counted; `group` is the
one legend kind counted, `texts.partial` says why some are not on the map. `CountLayers` holds each pair against the published
records and points; one that fails is left out alone (`content.count-layer`).
`views/key-values.json` (ADR-0127) names the figures a place's Overview always shows on their category's card, after the populations; a
figure's `refs` are the same thing in several datasets, the first the place has a value in is shown.

No source of its own: editorial texts about published indicators. Texts ask and point, never state a result or a
number. Build `--only content` and read the report for left-out entries.
