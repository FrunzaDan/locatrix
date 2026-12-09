# Countries/RO/Sources: Romanian publishers

## What it is

One folder per publisher: its client or reader, parsers, builders, spec kinds and one `*.source.json` per licence, a
module class and a README. Numbers come from the publisher's file through the pipeline and are cited; nothing is typed in.

## Modules

| Folder | Publisher | Folder | Publisher |
|---|---|---|---|
| [Aep](Aep/README.md) | elections | [Infofer](Infofer/README.md) | rail timetables |
| [Anar](Anar/README.md) | rivers, dams | [Inp](Inp/README.md) | museums, worship |
| [Ancpi](Ancpi/README.md) | UAT polygons, cadastre | [Ins](Ins/README.md) | statistics office |
| [Anm](Anm/README.md) | weather, RO-ADAPT | [Ins/Census](Ins/Census/README.md) | 2021 census |
| [Anmcs](Anmcs/README.md) | hospital accreditation | [Ins/Tempo](Ins/Tempo/README.md) | TEMPO, population |
| [Anofm](Anofm/README.md) | unemployment | [Mdlpa](Mdlpa/README.md) | programmes, chargers |
| [Anpm](Anpm/README.md) | air quality | [Mdlpa/LocalBudgets](Mdlpa/LocalBudgets/README.md) | local budgets |
| [Apia](Apia/README.md) | agricultural land | [Mipe](Mipe/README.md) | EU projects |
| [Cnas](Cnas/README.md) | doctors, providers | [Mmap](Mmap/README.md) | protected areas |
| [Drpciv](Drpciv/README.md) | vehicles | [Ms](Ms/README.md) | hospitals |
| [Edu](Edu/README.md) | schools, exams | [Parliament](Parliament/README.md) | deputies, senators |
| [Igsu](Igsu/README.md) | flood zones | [Seap](Seap/README.md) | procurement |
| [Cnair](Cnair/README.md) | main roads (noise maps) | [Anpis](Anpis/README.md) | minimum income (VMG) |
| [Mf](Mf/README.md) | firms' statements, ANAF seats | [Onrc](Onrc/README.md) | trade register |
| [Cestrin](Cestrin/README.md) | road programme, roadside | [Situr](Situr/README.md) | tourism registers |

## Rules shared by the publishers

- Places are matched by SIRUTA, else by name through `UatNameMatcher` (see [Geography](../Geography/README.md)); every
  non-exact match is reported.
- A source problem is reported in the build report, never dropped silently.
- Sensitive sources (elections, MPs, justice) follow ADR-0048: no direction, no rank, no person named except MPs.
- Registers that name people or give addresses (SITUR, ONRC, ANAF) are reduced to counts and sums per place as they
  are read; names, addresses, phones and per-row records are never kept or published (ADR-0076, ADR-0077, Research 13).

## Adding to it

New folder, module class, `*.source.json`, README, one line in `PipelineModules.All`; see
[modules](../../../../../../../ai_docs/modules.md). Providers not tied to Romania go in `Sources/`.
