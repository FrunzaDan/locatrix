# Anrmpsg: mining perimeters

## What it is

The areas licensed for extraction, from the public ArcGIS layer of the regulator for mining, petroleum and CO2 storage: substance, dates, shape. No holder.

## Sources

- `anrmpsg-mining-perimeters` - ANRMPSG, ArcGIS item 56277be844c04953a2bffff8d4358d60 - CC-BY-4.0 on the item; the national geoportal says "Condiții necunoscute".

## Builds

Overlay `ro-mining-perimeters`; dataset `ro-mining-area` (number, by the largest part, and km²). A UAT without a perimeter has no value, not 0 (ADR-0141).

## Known source defects

- Radioactive, gold-silver and rare-metal ores are left out by the regulator.
- One list of 2025-07-21: licences that ended since are still in it (27 on 2026-12-29). The end date is shown.
- Layer 1 repeats the perimeters with the one state "operating"; the coal and peat service (`er_perimetreMiniere`) holds 20 of the same perimeters. Neither is read.
- An answer was once cut short with HTTP 200: the number of features must equal the layer's own count.
- The petroleum service has 30 blocks of one tender round of 2010, all with the same dates: not used.

## Adding to it

A new substance is shown as "other" with a warning until it gets a group in `MiningPerimeters` and a word in the web app's `overlay-format.ts`.
