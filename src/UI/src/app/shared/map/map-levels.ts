import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { DatasetOutline } from '../analytics/dataset-outline';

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

/** The levels of a map that starts zoomed out: the pair's coarse one and those above it. */
export function overviewLevels(levels: MapLevels): GeoLevel[] {
  return [...levels.extra, ...(levels.coarse ? [levels.coarse] : [])];
}

/**
 * The indicator a map opens on when none is asked for: the first of `keys` whose dataset has an overview level, so
 * nobody lands on the finest map unasked; the first of all when none has.
 */
export function defaultMapKey(
  keys: readonly string[],
  datasetLevels: (key: string) => readonly GeoLevel[] | undefined,
  levels: MapLevels,
): string | null {
  const overview = overviewLevels(levels);
  return keys.find((k) => datasetLevels(k)?.some((l) => overview.includes(l))) ?? keys[0] ?? null;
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

/** The ids of the places of each level, for {@link levelsWithValues}. */
export function idsByLevel(entities: readonly GeoEntity[]): ReadonlyMap<string, Set<string>> {
  const ids = new Map<string, Set<string>>();
  for (const { id, level } of entities) {
    const atLevel = ids.get(level);
    if (atLevel) {
      atLevel.add(id);
    } else {
      ids.set(level, new Set([id]));
    }
  }
  return ids;
}

/** Those of `levels` where the indicator itself has values: a dataset's levels are those of all its indicators. */
export function levelsWithValues(
  outline: DatasetOutline,
  indicatorId: string,
  levels: readonly GeoLevel[],
  ids: ReadonlyMap<string, ReadonlySet<string>>,
): GeoLevel[] {
  return levels.filter(
    (l) => outline.periods(indicatorId, l, ids.get(l) ?? new Set<string>()).length > 0,
  );
}

/** The level a map shows, and whether that is settled. */
export interface LevelChoice {
  readonly level: GeoLevel | null;
  /**
   * False while the level is only the dataset's default and the indicator's own levels, still loading, may change it:
   * the map then waits with the boundaries, so it neither fetches nor flashes a level it will not show.
   */
  readonly settled: boolean;
}

/**
 * The level an indicator is mapped at: the one asked for (link or switch) when its dataset has it, even where the
 * indicator has no values; else the default ({@link defaultMapLevel}) among the levels where the indicator has values.
 * `withValues` is undefined until they are known, and empty when they cannot be.
 */
export function chooseMapLevel(
  levels: MapLevels,
  asked: GeoLevel | null,
  datasetLevels: readonly GeoLevel[] | undefined,
  withValues: readonly GeoLevel[] | undefined,
): LevelChoice {
  if (!datasetLevels) {
    return { level: levels.coarse, settled: true };
  }
  if (asked && datasetLevels.includes(asked)) {
    return { level: asked, settled: true };
  }
  const mapped = [...levels.extra, levels.coarse, levels.fine].filter(
    (l) => !!l && datasetLevels.includes(l),
  );
  return {
    level: defaultMapLevel(levels, withValues?.length ? withValues : datasetLevels),
    settled: withValues !== undefined || mapped.length < 2,
  };
}

/** Said where the level shown was asked for and has no values of the indicator; `having` names levels that do. */
export function emptyLevelText(name: string, level: string, having: string): string {
  return $localize`:Explore and the embedded map, when the level asked for is empty; level and having are level names in lower case, e.g. county@@places.explore.emptyLevel:${name}:indicator: has no values by ${level}:level:; it has values by ${having}:having:.`;
}
