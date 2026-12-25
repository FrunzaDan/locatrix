# Sources: providers any country can use

One folder per provider not tied to one country, each with a module class, its `*.source.json` and a README. The
country comes from the spec file and the pack. Country publishers live in `../Countries/<CC>/Sources/`. `Emsc/` holds
only `emsc-seismicportal.source.json`, the live earthquake layer's source (ADR-0050).

Shared rules:

- A point outside every lowest-level polygon is kept and counted in one info issue `geo.outside`.
- An artifact names its sources by id; the licence is read from the `*.source.json`, never written twice.

Adding: see [modules](../../../../../ai_docs/pipeline/modules.md).
