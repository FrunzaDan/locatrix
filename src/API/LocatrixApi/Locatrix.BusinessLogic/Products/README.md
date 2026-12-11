# Products: built from published artifacts

Code that builds from what the pipeline already published, never from a download. A product names no provider and no
country; the pack and spec files say what to build. Each folder has a module class and a README.

- [Ratios](Ratios/README.md): `ratio` specs, indicator over indicator
- [PointCounts](PointCounts/README.md): `point-count` specs, overlay points per UAT
- [Places](Places/README.md): one JSON file per place
- [Links](Links/README.md): strongest indicator pairs (`links.json`)
- [Twins](Twins/README.md): places that started alike (`twins/<CC>/<level>.json`)
- [Checks](Checks/README.md): two-source checks (`checks.json`)
- [SearchIndex](SearchIndex/README.md): named features of the point overlays (`search/<CC>/features.json`)
- [Content](Content/README.md): dashboard words and Analytics examples (`content/<CC>.json`)
- [Logos](Logos/README.md): the publishers' icons and logos (`logos/`); the one product that downloads (their pages)

Adding: see [modules](../../../../../ai_docs/modules.md).
