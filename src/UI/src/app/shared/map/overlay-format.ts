import { OverlayInfo, OverlayProperty, OverlayValue } from '../../interfaces/catalog';
import {
  CATEGORICAL,
  CHART_INK,
  NATURE_GREENS,
  ratingArm,
  SEQUENTIAL,
} from '../../core/theme/palette';
import { formatNumber, formatUtcDate, formatValue } from '../../core/i18n/format';
import { FeatureIcons, overlayFeatureIcons } from '../indicators/thing-icons';

/** Text for a missing overlay value; the overlay's notes say why values can be missing. */
export const NOT_AVAILABLE = $localize`:A map feature's property without a value@@maps.overlayFormat.notAvailable:Not available`;

/**
 * The plain words of the short English codes the layers publish as text (a lake's regime, a detection's confidence, a
 * hospital's emergency tag), in the site's language. A code that is not here is shown as published.
 */
const VALUE_WORDS: Readonly<Partial<Record<string, string>>> = {
  yes: $localize`:Value of a map feature's property@@maps.overlayValue.yes:yes`,
  no: $localize`:Value of a map feature's property@@maps.overlayValue.no:no`,
  Permanent: $localize`:A lake that always has water, or a dam's reservoir that is always filled@@maps.overlayValue.permanent:always has water`,
  'Non-permanent': $localize`:A dam's reservoir that is filled only at times@@maps.overlayValue.nonPermanent:has water only at times`,
  Ephemeral: $localize`:A lake that dries out@@maps.overlayValue.ephemeral:dries out at times`,
  urban: $localize`:Surroundings of an air quality station@@maps.overlayValue.urban:urban`,
  suburban: $localize`:Surroundings of an air quality station@@maps.overlayValue.suburban:suburban`,
  rural: $localize`:Surroundings of an air quality station@@maps.overlayValue.rural:rural`,
  low: $localize`:How sure a satellite's fire detection is@@maps.overlayValue.low:low`,
  nominal: $localize`:How sure a satellite's fire detection is@@maps.overlayValue.nominal:medium`,
  high: $localize`:How sure a satellite's fire detection is@@maps.overlayValue.high:high`,
  day: $localize`:When a satellite saw a fire@@maps.overlayValue.day:by day`,
  night: $localize`:When a satellite saw a fire@@maps.overlayValue.night:by night`,
  planned: $localize`:State of a road's opening@@maps.overlayValue.planned:planned`,
  opened: $localize`:State of a road's opening@@maps.overlayValue.opened:opened`,
};

/**
 * One overlay property as text: numbers with their unit, dates in words (UTC, so a calendar date never shifts),
 * the category label for the colour property, links as they are.
 */
export function overlayValueText(
  overlay: OverlayInfo,
  property: OverlayProperty,
  value: OverlayValue | undefined,
): string {
  if (isEmpty(value)) {
    return NOT_AVAILABLE;
  }
  switch (property.kind) {
    case 'number':
      return typeof value === 'number'
        ? formatValue(value, property.unit ?? '', property.decimals ?? 0)
        : String(value);
    case 'date':
      return formatOverlayDate(String(value));
    case 'text':
      return property.id === overlay.style.colorBy
        ? (overlay.style.categories?.find((c) => c.value === value)?.label ?? String(value))
        : (VALUE_WORDS[String(value)] ?? String(value));
    default:
      return String(value);
  }
}

/** One class of a numeric property: "11.8 – 18.2 µg/m³"; one value when both ends are the same. */
export function classRangeText(
  { unit = '', decimals = 0 }: OverlayProperty,
  from: number,
  to: number,
): string {
  return from === to
    ? formatValue(from, unit, decimals)
    : `${formatNumber(from, decimals)} – ${formatValue(to, unit, decimals)}`;
}

function isEmpty(value: OverlayValue | undefined): boolean {
  return value === null || value === undefined || value === '';
}

/**
 * The properties a feature's card lists: all of them, except a group (one pollutant of a station) whose
 * properties all lack a value for this feature. Ungrouped properties stay, shown as "Not available" if empty.
 */
export function cardProperties(
  overlay: OverlayInfo,
  properties: Readonly<Record<string, OverlayValue>>,
): OverlayProperty[] {
  const filled = new Set(
    overlay.properties
      .filter((p) => p.group !== undefined && !isEmpty(properties[p.id]))
      .map((p) => p.group),
  );
  return overlay.properties.filter((p) => p.group === undefined || filled.has(p.group));
}

