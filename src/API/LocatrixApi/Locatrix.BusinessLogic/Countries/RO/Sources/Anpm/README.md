# Anpm: air quality, power plants, CO2, large polluters, Seveso sites, landfills

## What it is

The environment agency's air-quality stations; yearly values computed by the EU Directive's rules (Annex IV and VII)
in `AirQualitySummaries`. The yearly means of PM2.5, PM10 and NO2 in earlier years: `AirQualityHistory` (ADR-0108). Large combustion plants and the CO2 of emissions-trading sites (ADR-0132). The E-PRTR register, the Seveso sites and the
landfills (ADR-0142): `AnpmTable` reads the register's sheets by column name, `PolluterRegister` places the rows by their town.

## Sources

- `anpm-air-quality` (stations) and `anpm-air-quality-measurements` - ANPM via data.gov.ro - CC-BY-4.0.
- `anpm-large-combustion-plants`, `anpm-ets-emissions`, `anpm-seveso` - ANPM via data.gov.ro - CC-BY-4.0; `ec-ets-registry` - European Commission.
- `anpm-polluters` (E-PRTR), `anpm-landfills` - ANPM via data.gov.ro - OGL-ROU-1.0.

## Builds

Overlay `ro-air-quality-stations`: `pm25Mean` is the latest year, `pm25Mean2023` an earlier one. Read by the view `air`.
Datasets `ro-large-combustion-plants`, `ro-ets-emissions`; `ro-seveso-sites`, `ro-polluter-sites` (counties); `ro-polluter-air`, `ro-polluter-water`,
`ro-polluter-waste` (UATs). Overlay `ro-landfills`, counted by `ro-landfills-count`.

## Known source defects

- Measurement D names people: only station facts are published.
- A series can cover a part of the year only (OT-3 and AB-4 in 2024): shares are taken of the calendar year.
- Positions change between yearly reports: rounding (up to 0.7 km), a real move (EM-1, 210 km), an error (DJ-7 in 2023).
- Seven stations have a new code since 2022-01-01 (CS-1, DB-1, GJ-1, GL-5, SJ-1, TM-7, TR-2): matched by name and place.
- B-5 repeats one PM10 value for 228 hours in October 2024, all marked valid: kept as published.
- CO is mg.m-3.
- ETS: until 2012 the chemical plants and ten metal works are listed as "Combustion activities". `co2_chemicals` has no value before 2013;
  `co2_burning_fuel` and `co2_metals` break in 2013 (`activities_regrouped`); the total does not (the 19 sites add 1.2 of 42 million t).
- Seveso: a street but no town; the county is in the code (RO/GJ/006). 37 counties have a site.
- E-PRTR: three rows of air emissions are in the files twice (2020, 2021, 2023): counted once. Some places are misspelt or numbered (`Spellings`); a village
  with several namesakes in its county is on no UAT (reported). The list of sites names no town. No waste file for 2023.
- E-PRTR water sent to another site's treatment plant (104 rows, 2016-2022) is not read.
- Landfills: the list of 2024 is a link to www.anpm.ro, which does not resolve; another file on data.gov.ro stops the step.
- BaP, As, Cd, Ni (ng.m-3) and Pb: sampled days only, unsampled = -1.

## Adding to it

A new pollutant: its unit and rule in `AirQualitySummaries`.
