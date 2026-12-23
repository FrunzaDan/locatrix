import { OverlayCollection, OverlayFeature, OverlayInfo } from '../../interfaces/catalog';
import { formatNumber } from '../../core/i18n/format';
import { inYear, YearFilter } from './overlay-time';

/**
 * Kinds of an overlay's features (the values of its colour's category property) switched off in its legend: the map does
 * not draw them, and every count and list of "what the map shows" leaves them out by the same rule. Kept in the URL as
 * `ohide=<overlay>:<value>~<value>,…`: the catalog's values, so a link means the same in every language. Features without
 * a value are the kind '' ({@link NO_KIND}).
 */
export const NO_KIND = '';

/** Kinds not drawn: the category property and its values. */
export interface HiddenKinds {
  readonly property: string;
  readonly values: readonly string[];
}

/** Whether the map draws a feature; absent: it draws them all. */
export type FeatureTest = (feature: OverlayFeature) => boolean;

/** A feature's kind as the legend and the link name it. */
export function kindOf(feature: Pick<OverlayFeature, 'properties'>, property: string): string {
  const value = feature.properties[property];
  return value === null || value === undefined ? NO_KIND : String(value);
}

/** The kinds not drawn of an overlay; undefined when it draws them all. */
export function hiddenKinds(
  info: Pick<OverlayInfo, 'style'>,
  values: readonly string[] | undefined,
): HiddenKinds | undefined {
  return info.style.colorBy && values?.length
    ? { property: info.style.colorBy, values }
    : undefined;
}

/** The map's own rule for what it draws of a layer: the year shown, without the kinds switched off. */
export function drawnTest(
  year: YearFilter | undefined,
  hidden: HiddenKinds | undefined,
): FeatureTest | undefined {
  if (!year && !hidden) {
    return undefined;
  }
  return (feature) =>
    inYear(feature, year) && !(hidden && hidden.values.includes(kindOf(feature, hidden.property)));
}

/** How many features of a file each kind has, of the year when one is given. */
export function kindCounts(
  collection: OverlayCollection,
  property: string,
  year?: YearFilter,
): ReadonlyMap<string, number> {
  const counted = new Map<string, number>();
  for (const feature of collection.features) {
    if (inYear(feature, year)) {
      const kind = kindOf(feature, property);
      counted.set(kind, (counted.get(kind) ?? 0) + 1);
    }
  }
  return counted;
}

/**
 * "kinds shown: 2 of 5", wherever a number counts only those; null while all are. A kind without features in the year
 * shown (`count` 0) is neither shown nor missing.
 */
export function kindsShownText(legend: {
  readonly kinds: readonly { readonly value: string; readonly count?: number }[];
  readonly hidden: readonly string[];
}): string | null {
  const present = legend.kinds.filter((k) => k.count !== 0);
  const drawn = present.filter((k) => !legend.hidden.includes(k.value));
  if (drawn.length === present.length) {
    return null;
  }
  const shown = formatNumber(drawn.length);
  const all = formatNumber(present.length);
  return $localize`:A map layer with kinds switched off in its legend, beside its counts, e.g. 2 of 5@@overlayKinds.shown:kinds shown: ${shown}:shown: of ${all}:all:`;
}

const counts = new WeakMap<OverlayCollection, Map<string, number>>();

/** How many features of a file the map draws, counted once per year and kinds. */
export function drawnCount(
  collection: OverlayCollection,
  year: YearFilter | undefined,
  hidden: HiddenKinds | undefined,
): number {
  const test = drawnTest(year, hidden);
  if (!test) {
    return collection.features.length;
  }
  const kept = counts.get(collection) ?? new Map<string, number>();
  counts.set(collection, kept);
  const key = JSON.stringify([
    year?.property,
    year?.prefix,
    hidden?.property,
    ...(hidden?.values ?? []),
  ]);
  let count = kept.get(key);
  if (count === undefined) {
    count = collection.features.filter(test).length;
    kept.set(key, count);
  }
  return count;
}

/** "xx-stops:bus~tram,xx-dams:A" → overlay id → its kinds not drawn (later entries win; an entry without ':' is skipped). */
export function parseHiddenKinds(
  text: string | null | undefined,
): ReadonlyMap<string, readonly string[]> {
  const hidden = new Map<string, readonly string[]>();
  for (const part of (text ?? '').split(',')) {
    const colon = part.indexOf(':');
    if (colon > 0) {
      hidden.set(part.slice(0, colon), [
        ...new Set(
          part
            .slice(colon + 1)
            .split('~')
            .map(unescaped),
        ),
      ]);
    }
  }
  return hidden;
}

export function formatHiddenKinds(hidden: ReadonlyMap<string, readonly string[]>): string | null {
  const parts = [...hidden]
    .filter(([, values]) => values.length > 0)
    .map(([overlay, values]) => `${overlay}:${values.map(escaped).join('~')}`);
  return parts.length > 0 ? parts.join(',') : null;
}

/** The link's own separators inside a value, percent-encoded. */
function escaped(value: string): string {
  return value.replace(/%/g, '%25').replace(/,/g, '%2C').replace(/~/g, '%7E');
}

function unescaped(text: string): string {
  return text.replace(/%2C/gi, ',').replace(/%7E/gi, '~').replace(/%25/g, '%');
}

/**
 * Parts of a link's `ohide=` that hide nothing: an overlay that is not shown or a kind it does not have. As the link
 * writes them, for a notice.
 */
export function hiddenKindProblems(
  text: string | null | undefined,
  shown: readonly OverlayInfo[],
): string[] {
  return [...parseHiddenKinds(text)].flatMap(([id, values]) => {
    const info = shown.find((o) => o.id === id);
    return values
      .filter((value) => !info || !hasKind(info, value))
      .map((value) => `${id}:${value}`);
  });
}

/** Whether an overlay's legend can switch a kind off: one of its categories, or "no value". */
export function hasKind(info: Pick<OverlayInfo, 'style'>, value: string): boolean {
  const categories = info.style.colorBy ? (info.style.categories ?? []) : [];
  return categories.length > 0 && (value === NO_KIND || categories.some((c) => c.value === value));
}
