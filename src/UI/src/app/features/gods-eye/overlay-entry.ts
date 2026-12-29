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
  drawnIcons,
  OTHER_COLOR,
  OverlayLegendEntry,
  overlayColors,
  overlayValueText,
  pointRadius,
} from '../../shared/map/overlay-format';
import {
  drawsFile,
  overlayYear,
  overlayYears,
  YearFilter,
  yearFilter,
} from '../../shared/map/overlay-time';
import { drawnCount, hiddenKinds, kindCounts, NO_KIND } from '../../shared/map/overlay-kinds';
import { SEQUENTIAL } from '../../core/theme/palette';
import { featureName } from '../../core/data/catalog-text';
import { lowerFirst } from '../../core/i18n/text';
import { iconZoomFor } from '../../shared/map/choropleth-map/feature-style';
import { BAND_STYLE, bandOf, shownBand, bandRangeText } from '../../shared/map/value-bands';
import {
  MapFeatureLayer,
  MapTileSource,
} from '../../shared/map/choropleth-map/choropleth-map.component';

/** Properties shown in a feature's hover tooltip (the card shows all of them). */
const TOOLTIP_PROPERTIES = 3;
const NO_KIND_LABEL = $localize`:Legend entry of a map layer for the features whose category the source does not give@@overlayKinds.none:Not stated`;

/** Said while an overlay's file loads, in the layer panel and the table. */
export function loadingOverlay(title: string): string {
  return $localize`:Shown while an overlay's file loads@@godsEye.overlay.loading:Loading ${title}:overlay:…`;
}

/** Said of an overlay whose file could not be loaded; the text of the layer panel's template, so its placeholder too. */
export function overlayNotLoaded(title: string): string {
  return $localize`:An overlay's file or tiles failed to load@@godsEye.overlay.failed:${title}:INTERPOLATION: could not be loaded.`;
}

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
  /** What the legend can switch off while the categories colour the layer (`legendKinds`). */
  readonly kinds: readonly OverlayKind[];
  /** The kinds switched off now (`overlay-kinds.ts`); none while a measure colours the layer. */
  readonly hidden: readonly string[];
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

/** One entry of a legend of categories. */
export interface OverlayKind extends OverlayLegendEntry {
  /** The category's value in the data; '' for the features without one. */
  readonly value: string;
  /** Its features in the year shown; absent when the browser does not have them (tiles, a file still loading). */
  readonly count?: number;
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
  /** The kinds switched off (`ohide=`), if any. */
  readonly hidden: readonly string[] | undefined;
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
  const kinds = measure ? [] : legendKinds(info, colors.categories, state, filter);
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
    kinds,
    hidden: hiddenIn(kinds, state, choices.hidden),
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
    yearCount: filter && typeof state === 'object' ? drawnCount(state, filter, undefined) : null,
  };
}

/**
 * The legend's entries: the layer's categories, then the features that have none. With the file loaded each has its
 * count in the year shown, and a kind no feature has is left out; not one of a tiled layer, whose file is one year of
 * several, nor one of another year: those stay, with 0.
 */
function legendKinds(
  info: OverlayInfo,
  categories: readonly OverlayLegendEntry[],
  state: OverlayState | undefined,
  year: YearFilter | undefined,
): OverlayKind[] {
  const values = info.style.categories ?? [];
  const property = info.style.colorBy;
  const kinds = categories.map((c, i) => ({ ...c, value: values[i].value }));
  if (kinds.length === 0 || !property || typeof state !== 'object') {
    return kinds;
  }
  const inFile = kindCounts(state, property);
  const inYear = year ? kindCounts(state, property, year) : inFile;
  return [
    ...kinds.filter((k) => inFile.has(k.value) || info.tiles),
    ...(inFile.has(NO_KIND) ? [{ value: NO_KIND, label: NO_KIND_LABEL, color: OTHER_COLOR }] : []),
  ].map((k) => ({ ...k, count: inYear.get(k.value) ?? 0 }));
}

/** The kinds asked to be hidden that the legend has; "no category" also where no file says whether there are any. */
function hiddenIn(
  kinds: readonly OverlayKind[],
  state: OverlayState | undefined,
  asked: readonly string[] = [],
): readonly string[] {
  return kinds.length === 0
    ? []
    : asked.filter(
        (value) =>
          kinds.some((k) => k.value === value) || (value === NO_KIND && typeof state !== 'object'),
      );
}

/** What to hide so that one kind is left: the legend's others, and features without a kind (tiles may hold some). */
export function allKindsBut(entry: OverlayEntry, value: string): readonly string[] {
  return [...new Set([...entry.kinds.map((k) => k.value), NO_KIND])].filter((v) => v !== value);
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
    name: info.title,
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
    ...(entry.hidden.length > 0 ? { hidden: entry.hidden } : {}),
    sizeBy:
      info.style.sizeBy && info.style.sizeDomain
        ? { property: info.style.sizeBy, domain: info.style.sizeDomain }
        : undefined,
    ...layerIcons(entry),
    // A layer under its own licence (ODbL, ADR-0018) links its attribution and licence; others name their sources.
    attribution: info.licence
      ? mapAttribution('', [info], sourcesOf)
      : sourcesOf(info.sourceIds)
          .map((s) => s.attribution)
          .join(' · '),
    nameOf: (properties) => featureName(info, properties),
    // A rated value says what it means, so the colour never carries it alone.
    describe: (properties) =>
      shown.map((p) => `${p.name}: ${propertyText(info, p, properties[p.id])}`),
  };
}

/**
 * The icons of a layer's features, and how close the map must be to show them: the fewer features are drawn (the year
 * and the kinds shown; a tiled layer's cannot be counted), the sooner. None when nothing names them.
 */
function layerIcons(entry: OverlayEntry): Pick<MapFeatureLayer, 'icon' | 'iconZoom'> {
  const { info, state, year, hidden } = entry;
  const icon = drawnIcons(info);
  if (!icon) {
    return {};
  }
  const count =
    typeof state === 'object'
      ? drawnCount(state, yearFilter(info, year), hiddenKinds(info, hidden))
      : info.featureCount;
  return { icon, iconZoom: iconZoomFor(count) };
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
