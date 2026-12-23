# ADR 0108: The air at the nearest station, never an estimate for the locality

- Status: accepted (owner, 2026-12-23)
- Builds on: ADR-0013 (overlays), ADR-0104 (written views), ADR-0105 (distances start where people live)

## Context

Visitors ask how clean the air is where they live. Estimates for every locality since 1998 exist (SatPM, CC BY 4.0), but they do not
follow the measurements: at the 50 stations with a PM2.5 mean for 2024 the correlation is −0.06 in one version and 0.28 in the
other. ANPM's validated measurements, already used for the station layer, are published for 2021 to 2024.

## Decision

1. **Only measured values, at the station that measured them.** No value is given to a locality: no dataset, no map of localities, no
   ranking.
2. **PM2.5, PM10 and NO2**, the pollutants with a yearly EU limit that most stations measure, for each year from 2021 to 2024.
3. **A yearly mean needs valid values on 90 % of the calendar year** (Directive 2008/50/EC). Before, the share was taken of the
   station's reporting period, so a station that started in May could pass: two PM10 means of 2024 (OT-3, AB-4) are withdrawn.
4. **A station more than 1 km from where it stood in an earlier year has no value for that year** (EM-1: 210 km). One registered
   again under a new code, with the same name and place, is the same station (seven on 2022-01-01, e.g. DB-1). A station closed
   since is not shown, and the page speaks of stations "still in use".
5. **Per pollutant, the nearest station with a mean in any year.** Within 10 km (as written, to one decimal) its values are
   shown; farther, only its name and distance. The 10 km are our choice and the page says so.
6. **No station near is not clean air**: the page says that we do not know.
7. A figure of a written view may be made of a map layer's points: `refs` empty, `layers` filled.

## Consequences

- 521 of 3,181 localities, with 53 % of the registered people, have a station within 10 km for at least one of the three; 262 for
  PM2.5. For the others the view says how far the nearest one is.
- Few stations have a mean in every year (3 for PM2.5, 8 for PM10, 4 for NO2), so the view shows years, not a trend.
- A mean is compared with the limit as it is written, to one decimal: 20.01 is "20.0" and meets a limit of 20.
- Other networks (city or citizen sensors) are not included; the page says "official station".
