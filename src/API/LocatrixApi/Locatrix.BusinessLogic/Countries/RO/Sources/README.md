# Countries/RO/Sources: Romanian publishers

One folder per publisher, each a module with its `*.source.json` files (one per licence) and a README.

| Module | Data | Module | Data |
|---|---|---|---|
| [Aep](Aep/README.md) | elections | [Infofer](Infofer/README.md) | rail timetables |
| [Afir](Afir/README.md) | rural development projects | [Inp](Inp/README.md) | museums, worship, RAN |
| [Anar](Anar/README.md) | rivers, dams, wastewater | [Ins/Census](Ins/Census/README.md) | 2021 census |
| [Ancpi](Ancpi/README.md) | UAT polygons, cadastre | [Ins/Tempo](Ins/Tempo/README.md) | TEMPO, population |
| [Anm](Anm/README.md) | weather, climate | [Ins](Ins/README.md) | statistics office |
| [Anmcs](Anmcs/README.md) | hospital accreditation | [Mdlpa/LocalBudgets](Mdlpa/LocalBudgets/README.md) | local budgets |
| [Anofm](Anofm/README.md) | unemployment | [Mdlpa](Mdlpa/README.md) | programmes, chargers, industrial parks |
| [Anpis](Anpis/README.md) | minimum income | [Mf](Mf/README.md) | firms' statements, ANAF seats |
| [Anpm](Anpm/README.md) | air quality | [Mipe](Mipe/README.md) | EU projects |
| [Apia](Apia/README.md) | agricultural land | [Mmap](Mmap/README.md) | protected areas |
| [Cestrin](Cestrin/README.md) | road programme, roadside | [Ms](Ms/README.md) | hospitals |
| [Cnair](Cnair/README.md) | main roads (noise maps) | [Onrc](Onrc/README.md) | trade register |
| [Cnas](Cnas/README.md) | doctors, providers | [Parliament](Parliament/README.md) | deputies, senators |
| [Drpciv](Drpciv/README.md) | vehicles | [Seap](Seap/README.md) | procurement |
| [Edu](Edu/README.md) | schools, exams | [Situr](Situr/README.md) | tourism registers |
| [Igsu](Igsu/README.md) | flood zones |  |  |

Shared rules:

- Places match by SIRUTA, else by name through `UatNameMatcher` ([Geography](../Geography/README.md)); every non-exact
  match is reported. Source problems go to the build report, never dropped.
- Sensitive sources (elections, MPs, justice) follow ADR-0048: no direction, no rank, nobody named except MPs
  and presidential candidates.
- Registers with names or addresses (SITUR, ONRC, ANAF) are reduced to counts and sums per place while read; names,
  addresses, phones and rows are never kept or published (ADR-0076, ADR-0077, Research 13).

Adding: see [modules](../../../../../../../ai_docs/pipeline/modules.md). Providers not tied to Romania go in `Sources/`.
