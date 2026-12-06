import { GeoLevel } from '../../interfaces/geography';

/**
 * The boundary levels of a country as the maps use them (ADR-0035). The two finest levels are the drill-down pair:
 * `coarse` (counties) is filled when zoomed out and drilled from, `fine` (municipalities) is filled when zoomed in and
 * drilled into. Coarser levels (development regions) are `extra`: mapped when a dataset has values there, never
 * drilled into. With one level it is `coarse`; with none, all are null.
 */
export interface MapLevels {
  readonly coarse: GeoLevel | null;
  readonly fine: GeoLevel | null;
  /** Levels above the pair, coarse first. */
  readonly extra: readonly GeoLevel[];
}

/** Splits the catalog's boundary levels (coarse first) into the drill-down pair and the levels above it. */
export function mapLevels(levels: readonly GeoLevel[]): MapLevels {
  if (levels.length < 2) {
    return { coarse: levels[0] ?? null, fine: null, extra: [] };
  }
  return { coarse: levels.at(-2) ?? null, fine: levels.at(-1) ?? null, extra: levels.slice(0, -2) };
}

/** The levels an indicator must have to be listed on a map that starts zoomed out: the pair's coarse one or one above. */
export function overviewLevels(levels: MapLevels): GeoLevel[] {
  return [...levels.extra, ...(levels.coarse ? [levels.coarse] : [])];
}

/**
 * The level a dataset is shown at when nothing else is asked for: the pair's coarse level if the dataset has it (as
 * before there were extra levels), else the coarsest level above it that the dataset has, else its fine level.
 * Without a dataset, the coarse level.
 */
export function defaultMapLevel(
  levels: MapLevels,
  datasetLevels: readonly string[] | undefined,
): GeoLevel | null {
  if (!datasetLevels) {
    return levels.coarse;
  }
  const has = (level: GeoLevel | null): level is GeoLevel =>
    !!level && datasetLevels.includes(level);
  if (has(levels.coarse)) {
    return levels.coarse;
  }
  return levels.extra.find((l) => has(l)) ?? (has(levels.fine) ? levels.fine : levels.coarse);
}
