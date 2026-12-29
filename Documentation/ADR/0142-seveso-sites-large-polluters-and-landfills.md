# ADR 0142: Seveso sites, large polluters and landfills

- Status: Proposed (assumed)
- Builds on: ADR-0045 (point counts), ADR-0084 (which ones?), ADR-0097 (more of a bad thing is never green), ADR-0132 (CO2 sites), ADR-0141 (incomplete lists)

## Context

ANPM publishes on data.gov.ro the sites under the Seveso directive (2024), Romania's part of the E-PRTR pollutant register (2016-2023) and the municipal landfills
that meet EU rules (January 2023). The lists differ in what they say about place: a county code, a county or a town as free text, coordinates.

## Decision

1. **Each list is shown at the level it supports.** Seveso sites and the number of large polluters per county; amounts of pollution and waste per UAT; landfills as points and a count.
   No address is geocoded.
2. **A site never leaves the county the register names.** `SeatPlacer` can follow a company's seat to another county; a farm in "Sat Brad (Bacău)" had become the
   town of Brad in Hunedoara. Such a row counts for its county and on no UAT.
3. **0 only where the list is of the whole country** (Seveso, number of polluters, landfills). Amounts are reported above a threshold, so a place without one has no value.
4. **Lower is better** for all of them except landfills: a landfill that meets the rules is where the waste should go.
5. **CO2 is left to the emissions trading dataset** (ADR-0132), which has more sites and verified figures. Metals and other substances few sites report are left out, except zinc and nickel in water.
6. **Hazardous waste sent away in Romania and abroad is one figure**, recovered and disposed waste too: sites move it between the headings from year to year (223 jumps of 15 times or more).
7. **Names:** the Seveso list's companies are shown behind the count ("which ones?"). Operators in the pollutant register are read to tell rows apart, not published.

## Consequences

- A change between years can come from a site falling below the threshold. The notes say so.
- The waste ends in 2022: ANPM has published no file for 2023.
- The landfill list of 2024 is on www.anpm.ro, which did not resolve; a new file on data.gov.ro stops the step until somebody reads it.
