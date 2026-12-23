import { IconName } from '../../core/config/icons.constants';
import {
  OverlayCollection,
  OverlayFeature,
  OverlayInfo,
  OverlayProperty,
  SourceInfo,
} from '../../interfaces/catalog';
import { mapAttribution } from '../../shared/map/attribution';
import { ColorScale, quantileScale } from '../../shared/colour/color-scale';
import {
  OTHER_COLOR,
  OverlayLegendEntry,
  overlayColors,
  overlayValueText,
  pointRadius,
} from '../../shared/map/overlay-format';
import {
  drawsFile,
  inYear,
  overlayYear,
  overlayYears,
  yearFilter,
} from '../../shared/map/overlay-time';
import { SEQUENTIAL } from '../../core/theme/palette';
import { lowerFirst } from '../../core/i18n/text';
import { BAND_STYLE, bandOf, shownBand, bandRangeText } from '../../shared/map/value-bands';
import {
  MapFeatureLayer,
  MapTileSource,
} from '../../shared/map/choropleth-map/choropleth-map.component';

/** Properties shown in a feature's hover tooltip (the card shows all of them). */
const TOOLTIP_PROPERTIES = 3;

/** An overlay's file: loaded, loading or failed. */
export type OverlayState = OverlayCollection | 'loading' | 'failed';

/** One overlay as the layer panel shows it. */
export interface OverlayEntry {
  readonly info: OverlayInfo;
  readonly active: boolean;
  /** The file the layer is drawn from; from tiles only `failed` (they could not be read) or undefined. */
  readonly state: OverlayState | undefined;
  /** Drawn from vector tiles, whose features the app does not have: not counted, listed or searched. */
  readonly fromTiles: boolean;
  readonly color: string | null;
  readonly categories: readonly OverlayLegendEntry[];
  /** Sample sizes for overlays sized by a value. */
  readonly sizes: readonly { readonly label: string; readonly diameter: number }[];
  /** Numeric properties the overlay can be coloured by, and the one chosen (null: its categories). */
  readonly measures: readonly OverlayProperty[];
  readonly measure: OverlayProperty | null;
  /**
   * Rated bands of the chosen measure (when it declares them), else quantile classes over the loaded features;
   * and how many features have no value.
   */
  readonly measureBands: readonly MeasureBand[] | null;
  readonly measureScale: ColorScale | null;
  readonly measureMissing: number;
  readonly measureCount: number;
  /** An overlay by year (ADR-0045): its years (latest first) and the one shown; none otherwise. */
  readonly years: readonly string[];
  readonly year: string | null;
  /** Features of the year shown, when the file is loaded (a tiled layer's are not). */
  readonly yearCount: number | null;
}

/** One rated band of a measure in the legend: "Meets the 2030 EU limit · Up to 20 µg/m³ (12)". */
export interface MeasureBand {
  readonly label: string;
  readonly range: string;
  readonly color: string;
  readonly icon: IconName;
  readonly count: number;
}

/** What an overlay entry is built from besides the overlay: the page's choices and the files loaded. */
export interface OverlayChoices {
  readonly all: readonly OverlayInfo[];
  readonly active: boolean;
  /** The overlay's GeoJSON, once it was wanted. */
  readonly file: OverlayState | undefined;
  /** Its tiles could not be read. */
  readonly tilesFailed: boolean;
  /** The measure chosen for this overlay (`measures=`), if any. */
  readonly measureId: string | undefined;
  /** The year asked for (`otime=`), if any. */
  readonly yearAsked: string | undefined;
}

/**
 * Builds a value per overlay id and gives the same one again while its inputs are the same (by identity), so switching
 * one overlay leaves the others' entries and map layers as they were.
 */
export function keptById<T>(): (id: string, inputs: readonly unknown[], build: () => T) => T {
  const kept = new Map<string, { readonly inputs: readonly unknown[]; readonly value: T }>();
  return (id, inputs, build) => {
    const last = kept.get(id);
    if (last && inputs.every((input, i) => input === last.inputs[i])) {
      return last.value;
    }
    const value = build();
    kept.set(id, { inputs, value });
    return value;
  };
}

