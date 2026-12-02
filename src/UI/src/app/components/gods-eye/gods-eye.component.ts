import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { catchError, forkJoin, map, of } from 'rxjs';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { CatalogStore, IndicatorOption } from '../../services/catalog-store.service';
import { LocatrixDataSource } from '../../services/data-source.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { valueOf } from '../../utils/resource-value';
import { ObservationIndex } from '../../utils/observation-index';
import { bivariateClasses } from '../../utils/bivariate';
import { placeProfile } from '../../utils/place-profile';
import {
  DatasetInfo,
  OverlayCollection,
  OverlayInfo,
  OverlayProperty,
  parseIndicatorKey,
} from '../../interfaces/catalog';
import { BoundaryCollection, GeoEntity, GeoLevel } from '../../interfaces/geography';
import {
  ChoroplethMapComponent,
  FitPadding,
  MapFeatureLayer,
  MapFeatureRef,
  MapTileSource,
  MapOverlay,
  MapView,
} from '../choropleth-map/choropleth-map.component';
import { BivariateLegendComponent } from '../bivariate-legend/bivariate-legend.component';
import { MapLegendComponent } from '../map-legend/map-legend.component';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../../constants/icons.constants';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { ColorScale, indicatorScale, quantileScale } from '../../utils/color-scale';
import { BIVARIATE, CHART_INK, SEQUENTIAL_ORANGE } from '../../utils/palette';
import { formatNumber, formatPeriod, formatValue, unitLabel } from '../../utils/format';
import {
  OTHER_COLOR,
  OverlayLegendEntry,
  overlayColors,
  overlayValueText,
  pointRadius,
} from '../../utils/overlay-format';
import { featureBounds } from '../../utils/geometry';
import { BAND_STYLE, bandOf, bandRangeText } from '../../utils/value-bands';
import { fold, lowerFirst } from '../../utils/text';
import {
  DEFAULT_OPACITY,
  formatFeatureRef,
  formatMeasureRefs,
  formatView,
  NO_LAYER,
  parseFeatureRef,
  parseMeasureRefs,
  parseOpacity,
  parseView,
} from './map-url-state';
import { OverlayFeatureCardComponent } from '../overlay-feature-card/overlay-feature-card.component';
import {
  DossierGroup,
  DossierPlace,
  PlaceDossierComponent,
} from '../place-dossier/place-dossier.component';

const NARROW_QUERY = '(max-width: 960px)';
/** From this zoom on, the map shows the finer boundary level (municipalities) when there is one. */
export const DETAIL_ZOOM = 8;
const MAX_SUGGESTIONS = 30;
const DARK_LINE = '#3c4043';
/** Properties shown in a feature's hover tooltip (the card shows all of them). */
const TOOLTIP_PROPERTIES = 3;

type OverlayState = OverlayCollection | 'loading' | 'failed';

/** One overlay as the layer panel shows it. */
interface OverlayEntry {
  readonly info: OverlayInfo;
  readonly active: boolean;
  readonly state: OverlayState | undefined;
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
}

/** One rated band of a measure in the legend: "Meets the 2030 EU limit · Up to 20 µg/m³ (12)". */
interface MeasureBand {
  readonly label: string;
  readonly range: string;
  readonly color: string;
  readonly icon: IconName;
  readonly count: number;
}

interface LayerGroup {
  readonly label: string;
  readonly items: readonly { readonly label: string; readonly value: string }[];
}

/**
 * God's Eye (Documentation/Research/05-gods-eye.md): one zoomable OpenStreetMap-based map with every published indicator as
 * a switchable fill layer, and a dossier with everything the datasets say about the selected place. Boundary levels,
 * layers and sources come from the catalog and the basemaps from APP_CONFIG; the whole state lives in the URL.
 *
 * With two boundary levels (counties and municipalities), the map fills the coarse level when zoomed out and the
 * fine level from {@link DETAIL_ZOOM}, if the layer's dataset is published at that level; the other level is drawn
 * as outlines on top. The fine boundaries are only downloaded once they are needed.
 */
