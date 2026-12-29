# Countries/RO/Sources: Romanian publishers

One folder per publisher, each a module with its `*.source.json` files (one per licence) and a README.

| Module | Data | Module | Data |
|---|---|---|---|
| [Aep](Aep/README.md) | elections, councils | [Infofer](Infofer/README.md) | rail timetables |
| [Afir](Afir/README.md) | rural development projects | [Inp](Inp/README.md) | museums, worship, RAN |
| [Anar](Anar/README.md) | rivers, dams, dykes, status of waters, flood zones by likelihood, wastewater | [Ins](Ins/README.md) | statistics office |
| [Ancpi](Ancpi/README.md) | UAT polygons, cadastre | [Ins/Census](Ins/Census/README.md) | 2021 census |
| [Anm](Anm/README.md) | weather, climate | [Ins/Tempo](Ins/Tempo/README.md) | TEMPO, population |
| [Anmcs](Anmcs/README.md) | hospital accreditation | [Mdlpa](Mdlpa/README.md) | programmes, chargers, parks, gas projects, town plans |
| [Anofm](Anofm/README.md) | unemployment | [Mdlpa/LocalBudgets](Mdlpa/LocalBudgets/README.md) | local budgets |
| [Anpis](Anpis/README.md) | minimum income | [Mf](Mf/README.md) | firms' statements, ANAF seats |
| [Anpm](Anpm/README.md) | air quality, power plants, CO2 | [Mipe](Mipe/README.md) | EU projects |
| [Apia](Apia/README.md) | agricultural land | [Mj](Mj/README.md) | associations, foundations |
| [Cestrin](Cestrin/README.md) | road programme, roadside | [Mmap](Mmap/README.md) | protected areas |
| [Cnair](Cnair/README.md) | main roads (noise maps) | [Ms](Ms/README.md) | hospitals |
| [Cnas](Cnas/README.md) | doctors, providers | [Onrc](Onrc/README.md) | trade register |
| [Drpciv](Drpciv/README.md) | vehicles | [Parliament](Parliament/README.md) | deputies, senators |
| [Edu](Edu/README.md) | schools, classes, exams | [Seap](Seap/README.md) | procurement |
| [Igsu](Igsu/README.md) | flood zones | [Situr](Situr/README.md) | tourism registers |
| [Anl](Anl/README.md) | state rental homes | [EurostatLau](EurostatLau/README.md) | urban areas of Eurostat |
| [Mmuncii](Mmuncii/README.md) | social services, children in placement | [MmapNoise](MmapNoise/README.md) | noise maps |
| [Anrmpsg](Anrmpsg/README.md) | mining perimeters | | |

Shared rules:

- Places match by SIRUTA, else by name through `UatNameMatcher` ([Geography](../Geography/README.md)); every non-exact
  match is reported. Source problems go to the build report, never dropped.
- Sensitive sources (elections, MPs, justice) follow ADR-0048: no direction, no rank, nobody named except MPs
  and presidential candidates.
- Registers with names or addresses (SITUR, ONRC, ANAF) are reduced to counts and sums per place while read; names,
  addresses, phones and rows are never kept or published (ADR-0076, ADR-0077, Research 13).

Adding: see [modules](../../../../../../../ai_docs/pipeline/modules.md). Providers not tied to Romania go in `Sources/`.
