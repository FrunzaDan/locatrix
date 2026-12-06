import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { IndicatorOption } from '../../../core/stores/catalog-store.service';
import { categoryScale } from '../../../shared/colour/color-scale';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import {
  boxOverlap,
  BoxOverlap,
  foldGroups,
  groupStats,
  GroupStats,
  MIN_GROUP_PLACES,
  OTHER_GROUP,
  SizeBanding,
  sizeBands,
  withinBandMedians,
} from '../../../shared/analytics/groups';
import { categoryLabel } from '../../../shared/indicators/indicator-traits';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import { CATEGORY_OTHER, categoricalColor } from '../../../core/theme/palette';
import { ancestorAt } from '../place-groups';
import {
  bandLabel,
  noCategory,
  NO_PARENT,
  NO_POPULATION,
  NO_URBAN,
  OTHER_LABEL,
  RURAL_LABEL,
  URBAN_LABEL,
} from './groups-texts';
import { GroupingChoice } from './groups-selection.service';

/** At most this many groups take their own categorical slot (blue, orange, teal, yellow, pink: never red or green). */
const GROUP_SLOTS = 5;

/** One group as shown: its places with values, spread, colour and how its box sits against the largest group's. */
export interface GroupRow {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly ids: readonly string[];
  readonly stats: GroupStats;
  readonly overlap: BoxOverlap;
}

/** The groups of the places shown and what was left out. */
export interface Grouping {
  readonly rows: readonly GroupRow[];
  readonly folded: number;
  readonly foldedPlaces: number;
  readonly ungrouped: number;
  readonly why: string;
  /** The size bands, when the grouping is by size. */
  readonly banding: SizeBanding | null;
}

/** What `buildGrouping` needs to split the places. */
export interface GroupingInput {
  readonly kind: GroupingChoice['kind'];
  /** The value of each place with one (coverage gaps left out). */
  readonly values: ReadonlyMap<string, number>;
  readonly entity: (id: string) => GeoEntity | undefined;
  /** A place's name, for a region's label. */
  readonly name: (id: string) => string;
  /** The level of the places' parents (`region` grouping). */
  readonly parentLevel: GeoLevel | null;
  /** The population of each place (`size` grouping). */
  readonly population: ReadonlyMap<string, number>;
  /** The grouping indicator's loaded codes (`category` grouping); null while they load. */
  readonly category: {
    readonly option: IndicatorOption | undefined;
    readonly index: ObservationIndex | undefined;
    readonly period: string | null;
    readonly placeIds: ReadonlySet<string>;
  };
}

/**
 * The groups of the places with a value: their rows (largest first, "Other" last) and what was left out. Null when
 * there is nothing to group or the grouping indicator's values are not there yet.
 */
export function buildGrouping(input: GroupingInput): Grouping | null {
  const { kind, values } = input;
  if (values.size === 0) {
    return null;
  }
  const ids = [...values.keys()];
  const assigned = new Map<string, string[]>();
  const labels = new Map<string, string>();
  const colors = new Map<string, string>();
  let ungrouped = 0;
  let why: string;
  let banding: SizeBanding | null = null;
  const add = (key: string, id: string) => {
    const list = assigned.get(key);
    if (list) {
      list.push(id);
    } else {
      assigned.set(key, [id]);
    }
  };
  if (kind === 'region') {
    const parent = input.parentLevel;
    for (const id of ids) {
      const at = parent ? ancestorAt(id, input.entity, parent) : null;
      if (at === null || at === id) {
        ungrouped++;
      } else {
        add(at, id);
        labels.set(at, input.name(at));
      }
    }
    why = NO_PARENT;
  } else if (kind === 'size') {
    banding = sizeBands(ids, (id) => input.population.get(id));
    for (const band of banding.bands) {
      const key = String(band.index);
      assigned.set(key, [...band.ids]);
      labels.set(key, `${formatNumber(band.from)}–${formatNumber(band.to)}`);
    }
    ungrouped = banding.missing.length;
    why = NO_POPULATION;
  } else if (kind === 'urban') {
    for (const id of ids) {
      const urban = input.entity(id)?.urban;
      if (urban === undefined) {
        ungrouped++;
      } else {
        add(urban ? 'urban' : 'rural', id);
      }
    }
    labels.set('urban', URBAN_LABEL);
    labels.set('rural', RURAL_LABEL);
    why = NO_URBAN;
  } else {
    const { option, index, period, placeIds } = input.category;
    if (
      !option ||
      !index ||
      !period ||
      index.datasetId !== option.dataset.id ||
      !index.holds(period)
    ) {
      return null;
    }
    const codes = index.valuesAt(option.indicator.id, period, placeIds);
    const scale = categoryScale(option.indicator.categories ?? []);
    for (const id of ids) {
      const code = codes.get(id);
      if (code === undefined) {
        ungrouped++;
        continue;
      }
      const key = String(code);
      add(key, id);
      if (!labels.has(key)) {
        labels.set(key, categoryLabel(option.indicator, code) ?? key);
        colors.set(key, scale.colorFor(code));
      }
    }
    why = noCategory(option.indicator.name, formatPeriod(period));
  }
  // Only categories are folded: a region, a size band or urban/rural is a group however few places it has.
  const folded = foldGroups<string>(
    assigned,
    kind === 'category' ? MIN_GROUP_PLACES : 1,
    kind === 'size',
  );
  const shown = folded.groups.filter((g) => g.ids.length > 0);
  const slots = shown.filter((g) => g.key !== OTHER_GROUP).length <= GROUP_SLOTS;
  const rows: Omit<GroupRow, 'overlap'>[] = shown.flatMap((g, i) => {
    const stats = groupStats(g.ids.map((id) => values.get(id)!));
    if (!stats) {
      return [];
    }
    const other = g.key === OTHER_GROUP;
    const color = other
      ? CATEGORY_OTHER
      : (colors.get(g.key) ?? (slots ? categoricalColor(i) : categoricalColor(0)));
    return [
      {
        key: g.key,
        label: other ? OTHER_LABEL : (labels.get(g.key) ?? g.key),
        color,
        ids: g.ids,
        stats,
      },
    ];
  });
  // The reference box: the largest group (size bands are in population order; the most populous band is not it).
  const reference = [...rows]
    .filter((r) => r.key !== OTHER_GROUP)
    .sort((a, b) => b.stats.n - a.stats.n)[0];
  return {
    rows: rows.map((r) => ({
      ...r,
      overlap: reference ? boxOverlap(r.stats, reference.stats, r === reference) : 'overlap',
    })),
    folded: folded.folded,
    foldedPlaces: folded.groups.find((g) => g.key === OTHER_GROUP)?.ids.length ?? 0,
    ungrouped,
    why,
    banding,
  };
}

/**
 * Size bands of the grouped places, and each group's median inside each band (`gwithin=1`). Null when no band can
 * be drawn.
 */
export function buildWithin(
  rows: readonly GroupRow[],
  population: ReadonlyMap<string, number>,
  values: ReadonlyMap<string, number>,
) {
  const banding = sizeBands(
    rows.flatMap((r) => r.ids),
    (id) => population.get(id),
  );
  if (banding.bands.length === 0) {
    return null;
  }
  const cells = withinBandMedians(
    rows,
    banding.bandOf,
    (id) => values.get(id),
    banding.bands.length,
  );
  return {
    banding,
    columns: banding.bands.map((b) => bandLabel(b.index, banding.bands.length, b.from, b.to)),
    rows: rows.map((r, i) => ({ key: r.key, label: r.label, cells: cells[i] })),
  };
}