@Component({
  selector: 'lx-gods-eye-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BivariateLegendComponent,
    MatAutocompleteModule,
    MatButton,
    MatIconButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInput,
    MatSelectModule,
    MatSlideToggle,
    MatSliderModule,
    ChoroplethMapComponent,
    IconComponent,
    MapLegendComponent,
    OverlayFeatureCardComponent,
    PlaceDossierComponent,
    SourceAttributionComponent,
    StatusTagComponent,
    ViewStateComponent,
  ],
  templateUrl: './gods-eye.component.html',
  styleUrl: './gods-eye.component.scss',
})
export class GodsEyeComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly basemaps = inject(APP_CONFIG).basemaps;

  /** Query params (router input binding), see map-url-state.ts. */
  readonly layer = input<string>();
  readonly period = input<string>();
  readonly place = input<string>();
  readonly basemap = input<string>();
  readonly borders = input<string>();
  readonly opacity = input<string>();
  readonly view = input<string>();
  /** Comma-separated overlay ids. */
  readonly overlays = input<string>();
  /** Second indicator of a bivariate map ("<dataset>/<indicator>"). */
  readonly compare = input<string>();
  /** "<overlay id>/<feature id>" of the selected point. */
  readonly feature = input<string>();
  /** Overlays coloured by a value instead of their categories: "<overlay id>:<property id>", comma-separated. */
  readonly measures = input<string>();

  private readonly map = viewChild(ChoroplethMapComponent);
  private readonly narrow =
    typeof window !== 'undefined' && !!window.matchMedia?.(NARROW_QUERY).matches;

  protected readonly panelOpen = signal(!this.narrow);
  protected readonly percent = (value: number): string => `${Math.round(value * 100)}%`;

  // ── Boundary levels and zoom ─────────────────────────────────────────────
  private readonly boundaryLevels = computed<GeoLevel[]>(
    () =>
      this.catalog
        .country()
        ?.levels.filter((l) => l.hasBoundaries)
        .map((l) => l.id) ?? [],
  );
  /** Level filled when zoomed out (counties). */
  protected readonly coarseLevel = computed<GeoLevel | null>(
    () => this.boundaryLevels()[0] ?? null,
  );
  /** Level filled when zoomed in (municipalities), if the catalog publishes its boundaries. */
  protected readonly fineLevel = computed<GeoLevel | null>(() => this.boundaryLevels()[1] ?? null);

  protected readonly initialView = computed(() => parseView(this.view()));
  private readonly currentView = signal<MapView | null>(null);
  private readonly zoom = computed(() => (this.currentView() ?? this.initialView())?.zoom ?? 0);
  protected readonly detailed = computed(() => !!this.fineLevel() && this.zoom() >= DETAIL_ZOOM);

  protected readonly countryName = computed(
    () => this.geography.country()?.name ?? this.geography.countryCode,
  );

  // ── Fill layer ────────────────────────────────────────────────────────────
  private readonly layerOptions = computed<IndicatorOption[]>(() => {
    const levels = this.boundaryLevels();
    return this.catalog
      .indicatorOptions()
      .filter((o) => o.dataset.geoLevels.some((l) => levels.includes(l)));
  });

  /** Indicators grouped by dataset; datasets published at the fine level say so in their label. */
  protected readonly indicatorGroups = computed<LayerGroup[]>(() => {
    const fine = this.fineLevel();
    const groups = new Map<string, { label: string; items: { label: string; value: string }[] }>();
    for (const o of this.layerOptions()) {
      const finer =
        fine && o.dataset.geoLevels.includes(fine) ? ` · by ${this.levelName(fine)}` : '';
      const group = groups.get(o.dataset.id) ?? { label: o.dataset.title + finer, items: [] };
      group.items.push({ label: o.indicator.name, value: o.key });
      groups.set(o.dataset.id, group);
    }
    return [...groups.values()];
  });

  /** Indicator on the map, or null for the basemap only. Defaults to the first published indicator. */
  protected readonly layerKey = linkedSignal<string | null>(() => {
    const requested = this.layer();
    if (requested === NO_LAYER) {
      return null;
    }
    const keys = this.layerOptions().map((o) => o.key);
    return requested && keys.includes(requested) ? requested : (keys[0] ?? null);
  });
  protected readonly layerSelectValue = computed(() => this.layerKey() ?? NO_LAYER);

  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.layerKey() ?? '')),
  );

  /** Level the current layer should be drawn at, given the zoom and the levels its dataset is published at. */
  private readonly wantedFillLevel = computed<GeoLevel | null>(() => {
    const coarse = this.coarseLevel();
    const fine = this.fineLevel();
    const dataset = this.option()?.dataset;
    if (!dataset) {
      return this.detailed() ? fine : coarse;
    }
    const hasFine = !!fine && dataset.geoLevels.includes(fine);
    const hasCoarse = !!coarse && dataset.geoLevels.includes(coarse);
    return (this.detailed() && hasFine) || !hasCoarse ? fine : coarse;
  });

  /** Set once the fine boundaries are needed; they are large, so they are not fetched before that. */
  private readonly fineWanted = signal(false);

  private readonly coarseBoundaries = rxResource({
    params: () => this.coarseLevel() ?? undefined,
    stream: ({ params }) => this.geography.boundaries(params),
  });
  private readonly fineBoundaries = rxResource({
    params: () => (this.fineWanted() ? (this.fineLevel() ?? undefined) : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  private readonly fineCollection = computed(() => valueOf(this.fineBoundaries));
  protected readonly fineLoading = this.fineBoundaries.isLoading;
  protected readonly fineFailed = computed(() => !!this.fineBoundaries.error());
  protected readonly boundaryError = computed(() => !!this.coarseBoundaries.error());

  /** Level actually filled: the wanted one, or the coarse one while the fine boundaries load (or failed). */
  protected readonly fillLevel = computed<GeoLevel | null>(() => {
    const wanted = this.wantedFillLevel();
    return wanted && wanted === this.fineLevel() && !this.fineCollection()
      ? this.coarseLevel()
      : wanted;
  });
  protected readonly fillCollection = computed<BoundaryCollection | undefined>(() =>
    this.fillLevel() === this.coarseLevel()
      ? valueOf(this.coarseBoundaries)
      : this.fineCollection(),
  );
  private readonly fillIsFine = computed(
    () => !!this.fineLevel() && this.fillLevel() === this.fineLevel(),
  );

  /** County borders over a municipality fill; thin municipality outlines over a county fill when zoomed in. */
  protected readonly overlay = computed<MapOverlay | null>(() => {
    if (!this.showBorders()) {
      return null;
    }
    const coarse = valueOf(this.coarseBoundaries);
    const fine = this.fineCollection();
    if (this.fillIsFine() && coarse) {
      return {
        boundaries: coarse,
        color: DARK_LINE,
        width: 1.4,
        attribution: this.attributionFor(this.coarseLevel()),
      };
    }
    if (!this.fillIsFine() && this.detailed() && fine) {
      return {
        boundaries: fine,
        color: this.layerKey() ? '#ffffff' : DARK_LINE,
        width: 0.4,
        attribution: this.attributionFor(this.fineLevel()),
      };
    }
    return null;
  });

  protected readonly index = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.index(params),
  });

  private readonly fillPlaceIds = computed(() => {
    const level = this.fillLevel();
    return new Set(level ? this.geography.atLevel(level).map((p) => p.id) : []);
  });

  private readonly periods = computed(() => {
    const index = valueOf(this.index);
    const option = this.option();
    if (!index || !option || index.datasetId !== option.dataset.id) {
      return [];
    }
    return index.periods(option.indicator.id, this.fillPlaceIds()).slice().reverse();
  });
  protected readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ label: formatPeriod(p), value: p })),
  );

  /** The URL's period if the layer has it, else the previous choice if still valid, else the latest. */
  protected readonly selectedPeriod = linkedSignal<
    { periods: string[]; requested: string | undefined },
    string | undefined
  >({
    source: () => ({ periods: this.periods(), requested: this.period() }),
    computation: ({ periods, requested }, previous) => {
      if (requested && periods.includes(requested)) {
        return requested;
      }
      if (previous?.value && periods.includes(previous.value)) {
        return previous.value;
      }
      return periods[0];
    },
  });

  protected readonly values = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.selectedPeriod();
    return index && option && period && index.datasetId === option.dataset.id
      ? index.valuesAt(option.indicator.id, period, this.fillPlaceIds())
      : new Map();
  });
  /** The national value of the mapped indicator and period: the reference of better/worse colours (ADR-0015). */
  private readonly nationalValue = computed(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.selectedPeriod();
    return index && option && period && index.datasetId === option.dataset.id
      ? index.value(option.indicator.id, this.geography.countryCode, period)
      : undefined;
  });
  protected readonly scale = computed(() =>
    indicatorScale([...this.values().values()], this.option()?.indicator.direction, {
      value: this.nationalValue(),
      label: this.geography.country()?.name ?? this.geography.countryCode,
    }),
  );
  protected readonly formatFn = computed(() => {
    const option = this.option();
    return (v: number) =>
      formatValue(v, option?.indicator.unit ?? '', option?.indicator.decimals ?? 0);
  });
  protected readonly fillLevelName = computed(() => this.levelName(this.fillLevel()));
  protected readonly legendTitle = computed(() => {
    const o = this.option();
    return o
      ? `${o.indicator.name}, ${formatPeriod(this.selectedPeriod())}, by ${lowerFirst(this.fillLevelName())}`
      : '';
  });

  // ── Bivariate mode: a second indicator, both in thirds, on a 3 × 3 colour grid ──
  /** Indicators that can be compared with the layer (any other mapped indicator). */
  protected readonly compareGroups = computed<LayerGroup[]>(() => {
    const current = this.layerKey();
    const groups = new Map<string, { label: string; items: { label: string; value: string }[] }>();
    for (const o of this.layerOptions()) {
      if (o.key === current) {
        continue;
      }
      const group = groups.get(o.dataset.id) ?? { label: o.dataset.title, items: [] };
      group.items.push({ label: o.indicator.name, value: o.key });
      groups.set(o.dataset.id, group);
    }
    return [...groups.values()];
  });

  protected readonly compareKey = linkedSignal<string | null>(() => {
    const requested = this.compare();
    const keys = this.compareGroups().flatMap((g) => g.items.map((i) => i.value));
    return requested && keys.includes(requested) ? requested : null;
  });
  protected readonly compareOption = computed(() =>
    this.layerKey()
      ? this.catalog.indicatorOption(parseIndicatorKey(this.compareKey() ?? ''))
      : undefined,
  );
  protected readonly compareIndex = rxResource({
    params: () => this.compareOption()?.dataset.id,
    stream: ({ params }) => this.observations.index(params),
  });

  /** The layer's period when the second indicator has it, else its latest period at this level. */
  protected readonly comparePeriod = computed<string | undefined>(() => {
    const index = valueOf(this.compareIndex);
    const option = this.compareOption();
    if (!index || !option || index.datasetId !== option.dataset.id) {
      return undefined;
    }
    const periods = index.periods(option.indicator.id, this.fillPlaceIds());
    const wanted = this.selectedPeriod();
    return wanted && periods.includes(wanted) ? wanted : periods.at(-1);
  });
  private readonly compareValues = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.compareIndex);
    const option = this.compareOption();
    const period = this.comparePeriod();
    return index && option && period && index.datasetId === option.dataset.id
      ? index.valuesAt(option.indicator.id, period, this.fillPlaceIds())
      : new Map();
  });
  protected readonly compareFormat = computed(() => {
    const option = this.compareOption();
    return (v: number) =>
      formatValue(v, option?.indicator.unit ?? '', option?.indicator.decimals ?? 0);
  });

  protected readonly bivariate = computed(() => {
    if (!this.compareOption() || this.compareValues().size === 0 || this.values().size === 0) {
      return null;
    }
    return bivariateClasses(this.values(), this.compareValues());
  });
  /** Set when the second indicator has nothing to show at the level being filled. */
  protected readonly compareHint = computed<string | null>(() => {
    const option = this.compareOption();
    const level = this.fillLevel();
    if (!option || !level || this.compareIndex.isLoading()) {
      return null;
    }
    if (this.compareIndex.error()) {
      return `${option.indicator.name} could not be loaded.`;
    }
    return this.compareValues().size === 0
      ? `${option.indicator.name} has no values by ${this.levelNoun(level)}; the map shows the first indicator only.`
      : null;
  });

  protected readonly bivariateLabels = computed(() => {
    const x = this.option();
    const y = this.compareOption();
    return {
      x: x ? `${x.indicator.name} (${formatPeriod(this.selectedPeriod())})` : '',
      y: y ? `${y.indicator.name} (${formatPeriod(this.comparePeriod())})` : '',
    };
  });
  /** Legend headings carry the unit once; the class bounds are plain numbers. */
  protected readonly bivariateLegend = computed(() => {
    const x = this.option()?.indicator;
    const y = this.compareOption()?.indicator;
    const labels = this.bivariateLabels();
    const withUnit = (label: string, unit: string | undefined) =>
      unit ? `${label}, ${unitLabel(unit)}` : label;
    return {
      x: withUnit(labels.x, x?.unit),
      y: withUnit(labels.y, y?.unit),
      formatX: (v: number) => formatNumber(v, x?.decimals ?? 0),
      formatY: (v: number) => formatNumber(v, y?.decimals ?? 0),
    };
  });

  /** What the map colours: the layer's values, or bivariate cells (0–8) with a scale that maps them to colours. */
  protected readonly mapValues = computed<ReadonlyMap<string, number>>(
    () => this.bivariate()?.cells ?? this.values(),
  );
  protected readonly mapScale = computed<ColorScale>(() =>
    this.bivariate()
      ? {
          classes: [],
          noDataColor: CHART_INK.noData,
          colorFor: (cell) => (cell === undefined ? CHART_INK.noData : BIVARIATE[cell]),
        }
      : this.scale(),
  );
  protected readonly describePlace = computed<((id: string) => string[]) | null>(() => {
    if (!this.bivariate()) {
      return null;
    }
    const x = this.values();
    const y = this.compareValues();
    const labels = this.bivariateLabels();
    const fx = this.formatFn();
    const fy = this.compareFormat();
    const text = (v: number | undefined, f: (n: number) => string) =>
      v === undefined ? 'No data' : f(v);
    return (id: string) => [
      `${labels.x}: ${text(x.get(id), fx)}`,
      `${labels.y}: ${text(y.get(id), fy)}`,
    ];
  });

  /** Explains why the map shows the level it shows. */
  protected readonly levelHint = computed<string | null>(() => {
    const fine = this.fineLevel();
    const dataset = this.option()?.dataset;
    if (!fine) {
      return null;
    }
    const fineName = lowerFirst(this.levelName(fine));
    if (this.wantedFillLevel() === fine && !this.fineCollection()) {
      return this.fineFailed()
        ? `${this.levelName(fine)} boundaries could not be loaded; showing ${lowerFirst(this.fillLevelName())}.`
        : null;
    }
    if (dataset && !dataset.geoLevels.includes(fine) && this.detailed()) {
      return `This dataset is published by ${lowerFirst(this.fillLevelName())} only.`;
    }
    if (!this.detailed() && (!dataset || dataset.geoLevels.includes(fine))) {
      return `Zoom in to see each ${fineName}.`;
    }
    return null;
  });

  // ── Overlays and basemap ─────────────────────────────────────────────────
  protected readonly showBorders = linkedSignal(() => this.borders() !== '0');
  protected readonly fillOpacity = linkedSignal(() => parseOpacity(this.opacity()));
  protected readonly basemapId = linkedSignal<string | null>(() => {
    const requested = this.basemap();
    return this.basemaps.some((b) => b.id === requested)
      ? (requested ?? null)
      : (this.basemaps[0]?.id ?? null);
  });
  protected readonly basemapOption = computed(() =>
    this.basemaps.find((b) => b.id === this.basemapId()),
  );
  protected readonly basemapStyleUrl = computed(() => this.basemapOption()?.styleUrl ?? null);
  protected readonly mapOpacity = computed(() => (this.layerKey() ? this.fillOpacity() : 0));
  /** White borders separate coloured areas; with no fill they need ink to be visible on the basemap. */
  protected readonly outlineColor = computed(() => (this.layerKey() ? '#ffffff' : DARK_LINE));
  protected readonly outlineWidth = computed(() => (this.fillIsFine() ? 0.5 : 1));

  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);

  // ── Map overlays (stations, events, areas; ADR-0013) ─────────────────────
  protected readonly activeOverlayIds = linkedSignal<readonly string[]>(() => {
    const known = new Set(this.catalog.overlays().map((o) => o.id));
    const requested = (this.overlays() ?? '').split(',').filter((id) => known.has(id));
    return [...new Set(requested)];
  });
  /** Overlay files by id, fetched the first time an overlay is switched on. */
  private readonly overlayFiles = signal<ReadonlyMap<string, OverlayState>>(new Map());
  /** Overlay id → numeric property it is coloured by (only declared measures). */
  protected readonly overlayMeasures = linkedSignal<ReadonlyMap<string, string>>(() => {
    const declared = new Map(this.catalog.overlays().map((o) => [o.id, o.style.measures ?? []]));
    return new Map(
      [...parseMeasureRefs(this.measures())].filter(([overlay, property]) =>
        declared.get(overlay)?.includes(property),
      ),
    );
  });

  protected readonly overlayEntries = computed<OverlayEntry[]>(() => {
    const all = this.catalog.overlays();
    const active = this.activeOverlayIds();
    const files = this.overlayFiles();
    const chosen = this.overlayMeasures();
    return all.map((info) => {
      const state = files.get(info.id);
      const measures = (info.style.measures ?? [])
        .map((id) => info.properties.find((p) => p.id === id))
        .filter((p): p is OverlayProperty => p?.kind === 'number');
      const measure = measures.find((p) => p.id === chosen.get(info.id)) ?? null;
      const values =
        measure && typeof state === 'object'
          ? state.features.map((f) => f.properties[measure.id])
          : [];
      const numbers = values.filter((v): v is number => typeof v === 'number');
      const colors = overlayColors(info, all);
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
        active: active.includes(info.id),
        state,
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
            ? quantileScale(numbers, SEQUENTIAL_ORANGE.length, SEQUENTIAL_ORANGE)
            : null,
        measureMissing: values.length - numbers.length,
        measureCount: numbers.length,
      };
    });
  });

  /**
   * Active overlays drawn on the map: areas first, then points, each group in catalog order. A tiled overlay is drawn
   * from its PMTiles archive (ADR-0016) and its GeoJSON file is never downloaded.
   */
  protected readonly featureLayers = computed<MapFeatureLayer[]>(() =>
    this.overlayEntries()
      .filter(
        (e) => e.active && e.state !== 'failed' && (e.info.tiles || typeof e.state === 'object'),
      )
      .sort((a, b) => Number(a.info.geometry === 'point') - Number(b.info.geometry === 'point'))
      .map((e) =>
        this.featureLayer(
          e,
          e.info.tiles
            ? {
                url: new URL(this.dataSource.artifactUrl(e.info.tiles.path), document.baseURI).href,
                layer: e.info.tiles.layer,
              }
            : (e.state as OverlayCollection),
        ),
      ),
  );

  protected readonly selectedFeature = linkedSignal<MapFeatureRef | null>(() => {
    const ref = parseFeatureRef(this.feature());
    return ref && this.activeOverlayIds().includes(ref.layerId) ? ref : null;
  });
  protected readonly selectedFeatureCard = computed(() => {
    const ref = this.selectedFeature();
    const entry = this.overlayEntries().find((e) => e.info.id === ref?.layerId);
    const file = entry?.state;
    const feature =
      typeof file === 'object' ? file.features.find((f) => f.id === ref?.featureId) : undefined;
    return entry && feature
      ? { overlay: entry.info, feature, sources: this.catalog.sources(entry.info.sourceIds) }
      : null;
  });

  protected readonly sources = computed(() => {
    const sources = this.catalog.sources([
      ...new Set([
        ...(this.option()?.dataset.sourceIds ?? []),
        ...(this.compareOption()?.dataset.sourceIds ?? []),
      ]),
    ]);
    const levels = [this.fillLevel(), this.overlay() ? this.otherLevel(this.fillLevel()) : null];
    for (const level of levels) {
      const boundary = level ? this.catalog.boundarySource(level) : undefined;
      if (boundary && !sources.some((s) => s.id === boundary.id)) {
        sources.push(boundary);
      }
    }
    const overlaySources = this.catalog.sources(
      this.overlayEntries()
        .filter((e) => e.active)
        .flatMap((e) => e.info.sourceIds),
    );
    for (const source of overlaySources) {
      if (!sources.some((s) => s.id === source.id)) {
        sources.push(source);
      }
    }
    return sources;
  });
  protected readonly fillAttribution = computed(() => this.attributionFor(this.fillLevel()));

  // ── Search ────────────────────────────────────────────────────────────────
  protected readonly query = signal('');
  private readonly searchable = computed(() => {
    const levels = this.boundaryLevels();
    return this.geography
      .entities()
      .filter((e) => levels.includes(e.level))
      .map((e) => {
        const parent = e.level === this.fineLevel() ? this.geography.entity(e.parentId) : undefined;
        const detail = parent ? `${parent.name}` : this.levelName(e.level);
        return {
          id: e.id,
          name: e.name,
          detail,
          key: fold(e.name),
          coarse: e.level !== this.fineLevel(),
        };
      });
  });
  /** Places whose name starts with the query first (counties before municipalities), then other matches. */
  protected readonly suggestions = computed(() => {
    const q = fold(this.query().trim());
    if (!q) {
      return [];
    }
    const words = this.searchable().filter((s) => s.key.includes(q));
    const rank = (s: (typeof words)[number]) =>
      (s.key.startsWith(q) || s.key.includes(' ' + q) ? 0 : 2) + (s.coarse ? 0 : 1);
    return words
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ro'))
      .slice(0, MAX_SUGGESTIONS);
  });

  // ── Selected place and its dossier ────────────────────────────────────────
  protected readonly selectedId = linkedSignal<string | null>(() => {
    const entity = this.geography.entity(this.place());
    return entity && this.boundaryLevels().includes(entity.level) ? entity.id : null;
  });
  private readonly selectedEntity = computed(() => this.geography.entity(this.selectedId()));

  /** Place to move the camera to as soon as its boundary is available. */
  private readonly pendingFit = signal<string | null>(null);

  /** Datasets published at the selected place's level: everything that can describe it. */
  private readonly profileDatasets = computed<readonly DatasetInfo[]>(() => {
    const level = this.selectedEntity()?.level;
    return level ? this.catalog.datasets().filter((d) => d.geoLevels.includes(level)) : [];
  });

  /** Loads every dataset once a place is selected; a dataset that fails is reported, not dropped silently. */
  protected readonly profileIndexes = rxResource({
    params: () => (this.selectedId() ? this.profileDatasets().map((d) => d.id) : undefined),
    stream: ({ params }) =>
      forkJoin(
        params.map((id) =>
          this.observations.index(id).pipe(
            map((index): readonly [string, ObservationIndex | null] => [id, index]),
            catchError(() => of([id, null] as const)),
          ),
        ),
      ),
  });

  protected readonly dossierPlace = computed<DossierPlace | null>(() => {
    const entity = this.selectedEntity();
    if (!entity) {
      return null;
    }
    const parent =
      entity.level === this.fineLevel() ? this.geography.entity(entity.parentId) : undefined;
    return {
      id: entity.id,
      name: entity.name,
      level: entity.level,
      levelLabel: this.levelName(entity.level),
      facts: this.placeFacts(entity, parent),
      countryName: this.countryName(),
      parent: parent ? { id: parent.id, name: parent.name } : undefined,
    };
  });

  protected readonly dossierGroups = computed<DossierGroup[]>(() => {
    const entity = this.selectedEntity();
    const loaded = valueOf(this.profileIndexes) ?? [];
    if (!entity) {
      return [];
    }
    const indexes = new Map<string, ObservationIndex>();
    for (const [id, index] of loaded) {
      if (index) {
        indexes.set(id, index);
      }
    }
    const option = this.option();
    const period = this.selectedPeriod();
    return placeProfile({
      placeId: entity.id,
      peerIds: new Set(this.geography.atLevel(entity.level).map((e) => e.id)),
      countryId: this.geography.countryCode,
      datasets: this.profileDatasets(),
      indexes,
      preferredPeriod: (datasetId, indicatorId) =>
        option?.dataset.id === datasetId && option.indicator.id === indicatorId
          ? period
          : undefined,
    }).map((group) => ({ ...group, sources: this.catalog.sources(group.dataset.sourceIds) }));
  });

  protected readonly failedDatasets = computed(() => {
    const loaded = valueOf(this.profileIndexes) ?? [];
    const failedIds = new Set(loaded.filter(([, index]) => !index).map(([id]) => id));
    if (this.profileIndexes.error()) {
      return ['The datasets'];
    }
    return this.profileDatasets()
      .filter((d) => failedIds.has(d.id))
      .map((d) => d.title);
  });

  /** All data needed before the URL may be rewritten, so a deep link is not cut short while loading. */
  private readonly ready = computed(() => {
    if (!this.catalog.catalog() || this.geography.entities().length === 0) {
      return false;
    }
    const option = this.option();
    const compare = this.compareOption();
    const compareReady =
      !compare ||
      valueOf(this.compareIndex)?.datasetId === compare.dataset.id ||
      !!this.compareIndex.error();
    return (
      compareReady &&
      (!option || valueOf(this.index)?.datasetId === option.dataset.id || !!this.index.error())
    );
  });

  constructor() {
    // Fetch each overlay file the first time it is switched on; a failure is shown in the panel. Tiled overlays
    // are read tile by tile by the map instead.
    effect(() => {
      const tiled = new Set(
        this.catalog
          .overlays()
          .filter((o) => o.tiles)
          .map((o) => o.id),
      );
      const ids = this.activeOverlayIds().filter((id) => !tiled.has(id));
      const files = untracked(this.overlayFiles);
      for (const id of ids.filter((i) => !files.has(i))) {
        this.setOverlayFile(id, 'loading');
        this.dataSource
          .overlay(id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (data) => this.setOverlayFile(id, data),
            error: () => this.setOverlayFile(id, 'failed'),
          });
      }
    });

    // Fetch the fine boundaries once they are drawn or a place at that level is selected (latched).
    effect(() => {
      const fine = this.fineLevel();
      if (
        fine &&
        (this.detailed() ||
          this.wantedFillLevel() === fine ||
          this.selectedEntity()?.level === fine)
      ) {
        this.fineWanted.set(true);
      }
    });

    // Fit the camera to a place chosen from the search or the dossier once its polygon is loaded.
    effect(() => {
      const id = this.pendingFit();
      const map = this.map();
      if (!id || !map) {
        return;
      }
      const feature =
        valueOf(this.coarseBoundaries)?.features.find((f) => f.id === id) ??
        this.fineCollection()?.features.find((f) => f.id === id);
      const bounds = feature ? featureBounds(feature) : null;
      if (bounds && map.fitBox(bounds, this.fitPadding())) {
        this.pendingFit.set(null);
      }
    });

    effect(() => {
      if (!this.ready()) {
        return;
      }
      const view = this.currentView();
      const params: Params = {
        layer: this.layerKey() ?? NO_LAYER,
        period: this.layerKey() ? (this.selectedPeriod() ?? null) : null,
        place: this.selectedId(),
        basemap: this.basemapId() === (this.basemaps[0]?.id ?? null) ? null : this.basemapId(),
        borders: this.showBorders() ? null : '0',
        opacity: this.fillOpacity() === DEFAULT_OPACITY ? null : String(this.fillOpacity()),
        view: view ? formatView(view) : (this.view() ?? null),
        compare: this.compareOption() ? this.compareKey() : null,
        overlays: this.activeOverlayIds().length > 0 ? this.activeOverlayIds().join(',') : null,
        measures: formatMeasureRefs(
          new Map(
            [...this.overlayMeasures()].filter(([id]) => this.activeOverlayIds().includes(id)),
          ),
        ),
        feature: formatFeatureRef(this.selectedFeature()),
      };
      untracked(() => this.writeUrl(params));
    });
  }

  protected setLayer(key: string): void {
    this.layerKey.set(key === NO_LAYER ? null : key);
  }

  protected setCompare(key: string): void {
    this.compareKey.set(key === NO_LAYER ? null : key);
  }

  protected selectPlace(id: string): void {
    this.selectedFeature.set(null);
    this.selectedId.update((current) => (current === id ? null : id));
  }

  protected selectFeature(ref: MapFeatureRef): void {
    this.selectedId.set(null);
    this.selectedFeature.set(ref);
  }

  protected toggleOverlay(id: string, on: boolean): void {
    const order = this.catalog.overlays().map((o) => o.id);
    this.activeOverlayIds.update((ids) => order.filter((o) => (o === id ? on : ids.includes(o))));
    if (!on && this.selectedFeature()?.layerId === id) {
      this.selectedFeature.set(null);
    }
  }

  /** Colours an overlay by one of its measures, or by its categories when `propertyId` is empty. */
  protected setOverlayMeasure(overlayId: string, propertyId: string): void {
    this.overlayMeasures.update((current) => {
      const next = new Map(current);
      if (propertyId) {
        next.set(overlayId, propertyId);
      } else {
        next.delete(overlayId);
      }
      return next;
    });
  }

  protected readonly otherColor = OTHER_COLOR;

  /** The "colour by" choice that shows the overlay's own colours. */
  protected categoryName(entry: OverlayEntry): string {
    const colorBy = entry.info.style.colorBy;
    return entry.categories.length > 0
      ? (entry.info.properties.find((p) => p.id === colorBy)?.name ?? 'Category')
      : 'One colour';
  }

  /** Legend text of one class of a measure: "11.8 – 18.2 µg/m³". */
  protected measureClassLabel(entry: OverlayEntry, from: number, to: number): string {
    const p = entry.measure;
    if (!p) {
      return '';
    }
    const decimals = p.decimals ?? 0;
    return from === to
      ? formatValue(from, p.unit ?? '', decimals)
      : `${formatNumber(from, decimals)} – ${formatValue(to, p.unit ?? '', decimals)}`;
  }

  protected formatCount(n: number): string {
    return formatNumber(n);
  }

  /** Selects a place (from the search or the dossier) and moves the camera to it. */
  protected goToPlace(id: string): void {
    this.selectedFeature.set(null);
    this.selectedId.set(id);
    this.pendingFit.set(id);
  }

  protected onSearchSelected(id: string, input: HTMLInputElement): void {
    input.value = '';
    this.query.set('');
    input.blur();
    this.goToPlace(id);
  }

  protected zoomToSelected(): void {
    this.pendingFit.set(this.selectedId());
  }

  protected mapIndicator(key: string): void {
    this.layerKey.set(key);
  }

  protected onViewChanged(view: MapView): void {
    this.currentView.set(view);
  }

  /** Level name inside a sentence. */
  protected levelNoun(level: GeoLevel | null | undefined): string {
    return lowerFirst(this.levelName(level));
  }

  protected levelName(level: GeoLevel | null | undefined): string {
    return this.catalog.country()?.levels.find((l) => l.id === level)?.name ?? 'Area';
  }

  /** A tiled overlay whose tiles could not be read: shown as failed in the panel, like a failed file. */
  protected onFeatureLayerFailed(id: string): void {
    if (this.overlayFiles().get(id) !== 'failed') {
      this.setOverlayFile(id, 'failed');
    }
  }

  private setOverlayFile(id: string, state: OverlayState): void {
    this.overlayFiles.update((files) => new Map(files).set(id, state));
  }

  private featureLayer(
    entry: OverlayEntry,
    data: OverlayCollection | MapTileSource,
  ): MapFeatureLayer {
    const info = entry.info;
    const colorBy = info.style.colorBy;
    const measure = entry.measure;
    const scale = entry.measureScale;
    // The chosen measure leads the tooltip, then the first other properties.
    const shown = [
      ...(measure ? [measure] : []),
      ...info.properties
        .filter((p) => p.kind !== 'url' && p.id !== measure?.id)
        .slice(0, TOOLTIP_PROPERTIES),
    ];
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
      sizeBy:
        info.style.sizeBy && info.style.sizeDomain
          ? { property: info.style.sizeBy, domain: info.style.sizeDomain }
          : undefined,
      attribution: this.catalog
        .sources(info.sourceIds)
        .map((s) => s.attribution)
        .join(' · '),
      // A rated value says what it means, so the colour never carries it alone.
      describe: (properties) =>
        shown.map((p) => {
          const value = properties[p.id];
          const text = `${p.name}: ${overlayValueText(info, p, value)}`;
          return p.bands && typeof value === 'number'
            ? `${text} (${lowerFirst(bandOf(p.bands, value).label)})`
            : text;
        }),
    };
  }

  private otherLevel(level: GeoLevel | null): GeoLevel | null {
    return level === this.coarseLevel() ? this.fineLevel() : this.coarseLevel();
  }

  private attributionFor(level: GeoLevel | null): string {
    return (level && this.catalog.boundarySource(level)?.attribution) || '';
  }

  private fitPadding(): FitPadding | number {
    if (this.narrow) {
      return 24;
    }
    // Keep the place clear of the floating panels (layer panel on the left, dossier on the right).
    return { top: 40, bottom: 40, left: this.panelOpen() ? 340 : 40, right: 420 };
  }

  private placeFacts(entity: GeoEntity, parent: GeoEntity | undefined): string[] {
    const facts: string[] = [];
    if (parent) {
      const kind = entity.kind ? entity.kind[0].toUpperCase() + entity.kind.slice(1) : null;
      const area = entity.urban === undefined ? null : entity.urban ? 'urban' : 'rural';
      facts.push(
        [kind, area, `${this.levelName(parent.level)} ${parent.name}`].filter(Boolean).join(' · '),
      );
    }
    const children = this.geography.children(entity.id);
    if (children.length > 0) {
      const byKind = new Map<string, number>();
      for (const child of children) {
        const kind = child.kind ?? 'other';
        byKind.set(kind, (byKind.get(kind) ?? 0) + 1);
      }
      const kinds = [...byKind.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([kind, n]) => `${n} ${kind}`)
        .join(', ');
      facts.push(`${children.length} × ${this.levelName(children[0].level)}: ${kinds}`);
    }
    return facts;
  }

  private writeUrl(params: Params): void {
    const current = this.route.snapshot.queryParamMap;
    const changed = Object.entries(params).some(
      ([key, value]) => (current.get(key) ?? null) !== (value ?? null),
    );
    if (changed) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: params,
        replaceUrl: true,
      });
    }
  }
}

/** Three round values across a size domain for the size legend (e.g. 2.5–8 → 3, 5, 7). */
function sampleValues(domain: readonly [number, number]): number[] {
  const [min, max] = domain;
  const values = [min + (max - min) * 0.1, (min + max) / 2, max - (max - min) * 0.1].map((v) =>
    Math.round(v),
  );
  return [...new Set(values)];
}