/** An overlay as the layer panel shows it: its colours, sizes, measure classes and year. */
export function overlayEntry(info: OverlayInfo, choices: OverlayChoices): OverlayEntry {
  const years = overlayYears(info);
  const year = overlayYear(years, choices.yearAsked);
  // A tiled layer whose file could not be loaded is drawn from its tiles, which hold every period.
  const fromTiles = !drawsFile(info, year) || (!!info.tiles && choices.file === 'failed');
  const state = fromTiles ? (choices.tilesFailed ? 'failed' : undefined) : choices.file;
  const filter = yearFilter(info, year);
  const measures = (info.style.measures ?? [])
    .map((id) => info.properties.find((p) => p.id === id))
    .filter((p): p is OverlayProperty => p?.kind === 'number');
  const measure = measures.find((p) => p.id === choices.measureId) ?? null;
  const values =
    measure && typeof state === 'object' ? state.features.map((f) => f.properties[measure.id]) : [];
  const numbers = values.filter((v): v is number => typeof v === 'number');
  const colors = overlayColors(info, choices.all);
  const domain = info.style.sizeDomain;
  const sizes =
    info.style.sizeBy && domain
      ? sampleValues(domain).map((v) => ({
          label: overlayValueText(
            info,
            info.properties.find((p) => p.id === info.style.sizeBy) ?? {
              id: '',
              name: '',
              kind: 'number',
            },
            v,
          ),
          diameter: 2 * pointRadius(v, domain),
        }))
      : [];
  return {
    info,
    active: choices.active,
    state,
    fromTiles,
    color: colors.single,
    categories: colors.categories,
    sizes,
    measures,
    measure,
    measureBands:
      measure?.bands && typeof state === 'object'
        ? measure.bands.map((band, i) => ({
            label: band.label,
            range: bandRangeText(measure, i),
            color: BAND_STYLE[band.rating].color,
            icon: BAND_STYLE[band.rating].icon,
            count: numbers.filter((n) => bandOf(measure.bands!, n) === band).length,
          }))
        : null,
    measureScale:
      measure && !measure.bands && typeof state === 'object'
        ? quantileScale(numbers, SEQUENTIAL.length, SEQUENTIAL)
        : null,
    measureMissing: values.length - numbers.length,
    measureCount: numbers.length,
    years,
    year,
    yearCount:
      filter && typeof state === 'object'
        ? state.features.filter((f) => inYear(f, filter)).length
        : null,
  };
}

/** An active overlay as the map draws it: colours by measure, bands or categories, sizes, the year, the tooltip. */
export function overlayFeatureLayer(
  entry: OverlayEntry,
  data: OverlayCollection | MapTileSource,
  sourcesOf: (ids: readonly string[]) => readonly SourceInfo[],
): MapFeatureLayer {
  const info = entry.info;
  const colorBy = info.style.colorBy;
  const measure = entry.measure;
  const scale = entry.measureScale;
  const shown = shownProperties(entry);
  return {
    id: info.id,
    kind: info.geometry,
    data,
    color: measure?.bands
      ? {
          property: measure.id,
          bands: measure.bands.map((b) => ({
            upTo: b.upTo ?? null,
            color: BAND_STYLE[b.rating].color,
            radius: BAND_STYLE[b.rating].radius,
            rank: BAND_STYLE[b.rating].rank,
          })),
          fallback: OTHER_COLOR,
        }
      : measure && scale
        ? {
            property: measure.id,
            breaks: scale.classes.slice(1).map((c) => c.from),
            colors: scale.classes.map((c) => c.color),
            fallback: OTHER_COLOR,
          }
        : colorBy && entry.categories.length > 0
          ? {
              property: colorBy,
              colors: Object.fromEntries(
                (info.style.categories ?? []).map((c, i) => [c.value, entry.categories[i].color]),
              ),
              fallback: OTHER_COLOR,
            }
          : (entry.color ?? OTHER_COLOR),
    solid: info.geometry === 'polygon' && info.style.ordered === true,
    filter: yearFilter(info, entry.year),
    sizeBy:
      info.style.sizeBy && info.style.sizeDomain
        ? { property: info.style.sizeBy, domain: info.style.sizeDomain }
        : undefined,
    // A layer under its own licence (ODbL, ADR-0018) links its attribution and licence; others name their sources.
    attribution: info.licence
      ? mapAttribution('', [info], sourcesOf)
      : sourcesOf(info.sourceIds)
          .map((s) => s.attribution)
          .join(' · '),
    // A rated value says what it means, so the colour never carries it alone.
    describe: (properties) =>
      shown.map((p) => `${p.name}: ${propertyText(info, p, properties[p.id])}`),
  };
}

/** Properties an overlay's tooltips (and its table) show: the chosen measure first, then the first other ones. */
export function shownProperties(entry: OverlayEntry): OverlayProperty[] {
  const measure = entry.measure;
  return [
    ...(measure ? [measure] : []),
    ...entry.info.properties
      .filter((p) => p.kind !== 'url' && p.id !== measure?.id)
      .slice(0, TOOLTIP_PROPERTIES),
  ];
}

/** A property's value as text; a rated value says what it means, so the colour never carries it alone. */
export function propertyText(
  info: OverlayInfo,
  property: OverlayProperty,
  value: OverlayFeature['properties'][string],
): string {
  const text = overlayValueText(info, property, value);
  const band = typeof value === 'number' ? shownBand(property, value) : null;
  return band ? `${text} (${lowerFirst(band.label)})` : text;
}

/** Three round values across a size domain for the size legend (e.g. 2.5–8 → 3, 5, 7). */
function sampleValues(domain: readonly [number, number]): number[] {
  const [min, max] = domain;
  const values = [min + (max - min) * 0.1, (min + max) / 2, max - (max - min) * 0.1].map((v) =>
    Math.round(v),
  );
  return [...new Set(values)];
}