/** "2008-01-01" → "1 Jan 2008"; "1977-03-04T19:21:54Z" → "4 Mar 1977, 19:21 UTC" (`formatUtcDate`). */
export function formatOverlayDate(text: string): string {
  return formatUtcDate(text);
}

/** Point radius range in pixels for overlays sized by a value. */
export const POINT_RADIUS: readonly [number, number] = [3, 13];

/** Radius of a point without a value when its overlay is coloured by one (the others are 6 px). */
export const MISSING_POINT_RADIUS = 3;

/** Radius of a point sized by `value` over `domain`, as the map draws it (clamped to the range). */
export function pointRadius(value: number, domain: readonly [number, number]): number {
  const [min, max] = domain;
  const t = max === min ? 0 : Math.min(Math.max((value - min) / (max - min), 0), 1);
  return POINT_RADIUS[0] + t * (POINT_RADIUS[1] - POINT_RADIUS[0]);
}

export interface OverlayLegendEntry {
  readonly label: string;
  readonly color: string;
  /** Set for ranked categories: a warning icon says the colour means "worse", not just "different". */
  readonly icon?: 'warning';
}

/** Colour used for features whose category is missing or not listed. */
export const OTHER_COLOR = CHART_INK.secondary;

/** Category values that say the source does not tell the kind: no kind of their own, so no colour of their own. */
const NOT_KNOWN: ReadonlySet<string> = new Set(['not-stated', 'unknown']);

/** Severity 1…3 of ranked categories on the red side of the rating scale: light red, red, dark red. */
const SEVERITY = ratingArm('worse', 3);

/**
 * Colours of an overlay. Categories take the categorical slots in their published order (colour follows the
 * category, never its rank); a layer with `hue: "green"` (nature) takes greens instead. Overlays without categories
 * take one colour each from the end of the palette, in catalog order, so two such layers on at once never share a
 * colour (a green one takes its first green).
 */
export function overlayColors(
  overlay: OverlayInfo,
  overlays: readonly OverlayInfo[],
): { readonly single: string | null; readonly categories: readonly OverlayLegendEntry[] } {
  const categories = overlay.style.colorBy ? (overlay.style.categories ?? []) : [];
  if (categories.length > 0 && categories.every((c) => c.severity !== undefined)) {
    // Ranked categories (ADR-0015): light → dark on the "worse" arm, more severe = darker.
    return {
      single: null,
      categories: categories.map((c) => ({
        label: c.label,
        color: SEVERITY[Math.min(Math.max((c.severity ?? 1) - 1, 0), SEVERITY.length - 1)],
        icon: 'warning',
      })),
    };
  }
  if (categories.length > 0 && overlay.style.ordered) {
    // Ordered classes (ADR-0022): yellow (low) → dark green (high), spread over the ramp.
    const last = Math.max(categories.length - 1, 1);
    return {
      single: null,
      categories: categories.map((c, i) => ({
        label: c.label,
        color: SEQUENTIAL[Math.round((i / last) * (SEQUENTIAL.length - 1))],
      })),
    };
  }
  const slots: readonly string[] = overlay.style.hue === 'green' ? NATURE_GREENS : CATEGORICAL;
  if (categories.length > 0) {
    return {
      single: null,
      categories: categories.map((c, i) => ({
        label: c.label,
        color: NOT_KNOWN.has(c.value) ? OTHER_COLOR : (slots[i] ?? OTHER_COLOR),
      })),
    };
  }
  if (overlay.style.hue === 'green') {
    return { single: NATURE_GREENS[1], categories: [] };
  }
  const plain = overlays.filter((o) => !o.style.colorBy || !o.style.categories?.length);
  const slot = CATEGORICAL.length - 1 - plain.findIndex((o) => o.id === overlay.id);
  return { single: CATEGORICAL[slot] ?? OTHER_COLOR, categories: [] };
}

/**
 * The icons the map draws for a layer. On lines only those that tell its categories apart (a road being built): one
 * icon repeated along every river would say no more than the line does.
 */
export function drawnIcons(
  info: Pick<OverlayInfo, 'id' | 'geometry' | 'style' | 'category'>,
): FeatureIcons | null {
  const icons = info.geometry === 'polygon' ? null : overlayFeatureIcons(info);
  if (info.geometry !== 'line' || icons === null) {
    return icons;
  }
  if (typeof icons === 'string') {
    return null;
  }
  const own = Object.entries(icons.icons).filter(([, name]) => name !== icons.fallback);
  return own.length > 0
    ? { property: icons.property, icons: Object.fromEntries(own), fallback: null }
    : null;
}
