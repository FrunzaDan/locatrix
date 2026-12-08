# Products: built from published artifacts

## What it is

Code that builds from what the pipeline has already published, not from a downloaded source: ratios of indicators,
counts of overlay points, the file of every place, the links between indicators and the two-source checks. A product
names no provider and no country; the country's spec and pack files say what to build.

## Modules

| Folder | What | README |
|---|---|---|
| `Ratios/` | `ratio` specs: indicator over indicator | [Ratios](Ratios/README.md) |
| `PointCounts/` | `point-count` specs: overlay points per UAT | [PointCounts](PointCounts/README.md) |
| `Places/` | one JSON file per place | [Places](Places/README.md) |
| `Links/` | strongest pairs of indicators (`links.json`) | [Links](Links/README.md) |
| `Twins/` | places that started alike (`twins/<CC>/<level>.json`) | [Twins](Twins/README.md) |
| `Checks/` | two-source checks (`checks.json`) | [Checks](Checks/README.md) |
| `SearchIndex/` | named features of the point overlays (`search/<CC>/features.json`) | [SearchIndex](SearchIndex/README.md) |

## Adding to it

A new product: a folder here with its module class, its step or kind and a README (at most 40 lines); one line in
`PipelineModules.All`. A product reads published artifacts only. Map: [modules](../../../../../ai_docs/modules.md).
