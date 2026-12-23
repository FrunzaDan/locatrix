import { IconName, isIconName } from '../../core/config/icons.constants';
import { OverlayInfo } from '../../interfaces/catalog';
import { categoryIcon } from './data-icons';

/**
 * What a map feature is a picture of: a hospital, a pharmacy, a tram. One table for the whole site, so the map, its
 * legend, the lists and the cards show a thing the same way. To give something new an icon:
 *
 * 1. the catalog may say it (`style.icon`, `style.categories[].icon`): that wins, and needs no change here;
 * 2. else add its kind to {@link THING_ICONS} (`npm run icons:add -- <name>` brings a new icon in).
 *
 * Kinds are plain English words for things, never a country's, a source's or a dataset's ids.
 */
export const THING_ICONS: Readonly<Record<string, IconName>> = {
  // Health and education
  hospital: 'local_hospital',
  pharmacy: 'local_pharmacy',
  kindergarten: 'child_care',
  school: 'school',
  primary: 'school',
  'lower-secondary': 'school',
  'high-school': 'school',
  'post-secondary': 'school',
  // Getting around: stops, stations and the vehicles themselves
  bus: 'directions_bus',
  'bus-station': 'directions_bus',
  trolleybus: 'directions_bus',
  tram: 'tram',
  metro: 'subway',
  train: 'train',
  rail: 'train',
  ferry: 'directions_boat',
  cable: 'gondola_lift',
  fuel: 'local_gas_station',
  charging: 'ev_station',
  parking: 'local_parking',
  'service-area': 'local_cafe',
  road: 'road',
  // The stages of planned works. One in use, or without a stage of its own, is the thing itself.
  'being-built': 'construction',
  'in-tender': 'gavel',
  'being-prepared': 'draw',
  rehabilitation: 'build',
  // Nature, weather and hazards
  weather: 'thermostat',
  'air-quality': 'air',
  earthquake: 'earthquake',
  fire: 'local_fire_department',
  flood: 'flood',
  river: 'water',
  lake: 'waves',
  dam: 'valve',
  'protected-area': 'park',
  wastewater: 'water_pump',
  // The towns whose waste water it is.
  'wastewater-agglomeration': 'location_city',
  // Heritage and people
  monument: 'castle',
  archaeological: 'account_balance',
  population: 'groups',
};

/** The icon of a kind of thing ("tram", "pharmacy"); null for a kind the table does not have. */
export function thingIcon(kind: string | null | undefined): IconName | null {
  return kind != null && Object.hasOwn(THING_ICONS, kind) ? THING_ICONS[kind] : null;
}

/** A word in the singular, as the icon tables have it: "pharmacies" → "pharmacy", "buses" → "bus". */
export function singular(word: string): string {
  return word.endsWith('ies')
    ? `${word.slice(0, -3)}y`
    : /(bus|ss|x)es$/.test(word)
      ? word.slice(0, -2)
      : word.replace(/([^s])s$/, '$1');
}

/**
 * The kinds of {@link THING_ICONS} an id names as whole words, in the id's order. The longer kind wins: a "wastewater
 * agglomeration" is a town, no treatment plant.
 */
function kindsIn(id: string): readonly string[] {
  const words = id.split('-');
  const found = Object.keys(THING_ICONS).flatMap((kind) => {
    const parts = kind.split('-');
    // As written too: "bus" is no plural.
    const at = words.findIndex((_, i) =>
      parts.every((part, j) => {
        const word = words[i + j];
        return word !== undefined && (word === part || singular(word) === part);
      }),
    );
    return at < 0 ? [] : [{ kind, at, end: at + parts.length }];
  });
  return found
    .filter(
      (f) => !found.some((o) => o.at <= f.at && o.end >= f.end && o.end - o.at > f.end - f.at),
    )
    .sort((a, b) => a.at - b.at)
    .map(({ kind }) => kind);
}

/** What draws a layer's features: one icon, or one per value of its category property. */
export type FeatureIcons =
  | IconName
  | {
      readonly property: string;
      readonly icons: Readonly<Record<string, IconName>>;
      /** For a value without an icon of its own; null: drawn as a plain point. */
      readonly fallback: IconName | null;
    };

/** Why an icon was picked: the catalog names it, a word of the tables does, the category's stands in, or there is none. */
export type IconReason = 'declared' | 'word' | 'category' | 'none';

