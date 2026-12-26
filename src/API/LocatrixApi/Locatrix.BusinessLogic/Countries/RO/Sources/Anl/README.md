# Anl: homes for young renters

## What it is

The National Housing Agency's list of finished buildings of its programme for young renters, as homes per place and year.

## Sources

- `anl-young-renters` - ANL via data.gov.ro, package `amplasamente-locuinte-tineret-receptionate-in-perioada-data` - OGL-ROU-1.0 (commercial use allowed).

## Builds

`ro-state-rental-homes-uat` (`YoungRentersHomesBuilder`): homes handed over per UAT, county and country, each year since 2001 and in all, from the newest list.

## Known source defects

- The county and the place are written once, on the first of their rows. The list's totals per county and year equal its rows (2026-12-02: 811 sites, 38,472 homes).
- Four place names are read by `Places` ("Covasva", "Basarabi (ACTUALMENTEMURFATLAR)", "Câmpulung Muşcel", "Avrig - Mârşa"). Bucharest is given by sector and added up.
- Homes sold to their tenants stay on the list. The address column is never read.

## Adding to it

A new list in the same package is found by the date in its name. Homes for Roma communities, homes under construction and homes that may be sold are other packages, not read.
