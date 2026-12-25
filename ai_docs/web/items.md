# Records behind counts ("which ones?")

Read when: you change "which ones?": the records behind a count.
Last verified: 2026-12-25, 1c49b69d

ADR-0083. A count such as "3 museums" opens the list of the three museums, with their fields and source.

## Pipeline
- Records: `Locatrix.Domain/Items/ItemModels.cs`. `CountedItem(Name?, Fields?, Url?, Ref?, Weight?)`;
  `ItemEntry(Indicator, Place, Period, Items)`; field ids only from `ItemFields` (closed list, `All`).
- A builder returns `new DatasetBuildOutput(draft, observations, items)`. Reference: `InpMuseumsBuilder`
  (`Item(InpMuseum)`: kind, operator, address, website; `Ref` = the source's id).
- `Core/Publishing/ItemsWriter.cs`: `Check` before the version (values = sum of weights at every level with records;
  no record without a value; known indicator, place, field; weight finite and > 0). Problems: Warning
  `items.mismatch`, nothing published. `Write` → one file per indicator and part,
  `datasets/<id>/items/<indicator>.<part>.json` (head, credits, `entries`); a part is the parent of the finest places
  with records (a town's county) or a coarser place itself. Info `items.published` (files, size, largest). Stale
  files are deleted.
- The items bytes enter `ArtifactVersion.ContentHash`; `KeptDatasetCheck` checks the file's dataset and version.
- Catalog: `DatasetInfo.items {path, indicators, count, parts}` (`parts`: indicator → part ids). Schema: `schema/items.schema.json`.
- Give records at the level they are placed at (usually `lau`); a county's list is built from its towns' lists. The
  level check is per indicator (a county-only indicator could have county records).

## Which datasets list records
- Spec kinds: `osm-count` indicator `items: true` (`Sources/Osm/OsmCountItems.cs`: names that read as a person's left
  out, chains kept by `brand` or a name shared by 5+; schools, kindergartens, hospitals, clinics, doctors (a name only
  for an institution or company), pharmacies, fuel, charging, supermarkets); `point-count` file `items {name, url, fields}` (monuments, earthquakes; fires never); `gtfs-static`
  `items: true` lists stops only (routes repeat across towns, departures are averages).
- INP: museums, worship (`InpWorshipBuilder.Item`), RAN (`RanSitesPerUatBuilder.Item`). Infofer: stations, and
  weekday calls weighted by each station's calls. SITUR (`SiturItems`): every accommodation type and class, bed places
  (weighted; spaces none), food service, information centres, agencies, delisted, slopes (length weighted), resorts; a
  name only for a company/public/association operator.
- School network (SIIIR code), CNAS providers and ANMCS hospitals (county; names via `Cnas/HealthProviderNames`, a
  practice's fiscal code never shown). MS bed tables and the yearbook: none (lists cover 2 of 8 years).
- MDLPA (`MdlpaAllocationItems`): Saligny/PNDL objectives and lei (weighted), county-council ones at county;
  POIM county projects.
  PNRR chargers weighted by stations. MIPE (`MipeProjectsBuilder.Items.cs`): projects, never the beneficiary; a
  company's project or a title naming a beneficiary has no title; `amountLei` is the EU-funds part.

## Names (owner)
- Legal entities only: institutions, establishments, companies, projects, monuments. No beneficiary or owner, no
  name that is a person's (sole trader, a practice named after its doctor): leave `Name` null and give `kind` and
  `address`. Fire detections: count only.

## Web
- `interfaces/items.ts` (re-exports generated types); `DataSource.items(datasetId)` (static source reads
  `items.path`).
- `shared/items/items-select.ts`: `hasItems`, `selectItems(file, indicator, period, places)`, `placeAndInside`.
- `shared/items/item-fields.ts`: labels (`items.field.*`), `safeHref` (http/https only).
- `DataSource.items(datasetId, indicatorId, parts)` reads only the parts `itemParts` picks (a town: its parent's part;
  a county or country: the parts inside it) and joins their entries.
- Records are shown in the value details dialog ([value-details](value-details.md), ADR-0084) through `lx-items-list`
  (grouped by place, filter above 10, first 100 then "Show more"). A nameless record is titled by `itemTitle`
  (magnitude and date, else kind, category, date).
- On the map (ADR-0120): the view `count-layers` pairs a count with the layers that show exactly its records; the build checks
  each pair (`Products/Content/CountLayers.cs`, `content.count-layer`). `shared/map/count-layers.ts` makes the links.
- Translation area `items` (`src/locale/items.ro.xlf`).

## Tests
- `Locatrix.Tests/Core/Publishing/ItemsWriterTests.cs`, `InpMuseumsTests`; web `items-select.spec.ts`,
  `items-list.component.spec.ts`.