export interface IconMatch {
  /** Null: a plain point on the map. */
  readonly icon: IconName | null;
  readonly reason: IconReason;
  /** The table's word that decided. */
  readonly word?: string;
  /** The word is the dataset's: the indicator's own id names nothing ("km in use" of a road programme). */
  readonly ofDataset?: true;
  /** An icon the catalog names and this build does not have. */
  readonly unknown?: string;
}

export interface OverlayIconMatches {
  /** For the layer's features as a whole. */
  readonly whole: IconMatch;
  /** For each value of its category property. */
  readonly values: readonly (IconMatch & { readonly value: string })[];
  /** For the layer in lists and headings ({@link overlayIcon}). */
  readonly list: IconMatch & { readonly icon: IconName };
}

/** The icon the catalog names, else the one the table has for `word`; reason `none` when neither says one. */
function matchOf(name: string | undefined, word: string | undefined): IconMatch {
  if (name !== undefined && isIconName(name)) {
    return { icon: name, reason: 'declared' };
  }
  const unknown = name === undefined ? {} : { unknown: name };
  const icon = thingIcon(word);
  return icon ? { icon, reason: 'word', word, ...unknown } : { icon, reason: 'none', ...unknown };
}

/**
 * The catalog's own icons win; else the one kind of thing the layer's id names, and its categories' values. An id that
 * names two things ("fuel and parking") says neither, so only its categories count.
 */
function featureMatches(
  info: Pick<OverlayInfo, 'id' | 'style'>,
): Pick<OverlayIconMatches, 'whole' | 'values'> & { readonly first: IconMatch | undefined } {
  const { colorBy, categories, icon } = info.style;
  const kinds = kindsIn(info.id);
  const one = new Set(kinds.map((k) => THING_ICONS[k])).size === 1;
  const whole = matchOf(icon, one ? kinds[0] : undefined);
  const own = (colorBy ? (categories ?? []) : []).map((c) => ({
    value: c.value,
    ...matchOf(c.icon, c.value),
  }));
  return {
    whole,
    values: own.map((m) =>
      m.icon ? m : { ...whole, value: m.value, ...(m.unknown ? { unknown: m.unknown } : {}) },
    ),
    first: [whole, ...own, matchOf(undefined, kinds[0])].find((m) => m.icon !== null),
  };
}

/**
 * Every icon of a layer with the reason for it. {@link overlayFeatureIcons} and {@link overlayIcon} read the same matches,
 * so what is explained is what is drawn.
 */
export function explainOverlay(
  info: Pick<OverlayInfo, 'id' | 'style' | 'category'>,
): OverlayIconMatches {
  const { whole, values, first } = featureMatches(info);
  return {
    whole,
    values,
    list: first?.icon
      ? { icon: first.icon, reason: first.reason, ...(first.word ? { word: first.word } : {}) }
      : { icon: categoryIcon(info.category), reason: 'category' },
  };
}

/** What a layer's features are pictures of; null when nothing says it (they stay plain points). */
export function overlayFeatureIcons(info: Pick<OverlayInfo, 'id' | 'style'>): FeatureIcons | null {
  const { whole, values } = featureMatches(info);
  const { colorBy } = info.style;
  return colorBy && values.some((v) => v.icon !== whole.icon)
    ? {
        property: colorBy,
        icons: Object.fromEntries(values.flatMap((v) => (v.icon ? [[v.value, v.icon]] : []))),
        fallback: whole.icon,
      }
    : whole.icon;
}

/**
 * The icon that stands for a whole layer in lists and headings: its things' icon; the first of them when they differ
 * (fuel of "fuel and charging": the name beside it says the rest); else its category's.
 */
export function overlayIcon(info: Pick<OverlayInfo, 'id' | 'style' | 'category'>): IconName {
  return explainOverlay(info).list.icon;
}

/** The icon of one feature of a layer, from the value of its category property; null: a plain point. */
export function featureIcon(
  icons: FeatureIcons | null,
  properties: Readonly<Record<string, unknown>>,
): IconName | null {
  if (icons === null || typeof icons === 'string') {
    return icons;
  }
  const value = properties[icons.property];
  return typeof value === 'string' && Object.hasOwn(icons.icons, value)
    ? icons.icons[value]
    : icons.fallback;
}
