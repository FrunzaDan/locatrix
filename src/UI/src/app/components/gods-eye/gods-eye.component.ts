import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  NavigationStart,
  Params,
  Router,
  RouterLink,
  UrlTree,
} from '@angular/router';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { IndicatorSelectComponent } from '../indicator-select/indicator-select.component';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { MatTooltip } from '@angular/material/tooltip';
import { catchError, forkJoin, map, of, take } from 'rxjs';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { nameCompare } from '../../utils/collation';
import { BasemapService } from '../../services/basemap.service';
import { CatalogStore, IndicatorOption } from '../../services/catalog-store.service';
import { LocatrixDataSource } from '../../services/data-source.service';
import { TimetableClock } from '../../services/timetable-clock.service';
import { formatClockTime, parseClockDate, parseClockTime } from '../../utils/timetable-clock';
import { GodsEyeTimetableComponent } from '../gods-eye-timetable/gods-eye-timetable.component';
import { TimetableDeparturesComponent } from '../timetable-departures/timetable-departures.component';
import { TimetableTableComponent } from '../timetable-table/timetable-table.component';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { PlaceStore } from '../../services/place-store.service';
import { settledFor, valueOf } from '../../utils/resource-value';
import { ObservationIndex } from '../../utils/observation-index';
import { bivariateCellShort, bivariateCellText, bivariateClasses } from '../../utils/bivariate';
import { placeProfile } from '../../utils/place-profile';
import { placeFileGaps, placeFileGroup } from '../../utils/place-file-profile';
import { bandRankWords } from '../../utils/distribution';
import { sameYearsRequest, yearsRequest } from '../../utils/dataset-outline';
import { flagLookup, valueFlag } from '../../utils/flags';
import {
  PUBLISHED,
  ValueView,
  ViewContext,
  viewNeeds,
  viewOptions,
  viewValues,
} from '../../utils/value-view';
import {
  parseValueView,
  nextValueView,
  ValueViewSource,
  valueViewNotice,
  valueViewQuery,
} from '../../utils/value-view-url';
import { ImageFooter } from '../../utils/image-credits';
import { ValueViewControlComponent } from '../value-view-control/value-view-control.component';
import { PeriodPlayerComponent } from '../period-player/period-player.component';
import { periodPlay, PlaySubject, samePlaySubject } from '../period-player/period-play';
import { PlayScale } from '../../utils/period-range';
import { ImageExportComponent } from '../image-export/image-export.component';
import { rankOrder } from '../../utils/insights';
import { rankedPlaceIds } from '../../utils/map-places';
import {
  DatasetInfo,
  OverlayCollection,
  OverlayFeature,
  OverlayInfo,
  OverlayProperty,
  parseIndicatorKey,
  SceneInfo,
} from '../../interfaces/catalog';
import { GodsEyeScenesComponent } from '../gods-eye-scenes/gods-eye-scenes.component';
import { GodsEyeLiveComponent, LiveMode } from '../gods-eye-live/gods-eye-live.component';
import { LiveNearbyComponent } from '../gods-eye-live/live-nearby.component';
import { NearbyPointsComponent } from '../nearby-points/nearby-points.component';
import { LiveLayerService } from '../../services/live-layer.service';
import { ageOpacity, liveWindow, windowMillis } from '../../utils/live-feed';
import {
  clockText,
  depthText,
  eventCells,
  eventCount,
  LIVE_SUMMARY_KEY,
  liveSummary,
  magnitudeText,
  stateText,
} from '../../utils/live-summary';
import { sceneAllowed, sceneBox, sceneLayerSignature, sceneMapQuery } from '../../utils/scene-url';
import {
  formatOverlayTimes,
  inYear,
  overlayYear,
  overlayYears,
  parseOverlayTimes,
  yearFilter,
} from '../../utils/overlay-time';
import { overlayTimeProblems } from '../../utils/overlay-link';
import { OverlayTimeComponent } from '../overlay-time/overlay-time.component';
import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import {
  ChoroplethMapComponent,
  FitPadding,
  MapBoundaries,
  MapFeatureLayer,
  MapFeaturePick,
  MapFeatureRef,
  MapTileBoundaries,
  MapTileSource,
  MapOverlay,
  MapView,
  isTiled,
} from '../choropleth-map/choropleth-map.component';
import { BivariateLegendComponent } from '../bivariate-legend/bivariate-legend.component';
import { MapLegendComponent } from '../map-legend/map-legend.component';
import { FeatureTableComponent, FeatureTableRow } from '../feature-table/feature-table.component';
import {
  GeoValueRow,
  GeoValueTableComponent,
  SecondValue,
} from '../geo-value-table/geo-value-table.component';
import { IconComponent } from '../icon/icon.component';
import { NewTabLinkComponent } from '../new-tab-link/new-tab-link.component';
import { CopyLinkComponent } from '../copy-link/copy-link.component';
import { IconName } from '../../constants/icons.constants';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { ColorScale, indicatorScale, quantileScale } from '../../utils/color-scale';
import { mergeGaps, splitCoverageGaps, withCoverageGaps } from '../../utils/coverage-gaps';
import { BIVARIATE, CHART_INK, MAP_INK, SEQUENTIAL_ORANGE, themedColor } from '../../utils/palette';
import { COLOR_THEME } from '../../services/theme.service';
import {
  formatNumber,
  formatPercent,
  formatPeriod,
  formatValue,
  unitLabel,
} from '../../utils/format';
import {
  OTHER_COLOR,
  OverlayLegendEntry,
  overlayColors,
  overlayValueText,
  pointRadius,
} from '../../utils/overlay-format';
import { geometryIcon, pulseDiameter } from '../../utils/map-motion';
import { categoryIcon } from '../../utils/data-icons';
import { featureBounds } from '../../utils/geometry';
import { BAND_STYLE, bandOf, bandRangeText } from '../../utils/value-bands';
import { fold, lowerFirst } from '../../utils/text';
import { defaultMapLevel, mapLevels } from '../../utils/map-levels';
import { pluralCategory } from '../../utils/locale';
import { drawOrder, lineCount, pickedCardFeature } from '../../utils/line-layer';
import { mapAttribution } from '../../utils/attribution';
import { downloadText } from '../../utils/export';
import {
  creditLines,
  credits,
  dataDisclaimer,
  datasetCredit,
  downloadCredits,
  overlayCredit,
} from '../../utils/download-credits';
import {
  DEFAULT_OPACITY,
  formatFeatureRef,
  MAX_OPACITY,
  MIN_OPACITY,
  formatMeasureRefs,
  formatView,
  LinkValues,
  NO_LAYER,
  parseFeatureRef,
  parseMeasureRefs,
  parseOpacity,
  parseView,
  UrlWrites,
} from './map-url-state';
import { LinkNoticeComponent } from '../link-notice/link-notice.component';
import { OverlayFeatureCardComponent } from '../overlay-feature-card/overlay-feature-card.component';
import {
  DossierGroup,
  DossierPlace,
  PlaceDossierComponent,
} from '../place-dossier/place-dossier.component';
import { defaultPeriod, kindLabel, withKindLabel } from '../../utils/indicator-kind';
import { exploreLink } from '../../utils/app-links';
import { bivariateHighlight, MapHighlight } from '../../utils/map-highlight';
import { PANEL_KEY } from '../../utils/map-keys';
import { SourceChipComponent } from '../source-chip/source-chip.component';
import {
  isAxisCandidate,
  isForbiddenPair,
  offeredInPickers,
  traitFormat,
} from '../../utils/indicator-traits';

const NARROW_QUERY = '(max-width: 960px)';
/** The layer panel hidden by the reader on a wide screen, for this tab's session (sessionStorage; nothing else). */
const PANEL_STORAGE_KEY = 'lx-gods-eye-panel';
/** From this zoom on, the map shows the finer boundary level (municipalities) when there is one. */
export const DETAIL_ZOOM = 8;
const MAX_SUGGESTIONS = 30;
const DARK_LINE = '#3c4043';
/** Properties shown in a feature's hover tooltip (the card shows all of them). */
const TOOLTIP_PROPERTIES = 3;

type OverlayState = OverlayCollection | 'loading' | 'failed';
const NO_EXTRA: ReadonlyMap<string, ObservationIndex> = new Map();

/** A value from the opening link, quoted in a notice. */
const quoted = (text: string): string =>
  $localize`:A value from the page's link, quoted in a notice@@godsEye.link.quoted:“${text}:text:”`;

/** Map layer ids of live layers (ADR-0050) start with this, so they never meet an overlay id. */
const LIVE_LAYER_PREFIX = 'live:';
/** Live points: radius by magnitude over this range (a drawing scale, not data). */
const LIVE_MAGNITUDES: readonly [number, number] = [2, 7];
/** The table columns of a live layer: what `eventCells` writes. */
const LIVE_COLUMNS: readonly string[] = [
  $localize`:Column of the live table, an earthquake's magnitude@@live.table.magnitude:Magnitude`,
  $localize`:Column of the live table, an earthquake's depth@@live.table.depth:Depth`,
  $localize`:Column of the live table, when the earthquake happened@@live.table.time:Time`,
  $localize`:Column of the live table, the publisher's place text@@live.table.place:Place (as published)`,
];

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
  /** An overlay by year (ADR-0045): its years (latest first) and the one shown; none otherwise. */
  readonly years: readonly string[];
  readonly year: string | null;
  /** Features of the year shown, when the file is loaded (a tiled layer's are not). */
  readonly yearCount: number | null;
}

/** One rated band of a measure in the legend: "Meets the 2030 EU limit · Up to 20 µg/m³ (12)". */
interface MeasureBand {
  readonly label: string;
  readonly range: string;
  readonly color: string;
  readonly icon: IconName;
  readonly count: number;
}

/** An active overlay in the table view: its features as rows, or why they cannot be listed. */
interface OverlayTable {
  readonly info: OverlayInfo;
  /** Drawn from tiles (ADR-0016): the app never has the features, so the table offers the download instead. */
  readonly tiled: boolean;
  readonly columns: readonly string[];
  /** Null while the file loads or when it failed (the layer panel says which). */
  readonly rows: readonly FeatureTableRow[] | null;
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
 * as outlines on top. A level above the pair (development regions, `utils/map-levels.ts`, ADR-0035) is filled for a
 * dataset published at neither of the pair, or while one of its places is selected and the map is zoomed out; the
 * coarse level's outlines are drawn on top. A level published as vector tiles (ADR-0016 amendment) is read tile by tile as the map needs
 * it; otherwise the fine GeoJSON is downloaded once it is needed.
 */
@Component({
  selector: 'lx-gods-eye-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NewTabLinkComponent,
    CopyLinkComponent,
    RouterLink,
    SourceChipComponent,
    LinkNoticeComponent,
    BivariateLegendComponent,
    MatAutocompleteModule,
    MatButton,
    MatIconButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInput,
    MatSelectModule,
    IndicatorSelectComponent,
    MatSlideToggle,
    MatSliderModule,
    MatTooltip,
    ChoroplethMapComponent,
    FeatureTableComponent,
    GeoValueTableComponent,
    IconComponent,
    MapLegendComponent,
    OverlayFeatureCardComponent,
    OverlayTimeComponent,
    PlaceDossierComponent,
    SourceAttributionComponent,
    StatusTagComponent,
    ViewStateComponent,
    ValueViewControlComponent,
    PeriodPlayerComponent,
    ImageExportComponent,
    GodsEyeScenesComponent,
    GodsEyeTimetableComponent,
    TimetableTableComponent,
    TimetableDeparturesComponent,
    GodsEyeLiveComponent,
    LiveNearbyComponent,
    NearbyPointsComponent,
  ],
  // Live layers (ADR-0050) poll only while this page is open.
  providers: [LiveLayerService],
  templateUrl: './gods-eye.component.html',
  styleUrl: './gods-eye.component.scss',
})
export class GodsEyeComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly places = inject(PlaceStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dataSource = inject(LocatrixDataSource);
  /** The scheduled trains clock (ADR-0051, wave 16 T). */
  private readonly timetable = inject(TimetableClock);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly basemaps = inject(APP_CONFIG).basemaps;
  private readonly appName = inject(APP_CONFIG).appName;
  private readonly countryContent = inject(APP_CONFIG).countryContent;

  /**
   * The query values this page last wrote: every choice below that follows the link ignores the router's late echo
   * of its own write, so a quicker second change is not undone (N then P, the player's frames, a slider drag).
   */
  private readonly writes = new UrlWrites();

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
  /** The year of overlays shown one year at a time (ADR-0045): "<overlay id>:<year>", comma-separated. */
  readonly otime = input<string>();
  /** "1" when the table view of the map is open. */
  readonly table = input<string>();
  /** The value view (`utils/value-view-url.ts`): `values=published|change|capita|km2`, `from`, `pop`. */
  readonly values = input<string>();
  readonly from = input<string>();
  readonly pop = input<string>();
  /** The scene open (ADR-0043), while the reader has not changed a layer since. */
  readonly scene = input<string>();
  /** Live layers switched on (ADR-0050): comma-separated ids of `catalog.live`. */
  readonly live = input<string>();
  /** The live window (`hour`, `day`, `week`), when not the default. */
  readonly lwin = input<string>();
  /** "1" when the scheduled trains are on (ADR-0051). */
  readonly trains = input<string>();
  /** The scheduled trains' clock date `yyyy-MM-dd` and time `HHMM`, when chosen (ADR-0051, wave 17 C). */
  readonly tdate = input<string>();
  readonly ttime = input<string>();

  protected readonly map = viewChild(ChoroplethMapComponent);
  private readonly narrow =
    typeof window !== 'undefined' && !!window.matchMedia?.(NARROW_QUERY).matches;

  protected readonly panelOpen = signal(!this.narrow && storedPanel() !== 'hidden');
  /** The table view of the map (WCAG 1.1.1): it takes the layer panel's place while open. */
  protected readonly tableOpen = linkedSignal({
    source: () => ({ link: { table: this.table() }, deps: null }),
    computation: this.writes.follow(({ table }) => table === '1'),
  });
  private readonly injector = inject(Injector);
  private readonly tableHeading = viewChild<ElementRef<HTMLElement>>('tableHeading');
  private readonly tableButton = viewChild('tableButton', { read: ElementRef });
  protected readonly percent = (value: number): string => formatPercent(value);

  // ── Texts the template builds from data ───────────────────────────────────
  /** The value column's heading of the table of a single-indicator map. */
  protected readonly valueLabel = $localize`:Heading of the value column in the table of the map@@godsEye.table.value:Value`;
  /** Plural nouns for the feature table of an overlay ("12 points", "Filter points by name"). */
  protected readonly pointsLabel = $localize`:Plural noun for the rows of an overlay of points in its table@@godsEye.table.points:points`;
  protected readonly areasLabel = $localize`:Plural noun for the rows of an overlay of areas in its table@@godsEye.table.areas:areas`;
  /** What a status other than "published" means, next to the overlay's status tag. */
  protected readonly staleText = $localize`:Overlay status explained, the latest build of the layer failed@@godsEye.overlay.stale:The latest build failed; the previous version is shown.`;
  protected readonly partialText = $localize`:Overlay status explained, some source records were left out@@godsEye.overlay.partial:Some source records could not be used; see the build report.`;

  /** "Loading municipality boundaries…", while the finer level's GeoJSON downloads. */
  protected loadingBoundaries(level: GeoLevel | null): string {
    return $localize`:Shown while the finer boundaries load (lower-case level name)@@godsEye.layers.loadingBoundaries:Loading ${this.levelNoun(level)}:level: boundaries…`;
  }

  /** Accessible name of the button that shows an overlay's description. */
  protected aboutLabel(title: string): string {
    return $localize`:Accessible name of the info button next to an overlay@@godsEye.overlay.about:About ${title}:overlay:`;
  }

  /** Accessible name of an overlay's legend (by its measure or its title). */
  protected legendLabel(name: string | undefined): string {
    return $localize`:Accessible name of an overlay's legend list@@godsEye.overlay.legend:${name}:name: legend`;
  }

  protected loadingOverlay(title: string): string {
    return $localize`:Shown while an overlay's file loads@@godsEye.overlay.loading:Loading ${title}:overlay:…`;
  }

  /** The note under a quantile legend, in the plural form of the language for its count of values. */
  protected quantileNote(n: number): string {
    const count = formatNumber(n);
    switch (pluralCategory(n)) {
      case 'one':
        return $localize`:Note under an overlay legend in quantiles, plural form "one" (1)@@godsEye.overlay.quantileNoteOne:Each colour holds about the same number of the ${count}:count: values.`;
      case 'few':
        return $localize`:Note under an overlay legend in quantiles, plural form "few" (Romanian 0, 2–19; unused in English)@@godsEye.overlay.quantileNoteFew:Each colour holds about the same number of the ${count}:count: values.`;
      default:
        return $localize`:Note under an overlay legend in quantiles, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@godsEye.overlay.quantileNoteOther:Each colour holds about the same number of the ${count}:count: values.`;
    }
  }

  /** "2 points", "120 areas": an overlay's feature count in the plural form of the language. */
  protected featureCount(info: OverlayInfo): string {
    const n = info.featureCount;
    const count = formatNumber(n);
    if (info.geometry === 'line') {
      return lineCount(n);
    }
    const points = info.geometry === 'point';
    switch (pluralCategory(n)) {
      case 'one':
        return points
          ? $localize`:Overlay size, plural form "one" (English and Romanian 1)@@godsEye.overlay.pointsOne:${count}:count: point`
          : $localize`:Overlay size, plural form "one" (English and Romanian 1)@@godsEye.overlay.areasOne:${count}:count: area`;
      case 'few':
        return points
          ? $localize`:Overlay size, plural form "few" (Romanian 0, 2–19; unused in English)@@godsEye.overlay.pointsFew:${count}:count: points`
          : $localize`:Overlay size, plural form "few" (Romanian 0, 2–19; unused in English)@@godsEye.overlay.areasFew:${count}:count: areas`;
      default:
        return points
          ? $localize`:Overlay size, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@godsEye.overlay.pointsOther:${count}:count: points`
          : $localize`:Overlay size, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@godsEye.overlay.areasOther:${count}:count: areas`;
    }
  }

  // ── Boundary levels and zoom ─────────────────────────────────────────────
  private readonly boundaryLevels = computed<GeoLevel[]>(
    () =>
      this.catalog
        .country()
        ?.levels.filter((l) => l.hasBoundaries)
        .map((l) => l.id) ?? [],
  );
  /** The drill-down pair and the levels above it (development regions). */
  private readonly mapLevels = computed(() => mapLevels(this.boundaryLevels()));
  /** Level filled when zoomed out (counties). */
  protected readonly coarseLevel = computed<GeoLevel | null>(() => this.mapLevels().coarse);
  /** Level filled when zoomed in (municipalities), if the catalog publishes its boundaries. */
  protected readonly fineLevel = computed<GeoLevel | null>(() => this.mapLevels().fine);
  /** Levels above the coarse one, filled only as described on the class. */
  private readonly extraLevels = computed(() => this.mapLevels().extra);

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
    // A band's bounds are not offered on their own (ADR-0041 amendment).
    return this.catalog
      .indicatorOptions()
      .filter((o) => o.dataset.geoLevels.some((l) => levels.includes(l)) && offeredInPickers(o));
  });

  /** Indicators grouped by dataset; datasets published at the fine level say so in their label. */
  protected readonly indicatorGroups = computed<LayerGroup[]>(() => {
    const fine = this.fineLevel();
    const groups = new Map<string, { label: string; items: { label: string; value: string }[] }>();
    for (const o of this.layerOptions()) {
      const label =
        fine && o.dataset.geoLevels.includes(fine)
          ? $localize`:Group of indicators in the layer list, for a dataset also published at the finer level (e.g. municipalities)@@godsEye.layers.datasetByLevel:${o.dataset.title}:dataset: · by ${this.levelName(fine)}:level:`
          : o.dataset.title;
      const group = groups.get(o.dataset.id) ?? { label, items: [] };
      group.items.push({ label: o.indicator.name, value: o.key });
      groups.set(o.dataset.id, group);
    }
    return [...groups.values()];
  });

  /** Indicator on the map, or null for the basemap only. Defaults to the first published indicator. */
  protected readonly layerKey = linkedSignal({
    source: () => ({ link: { layer: this.layer() }, deps: this.layerOptions().map((o) => o.key) }),
    computation: this.writes.follow<{ layer: string | undefined }, string[], string | null>(
      ({ layer: requested }, keys) => {
        if (requested === NO_LAYER) {
          return null;
        }
        return requested && keys.includes(requested) ? requested : (keys[0] ?? null);
      },
    ),
  });
  protected readonly layerSelectValue = computed(() => this.layerKey() ?? NO_LAYER);

  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.layerKey() ?? '')),
  );

  /**
   * The level held while the period player plays (plan 04g, question 6): the map still zooms, but the level filled
   * stays, so zooming does not end the play. Pausing or stopping releases it, and so does choosing a place of another
   * level (`releaseHold`): the level then follows the zoom again, and a level change ends the play.
   */
  private readonly heldLevel = signal<GeoLevel | null>(null);
  /** Level the current layer should be drawn at: the held one while a play runs, else `zoomFillLevel`. */
  private readonly wantedFillLevel = computed<GeoLevel | null>(
    () => this.heldLevel() ?? this.zoomFillLevel(),
  );
  /** Level the current layer should be drawn at, given the zoom and the levels its dataset is published at. */
  private readonly zoomFillLevel = computed<GeoLevel | null>(() => {
    const coarse = this.coarseLevel();
    const fine = this.fineLevel();
    const dataset = this.option()?.dataset;
    // A selected place of a level above the pair, zoomed out: its level, if the layer has values there.
    const selected = this.selectedEntity()?.level;
    if (
      selected &&
      this.extraLevels().includes(selected) &&
      !this.detailed() &&
      (!dataset || dataset.geoLevels.includes(selected))
    ) {
      return selected;
    }
    if (!dataset) {
      return this.detailed() ? fine : coarse;
    }
    const hasFine = !!fine && dataset.geoLevels.includes(fine);
    const hasCoarse = !!coarse && dataset.geoLevels.includes(coarse);
    if (!hasCoarse && !hasFine) {
      return defaultMapLevel(this.mapLevels(), dataset.geoLevels);
    }
    return (this.detailed() && hasFine) || !hasCoarse ? fine : coarse;
  });
  /** The level above the pair whose GeoJSON is needed: the one filled, or the one of the selected place. */
  private readonly extraWanted = computed<GeoLevel | undefined>(() => {
    const extra = this.extraLevels();
    const filled = this.wantedFillLevel();
    const selected = this.selectedEntity()?.level;
    return [filled, selected].find((l): l is GeoLevel => !!l && extra.includes(l));
  });
  private readonly extraBoundaries = rxResource({
    params: () => this.extraWanted(),
    stream: ({ params }) => this.geography.boundaries(params),
  });

  /** Set once the fine boundaries are needed; they are large, so they are not fetched before that. */
  private readonly fineWanted = signal(false);
  /** Set when the fine level's tiles could not be read: the GeoJSON is used instead. */
  private readonly fineTilesFailed = signal(false);

  /** The fine level as vector tiles, when the catalog publishes them (and they can be read). */
  private readonly fineTiles = computed<MapTileBoundaries | null>(() => {
    const fine = this.fineLevel();
    const tiles = this.catalog.boundaryTiles(fine);
    if (!fine || !tiles || this.fineTilesFailed()) {
      return null;
    }
    return {
      url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
      layer: tiles.layer,
      ids: this.geography.atLevel(fine).map((e) => e.id),
    };
  });

  private readonly coarseBoundaries = rxResource({
    params: () => this.coarseLevel() ?? undefined,
    stream: ({ params }) => this.geography.boundaries(params),
  });
  /** The fine GeoJSON, only for catalogs without fine tiles (or when they fail). */
  private readonly fineBoundaries = rxResource({
    params: () =>
      this.fineWanted() && !this.fineTiles() ? (this.fineLevel() ?? undefined) : undefined,
    stream: ({ params }) => this.geography.boundaries(params),
  });
  private readonly fineCollection = computed<MapBoundaries | undefined>(
    () => this.fineTiles() ?? valueOf(this.fineBoundaries),
  );
  /** Set once a fine place has to be framed; the bounds file of a tiled level is fetched then. */
  private readonly fineBoundsWanted = signal(false);
  private readonly fineBounds = rxResource({
    params: () =>
      this.fineBoundsWanted() && this.fineTiles() ? (this.fineLevel() ?? undefined) : undefined,
    stream: ({ params }) => this.geography.bounds(params),
  });
  protected readonly fineLoading = this.fineBoundaries.isLoading;
  protected readonly fineFailed = computed(() => !!this.fineBoundaries.error());
  protected readonly boundaryError = computed(() => !!this.coarseBoundaries.error());

  /** Level actually filled: the wanted one, or the coarse one while the fine boundaries load (or failed). */
  protected readonly fillLevel = computed<GeoLevel | null>(() => {
    const wanted = this.wantedFillLevel();
    const coarse = this.coarseLevel();
    if (wanted && wanted === this.fineLevel() && !this.fineCollection()) {
      return coarse;
    }
    if (wanted && this.extraLevels().includes(wanted) && !valueOf(this.extraBoundaries)) {
      // While the regions load: the counties, when the layer has values there (or there is no layer).
      const dataset = this.option()?.dataset;
      return !dataset || (!!coarse && dataset.geoLevels.includes(coarse)) ? coarse : wanted;
    }
    return wanted;
  });
  protected readonly fillCollection = computed<MapBoundaries | undefined>(() => {
    const level = this.fillLevel();
    if (level === this.coarseLevel()) {
      return valueOf(this.coarseBoundaries);
    }
    return level === this.fineLevel() ? this.fineCollection() : this.extraCollection();
  });
  /** The extra level's GeoJSON, once loaded and only while it is the one filled. */
  private readonly extraCollection = computed<MapBoundaries | undefined>(() =>
    this.extraWanted() === this.fillLevel() ? valueOf(this.extraBoundaries) : undefined,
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
    if (this.extraCollection() && coarse) {
      // County outlines inside a region fill.
      return {
        boundaries: coarse,
        color: this.layerKey() ? '#ffffff' : DARK_LINE,
        width: 0.6,
        attribution: this.attributionFor(this.coarseLevel()),
      };
    }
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

  /** Which periods the layer has per level; for a dataset published per year, without loading its rows. */
  protected readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });

  /** The layer's observations: only the shown year of a dataset published per year (ADR-0009 amendment). */
  private readonly indexRequest = computed(
    () => yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.selectedPeriod()]),
    { equal: sameYearsRequest },
  );
  protected readonly index = rxResource({
    params: () => this.indexRequest(),
    stream: ({ params }) => this.observations.request(params),
  });

  private readonly fillPlaceIds = computed(() => {
    const level = this.fillLevel();
    return new Set(level ? this.geography.atLevel(level).map((p) => p.id) : []);
  });

  protected readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const option = this.option();
    const level = this.fillLevel();
    if (!outline || !option || !level || outline.datasetId !== option.dataset.id) {
      return [];
    }
    return outline.periods(option.indicator.id, level, this.fillPlaceIds()).slice().reverse();
  });
  protected readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ label: formatPeriod(p), value: p })),
  );

  /**
   * The URL's period if the layer has it, else the previous choice if still valid, else the latest. The echo of the
   * page's own write keeps the period chosen since (the player's next frame), if the layer still has it.
   */
  protected readonly selectedPeriod = linkedSignal({
    source: () => ({ link: { period: this.period() }, deps: this.periods() }),
    computation: this.writes.follow<{ period: string | undefined }, string[], string | undefined>(
      ({ period: requested }, periods, previous) => {
        if (requested && periods.includes(requested)) {
          return requested;
        }
        if (previous && periods.includes(previous)) {
          return previous;
        }
        return this.firstPeriod(periods);
      },
      (previous, periods) =>
        previous && periods.includes(previous) ? previous : this.firstPeriod(periods),
    ),
  });

  /** The latest period, or a modelled indicator's default period: the one containing this year (ADR-0041). */
  private firstPeriod(periods: readonly string[]): string | undefined {
    return defaultPeriod(periods, this.option()?.indicator, periods[0]);
  }

  // ── The value view (wave 11): which values of the layer the map, legend, table and downloads show ──
  /** What the value-view branches may look at, at the filled level. */
  private readonly viewContext = computed<ViewContext | null>(() => {
    const option = this.option();
    const level = this.fillLevel();
    const period = this.selectedPeriod();
    return option && level && period
      ? {
          subject: { dataset: option.dataset, indicator: option.indicator, level, period },
          periods: this.periods(),
          content: this.countryContent,
          datasets: this.catalog.datasets(),
        }
      : null;
  });
  /** What the values control offers for the layer. */
  protected readonly viewOptions = computed(() => viewOptions(this.viewContext()));
  /** The view the link names, as written (null when malformed). */
  private readonly askedView = computed(() =>
    parseValueView({ values: this.values(), from: this.from(), pop: this.pop() }),
  );
  /**
   * The view chosen (`nextValueView`): the one the link names while the view still follows it, once offered (the
   * options wait for the periods); else the one chosen before when still offered, else the published values.
   */
  protected readonly valueView = linkedSignal<
    { readonly link: LinkValues; readonly view: ValueViewSource },
    ValueView
  >({
    source: () => ({
      link: { values: this.values(), from: this.from(), pop: this.pop() },
      view: { asked: this.askedView(), options: this.viewOptions() },
    }),
    computation: (now, previous) => {
      const before = previous && { source: previous.source.view, value: previous.value };
      // The echo of the page's own write: as if the link had not changed, so the view chosen since is kept.
      return previous && this.writes.isEcho(previous.source.link, now.link)
        ? nextValueView({ asked: previous.source.view.asked, options: now.view.options }, before)
        : nextValueView(now.view, before);
    },
  });
  /** Why the control is disabled: a bivariate map compares the values as published. */
  protected readonly viewDisabled = computed(() =>
    this.compareOption()
      ? $localize`:Under the values select while a second indicator is compared@@values.godsEye.bivariate:A map of two indicators shows the values as published.`
      : null,
  );
  /** The view shown: the chosen one, or the published values on a bivariate map. */
  private readonly shownView = computed(() =>
    this.compareOption() ? PUBLISHED : this.valueView(),
  );
  private readonly viewNeeds = computed(() => {
    const context = this.viewContext();
    return context ? viewNeeds(this.shownView(), context) : [];
  });
  /** The indexes the view needs, loaded with the layer (same loading state). */
  protected readonly viewExtra = rxResource({
    params: () => (this.viewNeeds().length > 0 ? this.viewNeeds() : undefined),
    stream: ({ params }) => this.observations.viewInputs(params),
  });
  /** The layer's values in the view shown; null while the layer or the view's inputs load. */
  protected readonly viewed = computed(() => {
    const context = this.viewContext();
    const index = valueOf(this.index);
    const view = this.shownView();
    if (!context || !index || index.datasetId !== context.subject.dataset.id) {
      return null;
    }
    if (view.kind !== 'published' && this.viewExtra.isLoading()) {
      return null;
    }
    return viewValues(view, {
      ...context.subject,
      countryCode: this.geography.countryCode,
      placeIds: this.fillPlaceIds(),
      index,
      extra: valueOf(this.viewExtra) ?? NO_EXTRA,
      context,
    });
  });

  protected setValueView(view: ValueView): void {
    this.valueView.set(view);
  }

  /** The main indicator's values shown, as the value view gives them. */
  protected readonly shownValues = computed<ReadonlyMap<string, number>>(
    () => this.viewed()?.values() ?? new Map(),
  );
  /** The national value of the mapped indicator and period: the reference of better/worse colours (ADR-0015). */
  private readonly nationalValue = computed(() => this.viewed()?.countryValue);
  /** The layer's values split into measurements and coverage gaps ("none mapped", ADR-0027). */
  private readonly measured = computed(() =>
    splitCoverageGaps(
      this.shownValues(),
      valueOf(this.index),
      this.option()?.dataset,
      this.option()?.indicator.id,
      this.selectedPeriod(),
    ),
  );
  // ── Play through time (wave 11, agent H): the player's loader, and its one colour scale over the range played ──
  /**
   * Set by the period player while a play is under way (owner, question 3): every measured value of the range played
   * and one reference, so a colour means the same value in every frame. Null: the classes come from the values shown.
   */
  protected readonly scaleRange = signal<PlayScale | null>(null);
  private readonly scaleValues = computed(
    () => this.scaleRange()?.values ?? [...this.measured().measured.values()],
  );
  private readonly periodPlay = periodPlay();
  /** What the player plays: the layer at the filled level in the value view shown (not the period). */
  private readonly playSubject = computed<PlaySubject | null>(
    () => {
      const option = this.option();
      const level = this.fillLevel();
      return option && level
        ? {
            context: {
              subject: { dataset: option.dataset, indicator: option.indicator, level, period: '' },
              periods: this.periods(),
              content: this.countryContent,
              datasets: this.catalog.datasets(),
            },
            view: this.shownView(),
            placeIds: this.fillPlaceIds(),
            countryCode: this.geography.countryCode,
            countryName: this.countryName(),
          }
        : null;
    },
    { equal: samePlaySubject },
  );
  protected readonly playPrepare = computed(() => {
    const subject = this.playSubject();
    return subject ? this.periodPlay(subject) : null;
  });
  /** The layer's period is still loading: the player waits before the next. */
  protected readonly playBusy = computed(
    () => this.index.isLoading() || this.viewExtra.isLoading(),
  );
  /** Under the player while it holds the level and the zoom asks for another one: why the map did not switch. */
  protected readonly levelHeldNote = computed<string | null>(() => {
    const held = this.heldLevel();
    const zoomed = this.zoomFillLevel();
    return held && zoomed && zoomed !== held
      ? $localize`:Under the period player of God's Eye while a play holds the level the zoom would change (lower-case level names)@@time.godsEye.levelHeld:The map stays by ${this.levelNoun(held)}:held: while it plays; pause or stop to see it by ${this.levelNoun(zoomed)}:zoomed:.`
      : null;
  });

  /** The player started (true) or paused or stopped (false): holds the level filled now, or releases it. */
  protected onPlaying(playing: boolean): void {
    this.heldLevel.set(playing ? this.fillLevel() : null);
    this.livePlaying.set(playing);
  }

  /** A place of another level than the one held was chosen: the level follows the zoom again (a manual change). */
  private releaseHold(id: string | null): void {
    const held = this.heldLevel();
    const level = this.geography.entity(id)?.level;
    if (held && level && level !== held) {
      this.heldLevel.set(null);
    }
  }

  /** A map of two indicators colours thirds of both, which a play cannot hold still: steps only. */
  protected readonly playDisabled = computed(() =>
    this.compareOption()
      ? $localize`:Under the period player while a second indicator is compared@@time.godsEye.bivariate:A map of two indicators cannot be played; step through the periods.`
      : null,
  );
  /** Classes from measured values only; coverage gaps are drawn hatched with their own legend entry (ADR-0027). */
  /** The indicator's direction, and how the view's values pick their colour reference (`ViewedValues.aggregation`). */
  private readonly scaleIndicator = computed(() => {
    const indicator = this.option()?.indicator;
    return indicator
      ? {
          direction: indicator.direction,
          aggregation: this.viewed()?.aggregation ?? indicator.aggregation,
          // Sensitive, categorical and money indicators (ADR-0048, ADR-0046): their colours, legend and notes.
          sensitivity: indicator.sensitivity,
          categories: indicator.categories,
          moneyBasis: indicator.moneyBasis,
          // A cited target (ADR-0057) is in the published unit: not for a computed view (change, per inhabitant).
          ...(indicator.reference && !this.viewed()?.computed
            ? { reference: indicator.reference }
            : {}),
        }
      : undefined;
  });
  protected readonly scale = computed(() =>
    withCoverageGaps(
      indicatorScale(
        this.scaleValues(),
        this.scaleIndicator(),
        this.scaleRange()?.reference ?? {
          value: this.nationalValue(),
          label: this.geography.country()?.name ?? this.geography.countryCode,
        },
        this.selectedPeriod(),
      ),
      this.measured(),
    ),
  );
  protected readonly unit = computed(
    () => this.viewed()?.unit ?? this.option()?.indicator.unit ?? '',
  );
  protected readonly decimals = computed(
    () => this.viewed()?.decimals ?? this.option()?.indicator.decimals ?? 0,
  );
  protected readonly formatFn = computed(() => {
    const unit = this.unit();
    const decimals = this.decimals();
    // A categorical value prints its label (ADR-0048).
    return traitFormat(this.option()?.indicator, (v: number) => formatValue(v, unit, decimals));
  });
  /** The flag on a place's value of the layer, in words, for the hover tooltip (ADR-0009 amendment). */
  protected readonly flagOf = computed(() => {
    const viewed = this.viewed();
    // A computed value's inputs come first ("computed from … in 2020 and … in 2024"), then its flag (ADR-0030).
    return (id: string) =>
      [viewed?.describe?.(id), viewed?.flag(id)?.label].filter((t) => !!t).join('; ') || null;
  });
  /**
   * The selected place's value on the map when it is computed (ADR-0030), under the mapped indicator's dossier row,
   * which shows the published value: "% change 2020–2024 (computed): −1.7 % (computed from … in 2020 and … in 2024)".
   */
  protected readonly dossierNote = computed(() => {
    const viewed = this.viewed();
    const id = this.selectedId();
    if (!viewed?.computed || !viewed.label || !id || !this.fillPlaceIds().has(id)) {
      return null;
    }
    const value = formatValue(viewed.value(id), this.unit(), this.decimals());
    const more = this.flagOf()(id);
    return `${viewed.label}: ${value}${more ? ` (${more})` : ''}`;
  });
  protected readonly fillLevelName = computed(() => this.levelName(this.fillLevel()));
  /** The fill level's plural in a sentence ("counties"), for the legend's distribution strip. */
  protected readonly fillPlaces = computed(() =>
    lowerFirst(this.catalog.levelPlural(this.fillLevel())),
  );
  /** What the map is, for screen readers. */
  protected readonly mapAriaLabel = computed(() => {
    const o = this.option();
    return o
      ? $localize`:Accessible name of the map with an indicator (lower-case level name)@@godsEye.map.label:Map of ${o.indicator.name}:indicator: by ${this.levelNoun(this.fillLevel())}:level:`
      : $localize`:Accessible name of the map without an indicator@@godsEye.map.labelCountry:Map of ${this.countryName()}:country:`;
  });
  /** "Modelled (RCP4.5)" under each value in the map's tooltip; null for an observed indicator (ADR-0041). */
  protected readonly kindNote = computed(() => kindLabel(this.option()?.indicator));
  protected readonly legendTitle = computed(() => {
    const o = this.option();
    const label = this.viewed()?.label;
    const title = o
      ? $localize`:Title of the map legend and of the table, e.g. "Population, 2024, by county"@@godsEye.legend.title:${o.indicator.name}:indicator:, ${formatPeriod(this.selectedPeriod())}:period:, by ${lowerFirst(this.fillLevelName())}:level:`
      : '';
    const fixed = this.scaleRange()?.label;
    return withKindLabel(
      [title, ...(o && label ? [label] : []), ...(o && fixed ? [fixed] : [])].join(', '),
      o?.indicator,
    );
  });
  /** What a downloaded image of the map says under it (wave 11, agent E; owner, question 6). */
  protected readonly imageFooter = computed<ImageFooter | null>(() => {
    const o = this.option();
    const viewed = this.viewed();
    return o && viewed && !this.bivariate()
      ? {
          title: this.legendTitle(),
          scale: this.scale(),
          format: this.formatFn(),
          computed: viewed.computed,
          notes: viewed.notes,
          attributions: [
            ...new Set(
              [
                ...this.sources().map((s) => s.attribution),
                this.attributionFor(this.fillLevel()),
              ].filter((a) => !!a),
            ),
          ],
          disclaimer: dataDisclaimer(this.appName),
        }
      : null;
  });
  /** The table's file name: the indicator, the period and a computed view's kind. */
  protected readonly tableExportName = computed(() => {
    const view = this.shownView();
    const suffix = view.kind === 'published' ? '' : `-${valueViewQuery(view).values}`;
    return `${this.option()?.indicator.id ?? 'places'}-${this.selectedPeriod() ?? ''}${suffix}`;
  });

  // ── Bivariate mode: a second indicator, both in thirds, on a 3 × 3 colour grid ──
  /** Indicators that can be compared with the layer (any other mapped indicator). */
  protected readonly compareGroups = computed<LayerGroup[]>(() => {
    const current = this.layerKey();
    const groups = new Map<string, { label: string; items: { label: string; value: string }[] }>();
    // Categorical values are no axis, and justice data is never laid over civic data (ADR-0048).
    const layer = this.option()?.indicator;
    if (!isAxisCandidate(layer)) {
      return [];
    }
    for (const o of this.layerOptions()) {
      if (
        o.key === current ||
        !isAxisCandidate(o.indicator) ||
        isForbiddenPair(layer, o.indicator)
      ) {
        continue;
      }
      const group = groups.get(o.dataset.id) ?? { label: o.dataset.title, items: [] };
      group.items.push({ label: o.indicator.name, value: o.key });
      groups.set(o.dataset.id, group);
    }
    return [...groups.values()];
  });

  protected readonly compareKey = linkedSignal({
    source: () => ({
      link: { compare: this.compare() },
      deps: this.compareGroups().flatMap((g) => g.items.map((i) => i.value)),
    }),
    computation: this.writes.follow<{ compare: string | undefined }, string[], string | null>(
      ({ compare: requested }, keys) => (requested && keys.includes(requested) ? requested : null),
      (previous, keys) => (previous && keys.includes(previous) ? previous : null),
    ),
  });
  protected readonly compareOption = computed(() =>
    this.layerKey()
      ? this.catalog.indicatorOption(parseIndicatorKey(this.compareKey() ?? ''))
      : undefined,
  );
  protected readonly compareOutline = rxResource({
    params: () => this.compareOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });

  /** The layer's period when the second indicator has it, else its latest period at this level. */
  protected readonly comparePeriod = computed<string | undefined>(() => {
    const outline = valueOf(this.compareOutline);
    const option = this.compareOption();
    const level = this.fillLevel();
    if (!outline || !option || !level || outline.datasetId !== option.dataset.id) {
      return undefined;
    }
    const periods = outline.periods(option.indicator.id, level, this.fillPlaceIds());
    const wanted = this.selectedPeriod();
    return wanted && periods.includes(wanted) ? wanted : periods.at(-1);
  });
  private readonly compareRequest = computed(
    () =>
      yearsRequest(valueOf(this.compareOutline), this.compareOption()?.dataset.id, [
        this.comparePeriod(),
      ]),
    { equal: sameYearsRequest },
  );
  protected readonly compareIndex = rxResource({
    params: () => this.compareRequest(),
    stream: ({ params }) => this.observations.request(params),
  });
  private readonly compareValues = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.compareIndex);
    const option = this.compareOption();
    const period = this.comparePeriod();
    return index && option && period && index.datasetId === option.dataset.id && index.holds(period)
      ? index.valuesAt(option.indicator.id, period, this.fillPlaceIds())
      : new Map();
  });
  /** The second indicator's values split into measurements and coverage gaps (ADR-0027). */
  private readonly compareMeasured = computed(() =>
    splitCoverageGaps(
      this.compareValues(),
      valueOf(this.compareIndex),
      this.compareOption()?.dataset,
      this.compareOption()?.indicator.id,
      this.comparePeriod(),
    ),
  );
  protected readonly compareFormat = computed(() => {
    const option = this.compareOption();
    return (v: number) =>
      formatValue(v, option?.indicator.unit ?? '', option?.indicator.decimals ?? 0);
  });

  protected readonly bivariate = computed(() => {
    if (!this.compareOption() || this.compareValues().size === 0 || this.shownValues().size === 0) {
      return null;
    }
    // Thirds of measured values only: a coverage gap on either axis leaves the place unclassified (ADR-0027).
    return bivariateClasses(this.measured().measured, this.compareMeasured().measured);
  });
  /** Set when the second indicator has nothing to show at the level being filled. */
  protected readonly compareHint = computed<string | null>(() => {
    const option = this.compareOption();
    const level = this.fillLevel();
    if (!option || !level || this.compareOutline.isLoading() || this.compareIndex.isLoading()) {
      return null;
    }
    if (this.compareOutline.error() || this.compareIndex.error()) {
      return $localize`:The second indicator of a bivariate map failed to load@@godsEye.compare.failed:${option.indicator.name}:indicator: could not be loaded.`;
    }
    return this.compareValues().size === 0
      ? $localize`:The second indicator of a bivariate map has no values at the level shown (lower-case level name)@@godsEye.compare.noValues:${option.indicator.name}:indicator: has no values by ${this.levelNoun(level)}:level:; the map shows the first indicator only.`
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
    () => this.bivariate()?.cells ?? this.shownValues(),
  );
  protected readonly mapScale = computed<ColorScale>(() =>
    this.bivariate()
      ? withCoverageGaps(
          {
            classes: [],
            noDataColor: CHART_INK.noData,
            colorFor: (cell) => (cell === undefined ? CHART_INK.noData : BIVARIATE[cell]),
          },
          mergeGaps(this.measured(), this.compareMeasured()),
        )
      : this.scale(),
  );
  protected readonly describePlace = computed<((id: string) => string[]) | null>(() => {
    if (!this.bivariate()) {
      return null;
    }
    const x = this.shownValues();
    const y = this.compareValues();
    const labels = this.bivariateLabels();
    const fx = this.formatFn();
    const fy = this.compareFormat();
    const flagX = this.flagOf();
    const flagY = flagLookup(
      valueOf(this.compareIndex),
      this.compareOption(),
      this.comparePeriod(),
    );
    // The value with the source's flag in words, as in the single-indicator tooltip.
    const text = (v: number | undefined, f: (n: number) => string, flag: string | null) =>
      v === undefined
        ? $localize`:Hover text of a place without a value on a bivariate map@@godsEye.map.noData:No data`
        : flag
          ? `${f(v)} (${flag})`
          : f(v);
    return (id: string) => [
      `${labels.x}: ${text(x.get(id), fx, flagX(id))}`,
      `${labels.y}: ${text(y.get(id), fy, flagY(id))}`,
    ];
  });

  /** Explains why the map shows the level it shows. */
  protected readonly levelHint = computed<string | null>(() => {
    const fine = this.fineLevel();
    const dataset = this.option()?.dataset;
    if (!fine || this.heldLevel()) {
      return null;
    }
    const fineName = lowerFirst(this.levelName(fine));
    if (this.wantedFillLevel() === fine && !this.fineCollection()) {
      return this.fineFailed()
        ? $localize`:The finer boundaries failed to load; the map stays at the coarser level (first level capitalised, second lower-case)@@godsEye.layers.fineFailed:${this.levelName(fine)}:fineLevel: boundaries could not be loaded; showing ${lowerFirst(this.fillLevelName())}:shownLevel:.`
        : null;
    }
    if (dataset && !dataset.geoLevels.includes(fine) && this.detailed()) {
      return $localize`:Zoomed in, but the mapped dataset has no finer level (lower-case level name)@@godsEye.layers.onlyLevel:This dataset is published by ${lowerFirst(this.fillLevelName())}:level: only.`;
    }
    if (!this.detailed() && (!dataset || dataset.geoLevels.includes(fine))) {
      return $localize`:Hint under the indicator choice (lower-case level name, e.g. municipality)@@godsEye.layers.zoomIn:Zoom in to see each ${fineName}:level:.`;
    }
    return null;
  });

  // ── Overlays and basemap ─────────────────────────────────────────────────
  protected readonly showBorders = linkedSignal({
    source: () => ({ link: { borders: this.borders() }, deps: null }),
    computation: this.writes.follow(({ borders }) => borders !== '0'),
  });
  protected readonly fillOpacity = linkedSignal({
    source: () => ({ link: { opacity: this.opacity() }, deps: null }),
    computation: this.writes.follow(({ opacity }) => parseOpacity(opacity)),
  });
  protected readonly basemapId = linkedSignal({
    source: () => ({ link: { basemap: this.basemap() }, deps: null }),
    computation: this.writes.follow<{ basemap: string | undefined }, null, string | null>(
      ({ basemap: requested }) =>
        this.basemaps.some((b) => b.id === requested)
          ? (requested ?? null)
          : (this.basemaps[0]?.id ?? null),
    ),
  });
  protected readonly basemapOption = computed(() =>
    this.basemaps.find((b) => b.id === this.basemapId()),
  );
  protected readonly basemapStyle = inject(BasemapService).styleOf(() => this.basemapOption());
  /** The slider's range (10–100 %). */
  protected readonly minOpacity = MIN_OPACITY;
  protected readonly maxOpacity = MAX_OPACITY;
  /**
   * The opacity while the slider is dragged: the map follows it once per frame (`previewOpacity`), and the link is
   * written once, when the thumb is let go (`fillOpacity`). Null when not dragging.
   */
  private readonly draggedOpacity = signal<number | null>(null);
  private opacityFrame: number | null = null;
  private pendingOpacity: number | null = null;
  protected readonly mapOpacity = computed(() =>
    this.layerKey() ? (this.draggedOpacity() ?? this.fillOpacity()) : 0,
  );

  /** The slider moves: the map takes the value on the next frame (one paint per frame, however fast the drag). */
  protected previewOpacity(value: number): void {
    if (!Number.isFinite(value)) {
      return;
    }
    this.pendingOpacity = value;
    if (this.opacityFrame !== null) {
      return;
    }
    this.opacityFrame = requestAnimationFrame(() => {
      this.opacityFrame = null;
      this.draggedOpacity.set(this.pendingOpacity);
    });
  }

  /** The thumb is let go (or a key moved it): the value goes to the link. */
  protected commitOpacity(value: number): void {
    if (this.opacityFrame !== null) {
      cancelAnimationFrame(this.opacityFrame);
      this.opacityFrame = null;
    }
    this.fillOpacity.set(value);
    this.draggedOpacity.set(null);
  }
  /**
   * With a layer, each place's outline takes its own colour at full strength (`tintOutlines`) over the faint fill;
   * with no fill the borders need ink to be visible on the basemap.
   */
  protected readonly outlineColor = computed(() => (this.layerKey() ? '#ffffff' : DARK_LINE));
  protected readonly outlineWidth = computed(() =>
    this.layerKey() ? (this.fillIsFine() ? 1 : 2) : this.fillIsFine() ? 0.5 : 1,
  );

  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);

  /** The fill indicator's sources, for its source line under the legend (UX wave: a source on every value). */
  protected readonly layerSources = computed(() => {
    const option = this.option();
    return option ? this.catalog.sources(option.dataset.sourceIds) : [];
  });
  /** The second indicator's sources, on a bivariate map. */
  protected readonly compareSources = computed(() => {
    const compare = this.compareOption();
    return compare ? this.catalog.sources(compare.dataset.sourceIds) : [];
  });
  /** The fill indicator in Explore, at the level, period and place shown here. */
  protected readonly layerExploreLink = computed(() => {
    const option = this.option();
    return option
      ? exploreLink(
          { datasetId: option.dataset.id, indicatorId: option.indicator.id },
          { level: this.fillLevel(), period: this.selectedPeriod(), place: this.selectedId() },
        )
      : null;
  });

  // ── Scenes (ADR-0043, wave 13 agent S): stored views of the catalog, opened from the layer panel ──
  /** The country's scenes, in the catalog's order. */
  protected readonly scenes = computed<readonly SceneInfo[]>(() =>
    (this.catalog.catalog()?.scenes ?? []).filter(
      (s) =>
        s.countryCode === this.geography.countryCode &&
        // Never justice with civic data, nor a categorical axis (ADR-0048).
        sceneAllowed(
          s,
          (i) =>
            this.catalog.indicatorOption({ datasetId: i.datasetId, indicatorId: i.indicatorId })
              ?.indicator,
        ),
    ),
  );
  /** The scene the link names, while the reader keeps its layers; null after any layer change or "Leave scene". */
  protected readonly activeScene = linkedSignal({
    source: () => ({ link: { scene: this.scene() }, deps: this.scenes() }),
    computation: this.writes.follow<
      { scene: string | undefined },
      readonly SceneInfo[],
      SceneInfo | null
    >(
      ({ scene }, scenes) => scenes.find((s) => s.id === scene) ?? null,
      (previous, scenes) => (previous && scenes.find((s) => s.id === previous.id)) ?? null,
    ),
  });
  /** The navigation to a scene's link while it is on its way (the URL effect waits for it); null otherwise. */
  private readonly sceneNavigation = signal<Promise<boolean> | null>(null);
  /** The layer parameters the open scene settled on (`sceneLayerSignature`); a change to them leaves the scene. */
  private sceneLayers: { readonly id: string; readonly signature: string } | null = null;

  /**
   * The map before the first scene opened from this page (its link without `scene=`/`view=`, and its camera):
   * "Leave scene" goes back to it. Null when no scene is open, or when the scene came with the link (Leave then goes
   * to the page's defaults and the whole country).
   */
  private beforeScene: { readonly query: Params; readonly view: MapView | null } | null = null;

  /** Opens a scene: its layers through the link (as a link from outside would), and the camera to its box or place. */
  protected openScene(scene: SceneInfo): void {
    // One scene after another keeps the map from before the first.
    if (!this.activeScene() && !this.beforeScene) {
      const query = Object.fromEntries(
        Object.entries(this.route.snapshot.queryParams).filter(
          ([k]) => k !== 'scene' && k !== 'view',
        ),
      );
      this.beforeScene = { query, view: this.currentView() };
    }
    // No value of the scene's link is the echo of this page's write, even one that equals what it wrote last.
    this.writes.forget();
    this.sceneLayers = null;
    this.heldLevel.set(null);
    // The card and the banner answer in this frame; the layers follow when the router hands the link back. The scene
    // id counts as this page's own write, so its echo keeps the choice (a "Leave scene" pressed meanwhile stays).
    this.activeScene.set(scene);
    this.writes.remember({ scene: scene.id });
    // Until the scene's link lands, the page writes no link of its own: one would replace the scene's on its way.
    const navigation = this.router.navigate([], {
      relativeTo: this.route,
      queryParams: sceneMapQuery(scene),
      queryParamsHandling: 'merge',
      replaceUrl: false,
    });
    this.sceneNavigation.set(navigation);
    void navigation.finally(() => {
      if (this.sceneNavigation() === navigation) {
        this.sceneNavigation.set(null);
      }
    });
    const place = scene.view.place;
    if (place) {
      this.fitTo(place);
      return;
    }
    const box = sceneBox(scene, this.bbox());
    const fine = scene.view.level === this.fineLevel();
    if (box) {
      this.map()?.fitBox(
        box,
        this.fitPadding(),
        fine ? 12 : DETAIL_ZOOM - 0.5,
        fine ? DETAIL_ZOOM : 0,
      );
    }
  }

  // ── Legend hover (UX wave): the places of the legend entry pointed at stay, the others dim ──
  protected readonly legendHighlight = signal<MapHighlight>(null);
  /** A cell of the bivariate legend pointed at (its `classHover`, `{x, y}` thirds). */
  protected onBivariateHover(cell: { readonly x: number; readonly y: number } | null): void {
    this.legendHighlight.set(bivariateHighlight(cell));
  }

  /** "Reset view": the whole country, clear of the panels, north up. */
  protected resetView(): void {
    const box = this.bbox();
    if (box) {
      this.map()?.fitBox(box, this.fitPadding());
    }
  }

  /** Hides or shows the layer panel (button, or the map's key); remembered for this tab's session. */
  protected setPanelOpen(open: boolean): void {
    this.panelOpen.set(open);
    if (!this.narrow) {
      storePanel(open ? null : 'hidden');
    }
  }

  /** The page's keys handed back by the focused map: `L` reads the live summary, `H` hides or shows the panel. */
  protected onMapKey(key: string): void {
    if (key === PANEL_KEY.keys[0]) {
      this.setPanelOpen(!this.panelOpen());
    } else {
      this.readLiveSummary();
    }
  }

  /**
   * "Leave scene" (owner, 2026-12-05: keeping the scene's layers read as "Leave does nothing"): the banner goes at
   * once, and the map goes back to how it was before the scene opened, its layers through the link (as `openScene`
   * brings the scene's) and its camera; a scene that came with the link leaves to the page's defaults.
   */
  protected leaveScene(): void {
    this.sceneLayers = null;
    this.activeScene.set(null);
    const before = this.beforeScene;
    this.beforeScene = null;
    this.writes.forget();
    this.heldLevel.set(null);
    const navigation = this.router.navigate([], {
      relativeTo: this.route,
      queryParams: before?.query ?? {},
      replaceUrl: false,
    });
    this.sceneNavigation.set(navigation);
    void navigation.finally(() => {
      if (this.sceneNavigation() === navigation) {
        this.sceneNavigation.set(null);
      }
    });
    if (!(before?.view && this.map()?.flyToView(before.view))) {
      this.resetView();
    }
  }

  // ── Live layers (ADR-0050, wave 16 agent N): feeds the browser fetches itself, never published values ──
  protected readonly liveService = inject(LiveLayerService);
  /** The catalog's live layers of the country shown (the only URLs ever fetched live). */
  protected readonly liveLayers = computed(() =>
    (this.catalog.catalog()?.live ?? []).filter(
      (l) => l.countryCode === this.geography.countryCode,
    ),
  );
  /** Live layers switched on: from the link (`live=`), then the panel. Every one is off by default. */
  protected readonly liveIds = linkedSignal({
    source: () => ({
      link: { live: this.live() },
      deps: new Set(this.liveLayers().map((l) => l.id)),
    }),
    computation: this.writes.follow<
      { live: string | undefined },
      ReadonlySet<string>,
      readonly string[]
    >(
      ({ live }, known) => [...new Set((live ?? '').split(',').filter((id) => known.has(id)))],
      (previous, known) => previous.filter((id) => known.has(id)),
    ),
  });
  /** The window asked for (`lwin=`); each layer takes it when it offers it. */
  private readonly liveWindowAsked = linkedSignal({
    source: () => ({ link: { lwin: this.lwin() }, deps: null }),
    computation: this.writes.follow<{ lwin: string | undefined }, null, string | null>(
      ({ lwin }) => lwin ?? null,
    ),
  });
  /**
   * The scheduled trains on (`trains=1`): the link sets the clock's switch; the echo of this page's write keeps the
   * switch as it is. Every change notifies, so a link from outside always reaches the switch.
   */
  private readonly trainsAsked = linkedSignal({
    source: () => ({ link: { trains: this.trains() }, deps: null }),
    computation: this.writes.follow<{ trains: string | undefined }, null, boolean>(
      ({ trains }) => trains === '1',
      () => untracked(() => this.timetable.enabled()),
    ),
    equal: () => false,
  });
  /**
   * The clock's date and time (`tdate=`, `ttime=`): the link sets what the reader chose; the echo of this page's own
   * write keeps the clock as it is. Absent or invalid = today / now.
   */
  private readonly clockAsked = linkedSignal({
    source: () => ({ link: { tdate: this.tdate(), ttime: this.ttime() }, deps: null }),
    computation: this.writes.follow<
      { tdate: string | undefined; ttime: string | undefined },
      null,
      { date: string | null; seconds: number | null }
    >(
      ({ tdate, ttime }) => ({ date: parseClockDate(tdate), seconds: parseClockTime(ttime) }),
      () =>
        untracked(() => ({
          date: this.timetable.chosenDate(),
          seconds: this.timetable.chosenSeconds(),
        })),
    ),
    equal: () => false,
  });
  private readonly trainsOn = computed(
    () => this.timetable.enabled() && this.timetable.available(),
  );
  private readonly liveHistoryChosen = signal(false);
  private readonly livePlaying = signal(false);
  /** The fill's latest published period (a modelled indicator's: the one containing this year); null without a fill. */
  private readonly liveLatest = computed(() =>
    this.option() ? (this.firstPeriod(this.periods()) ?? null) : null,
  );
  protected readonly liveLatestLabel = computed(() => {
    const latest = this.liveLatest();
    return latest ? formatPeriod(latest) : null;
  });
  /** Now: the fill shows its latest period and live layers run; History (chosen, another period, playing) pauses them. */
  protected readonly liveMode = computed<LiveMode>(() => {
    const latest = this.liveLatest();
    return !this.liveHistoryChosen() &&
      !this.livePlaying() &&
      (!latest || this.selectedPeriod() === latest)
      ? 'now'
      : 'history';
  });
  /** The states of the live layers in words, for the polite region: it changes, and is read, only when a state does. */
  protected readonly liveAnnouncement = computed(() =>
    this.liveService
      .views()
      .map((v) => stateText(v.info.title, this.liveService.stateOf(v), this.liveService.pause()))
      .join(' '),
  );
  /** The summary read on request (button or key L), in its own polite region. */
  protected readonly liveSummaryText = signal('');
  protected readonly liveKeys = computed(() =>
    this.liveService.views().length > 0 ? [PANEL_KEY, LIVE_SUMMARY_KEY] : [PANEL_KEY],
  );
  /** Each live layer on the map: rings in map ink, sized by magnitude, fading with age (never the rating palette). */
  private readonly liveFeatureLayers = computed<MapFeatureLayer[]>(() =>
    this.liveService.views().flatMap((v) => {
      if (!v.events) {
        return [];
      }
      const reference = v.lastSuccess ?? 0;
      const span = windowMillis(v.window);
      const layer: MapFeatureLayer = {
        id: LIVE_LAYER_PREFIX + v.info.id,
        kind: 'point',
        data: {
          type: 'FeatureCollection',
          features: v.events.map((e) => ({
            type: 'Feature' as const,
            id: e.id,
            properties: {
              id: e.id,
              name: e.place || magnitudeText(e.magnitude),
              mag: e.magnitude,
              depthKm: e.depthKm,
              time: e.time,
              opacity: ageOpacity(reference - e.time, span),
              layer: v.info.title,
            },
            geometry: { type: 'Point' as const, coordinates: [e.lng, e.lat] },
          })),
        },
        color: MAP_INK.line,
        sizeBy: { property: 'mag', domain: LIVE_MAGNITUDES },
        opacityBy: 'opacity',
        outlined: true,
        describe: this.describeLive,
      };
      return [layer];
    }),
  );
  /**
   * A live point's tooltip: magnitude and depth, time, layer. One function for every answer, so the map can replace
   * the points without rebuilding the layer.
   */
  private readonly describeLive = (p: Readonly<Record<string, unknown>>): readonly string[] => {
    const magnitude = typeof p['mag'] === 'number' ? p['mag'] : null;
    const depth = typeof p['depthKm'] === 'number' ? p['depthKm'] : null;
    const time = typeof p['time'] === 'number' ? p['time'] : null;
    return [
      [magnitudeText(magnitude), depthText(depth)].filter((t) => t).join(', '),
      ...(time === null ? [] : [clockText(time)]),
      String(p['layer'] ?? ''),
    ];
  };
  /** Live features as rows of the table view. */
  protected readonly liveTables = computed(() =>
    this.liveService.views().map((v) => ({
      info: v.info,
      columns: LIVE_COLUMNS,
      rows:
        v.events?.map((e) => ({
          id: e.id,
          name: e.place || magnitudeText(e.magnitude),
          cells: eventCells(e, v.lastSuccess ?? e.time),
        })) ?? null,
    })),
  );
  /** The selected place's box, for "Around here now". */
  protected readonly liveBox = computed(() => {
    const id = this.dossierPlace()?.id;
    return id && this.liveService.views().length > 0 ? this.placeBounds(id) : null;
  });
  /** The selected place's box, for "Points nearby" (wave 17): the active point layers' loaded points near it. */
  protected readonly nearbyBox = computed(() => {
    const id = this.dossierPlace()?.id;
    return id ? this.placeBounds(id) : null;
  });
  /** Feed URL → the answers whose new events have already grown their ring. */
  private readonly livePulsed = new Map<string, number>();

  protected toggleLive(change: { readonly id: string; readonly on: boolean }): void {
    const order = this.liveLayers().map((l) => l.id);
    this.liveIds.update((ids) =>
      order.filter((id) => (id === change.id ? change.on : ids.includes(id))),
    );
  }

  protected setLiveWindow(window: string): void {
    this.liveWindowAsked.set(window);
  }

  /** History | Now: Now shows the fill's latest period and runs the live layers; History pauses them. */
  protected setLiveMode(mode: LiveMode): void {
    this.liveHistoryChosen.set(mode === 'history');
    const latest = this.liveLatest();
    if (mode === 'now' && latest && this.selectedPeriod() !== latest) {
      this.selectedPeriod.set(latest);
    }
  }

  /** "Live summary" (button or key L): one sentence per layer on, read once by the polite region. */
  protected readLiveSummary(): void {
    const now = this.liveService.now();
    const views = this.liveService.views();
    const text =
      views.length === 0
        ? $localize`:Live summary when no live layer is on@@live.summary.off:No live layer is on.`
        : views
            .map((v) =>
              v.events === null
                ? stateText(v.info.title, this.liveService.stateOf(v), this.liveService.pause())
                : liveSummary(v.info.title, v.events, v.window, now),
            )
            .join(' ');
    // Emptied first, so the same summary asked twice is read twice.
    this.liveSummaryText.set('');
    setTimeout(() => this.liveSummaryText.set(text), 100);
  }

  /** Plural noun of a live table's rows ("Filter earthquakes by name"). */
  protected readonly liveRowsLabel = $localize`:Plural noun for the rows of a live table@@live.table.rows:earthquakes`;
  protected readonly liveCount = eventCount;
  /** Pictures of an overlay's kind of data and of what it draws (UX wave 2): decoration next to its name. */
  /** Dataset id → catalog category: the scene cards' pictures. */
  protected readonly datasetCategories = computed(
    () => new Map(this.catalog.datasets().map((d) => [d.id, d.category])),
  );
  protected readonly categoryIcon = categoryIcon;
  protected readonly geometryIcon = geometryIcon;

  /** The URL value of the live window: only when a layer on shows a window other than its default. */
  private liveWindowParam(): string | null {
    const view = this.liveService.views()[0];
    return view && view.window && view.window !== liveWindow(view.info, null) ? view.window : null;
  }

  // ── Map overlays (stations, events, areas; ADR-0013) ─────────────────────
  protected readonly activeOverlayIds = linkedSignal({
    source: () => ({
      link: { overlays: this.overlays() },
      deps: new Set(this.catalog.overlays().map((o) => o.id)),
    }),
    computation: this.writes.follow<
      { overlays: string | undefined },
      ReadonlySet<string>,
      readonly string[]
    >(
      ({ overlays }, known) => [
        ...new Set((overlays ?? '').split(',').filter((id) => known.has(id))),
      ],
      (previous, known) => previous.filter((id) => known.has(id)),
    ),
  });
  /** Overlay files by id, fetched the first time an overlay is switched on. */
  private readonly overlayFiles = signal<ReadonlyMap<string, OverlayState>>(new Map());
  /** Overlay id → numeric property it is coloured by (only declared measures). */
  protected readonly overlayMeasures = linkedSignal({
    source: () => ({
      link: { measures: this.measures() },
      deps: new Map(this.catalog.overlays().map((o) => [o.id, o.style.measures ?? []])),
    }),
    computation: this.writes.follow<
      { measures: string | undefined },
      ReadonlyMap<string, readonly string[]>,
      ReadonlyMap<string, string>
    >(
      ({ measures }, declared) =>
        new Map(
          [...parseMeasureRefs(measures)].filter(([overlay, property]) =>
            declared.get(overlay)?.includes(property),
          ),
        ),
    ),
  });

  /** Overlay id → the year asked for (link or panel); the year shown falls back to the latest (`overlayYear`). */
  protected readonly overlayTimes = linkedSignal({
    source: () => ({ link: { otime: this.otime() }, deps: null }),
    computation: this.writes.follow<
      { otime: string | undefined },
      null,
      ReadonlyMap<string, string>
    >(({ otime }) => parseOverlayTimes(otime)),
  });

  protected readonly overlayEntries = computed<OverlayEntry[]>(() => {
    const all = this.catalog.overlays();
    const active = this.activeOverlayIds();
    const files = this.overlayFiles();
    const chosen = this.overlayMeasures();
    const times = this.overlayTimes();
    return all.map((info) => {
      const state = files.get(info.id);
      const years = overlayYears(info);
      const year = overlayYear(years, times.get(info.id));
      const filter = yearFilter(info, year);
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
        years,
        year,
        yearCount:
          filter && typeof state === 'object'
            ? state.features.filter((f) => inYear(f, filter)).length
            : null,
      };
    });
  });

  /**
   * Active overlays drawn on the map: areas first, then points, each group in catalog order. A tiled overlay is drawn
   * from its PMTiles archive (ADR-0016) and its GeoJSON file is never downloaded.
   */
  private readonly overlayLayers = computed<MapFeatureLayer[]>(() =>
    this.overlayEntries()
      .filter(
        (e) => e.active && e.state !== 'failed' && (e.info.tiles || typeof e.state === 'object'),
      )
      .sort((a, b) => drawOrder(a.info.geometry) - drawOrder(b.info.geometry))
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
  /**
   * The overlays, then the scheduled trains (ADR-0051), which change alone while the clock is scrubbed, then the live
   * layers (ADR-0050), which change once a minute.
   */
  protected readonly featureLayers = computed<MapFeatureLayer[]>(() => [
    ...this.overlayLayers(),
    ...this.timetable.layers(),
    ...this.liveFeatureLayers(),
  ]);

  protected readonly selectedFeature = linkedSignal({
    source: () => ({ link: { feature: this.feature() }, deps: this.activeOverlayIds() }),
    computation: this.writes.follow<
      { feature: string | undefined },
      readonly string[],
      MapFeatureRef | null
    >(
      ({ feature }, active) => {
        const ref = parseFeatureRef(feature);
        return ref && active.includes(ref.layerId) ? ref : null;
      },
      (previous, active) => (previous && active.includes(previous.layerId) ? previous : null),
    ),
  });
  /** The last feature picked on the map with the properties it was drawn with (a tiled layer has no file loaded). */
  private readonly pickedFeature = signal<MapFeaturePick | null>(null);
  protected readonly selectedFeatureCard = computed(() => {
    const ref = this.selectedFeature();
    const entry = this.overlayEntries().find((e) => e.info.id === ref?.layerId);
    const file = entry?.state;
    const picked = this.pickedFeature();
    const feature =
      typeof file === 'object'
        ? file.features.find((f) => f.id === ref?.featureId)
        : picked && picked.layerId === ref?.layerId && picked.featureId === ref.featureId
          ? pickedCardFeature(picked)
          : undefined;
    return entry && feature
      ? {
          overlay: entry.info,
          feature,
          sources: this.catalog.sources(entry.info.sourceIds),
          notes: this.catalog.overlayDetails(entry.info.id)?.notes ?? [],
        }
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
    const liveSources = this.catalog.sources(
      this.liveService.views().flatMap((v) => v.info.sourceIds),
    );
    for (const source of [...overlaySources, ...liveSources]) {
      if (!sources.some((s) => s.id === source.id)) {
        sources.push(source);
      }
    }
    return sources;
  });
  /** Boundary attribution, plus "© OpenStreetMap contributors" (linked) for a dataset under its own licence (ADR-0018). */
  protected readonly fillAttribution = computed(() =>
    mapAttribution(
      this.attributionFor(this.fillLevel()),
      [this.option()?.dataset, this.compareOption()?.dataset],
      (ids) => this.catalog.sources(ids),
    ),
  );

  // ── Table view ────────────────────────────────────────────────────────────
  /** A place's name, for what the map says to screen readers. */
  protected readonly placeName = (id: string): string | undefined =>
    this.geography.entity(id)?.name;
  /** What rank 1 means for the mapped indicator (ADR-0015). */
  protected readonly rankOrder = computed(() => rankOrder(this.option()?.indicator.direction));

  /** Every place of the filled level with the mapped value, its rank and the source's flag (built only when shown). */
  protected readonly tableRows = computed<GeoValueRow[]>(() => {
    const level = this.fillLevel();
    if (!this.tableOpen() || !level) {
      return [];
    }
    const option = this.option();
    const viewed = this.viewed();
    const values = this.shownValues();
    // Coverage gaps ("none mapped", ADR-0027) get no rank.
    const ranks = new Map(
      rankedPlaceIds(this.measured().measured, option?.indicator.direction).map((id, i) => [
        id,
        i + 1,
      ]),
    );
    const fine = level === this.fineLevel();
    // Bivariate map: the second indicator's value and flag, and what each place's colour means.
    const bivariate = this.bivariate();
    const second = this.compareOption();
    const values2 = this.compareValues();
    const index2 = valueOf(this.compareIndex);
    const period2 = this.comparePeriod();
    const flagOf2 = (id: string) =>
      second && index2 && period2 && index2.datasetId === second.dataset.id
        ? valueFlag(second.dataset, index2.flag(second.indicator.id, id, period2))
        : null;
    return this.geography.atLevel(level).map((e) => {
      const cell = bivariate?.cells.get(e.id);
      return {
        id: e.id,
        name: e.name,
        detail: fine ? this.geography.entity(e.parentId)?.name : undefined,
        value: values.get(e.id) ?? null,
        rank: ranks.get(e.id) ?? null,
        flag: viewed?.flag(e.id) ?? null,
        ...(bivariate && option && second
          ? {
              value2: values2.get(e.id) ?? null,
              flag2: flagOf2(e.id),
              colour:
                cell === undefined
                  ? null
                  : {
                      text: bivariateCellText(cell, option.indicator.name, second.indicator.name),
                      short: bivariateCellShort(cell),
                      swatch: BIVARIATE[cell],
                    },
            }
          : {}),
      };
    });
  });
  /** The second indicator's column of a bivariate map's table (null on a single-indicator map). */
  protected readonly tableSecond = computed<SecondValue | null>(() => {
    const second = this.compareOption();
    return this.bivariate() && second
      ? {
          label: this.bivariateLabels().y,
          colourHeading: $localize`:Under the table's "Map colour" heading on a bivariate map, the two indicators in the order of "high / low"@@godsEye.table.thirds:(thirds: ${this.option()?.indicator.name ?? ''}:first: / ${second.indicator.name}:second:)`,
          unit: second.indicator.unit,
          decimals: second.indicator.decimals,
        }
      : null;
  });
  protected readonly tableExportContext = computed(() => {
    const o = this.option();
    const second = this.tableSecond() ? this.compareOption() : undefined;
    const part = (x: NonNullable<typeof o>, period: string | undefined) =>
      `${x.dataset.title}; ${x.indicator.name}; ${formatPeriod(period)}; ${this.catalog
        .sources(x.dataset.sourceIds)
        .map((s) => s.attribution)
        .join(' | ')}`;
    return o
      ? [
          part(o, this.selectedPeriod()),
          ...(second ? [part(second, this.comparePeriod())] : []),
        ].join(' || ')
      : '';
  });
  /** Credits of the table's CSV (ADR-0025): the mapped indicator, and the second one on a bivariate map. */
  protected readonly tableNotes = computed(() => {
    const level = this.fillLevel();
    const credit = (o: ReturnType<typeof this.option>) =>
      o
        ? datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
            appName: this.appName,
            indicatorIds: [o.indicator.id],
            levels: level ? [level] : undefined,
            levelName: (l: GeoLevel) => this.levelName(l),
          })
        : null;
    return [
      ...(this.viewed()?.notes ?? []),
      ...creditLines(
        credits(
          [credit(this.option()), this.tableSecond() ? credit(this.compareOption()) : null],
          this.appName,
        ),
      ),
    ];
  });

  /** Each active overlay's features with the properties its tooltips show. */
  protected readonly overlayTables = computed<OverlayTable[]>(() =>
    !this.tableOpen()
      ? []
      : this.overlayEntries()
          .filter((e) => e.active)
          .map((e) => {
            const shown = shownProperties(e);
            return {
              info: e.info,
              tiled: !!e.info.tiles,
              columns: shown.map((p) => p.name),
              rows:
                typeof e.state === 'object' && !e.info.tiles
                  ? e.state.features.map((f) => ({
                      id: f.id,
                      name: String(f.properties.name ?? f.id),
                      cells: shown.map((p) => propertyText(e.info, p, f.properties[p.id])),
                    }))
                  : null,
            };
          }),
  );

  protected openTable(): void {
    this.tableOpen.set(true);
    afterNextRender(() => this.tableHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  protected closeTable(): void {
    this.tableOpen.set(false);
    afterNextRender(() => (this.tableButton()?.nativeElement as HTMLElement | undefined)?.focus(), {
      injector: this.injector,
    });
  }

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
    const byName = nameCompare(this.countryContent.collation);
    return words
      .sort((a, b) => rank(a) - rank(b) || byName(a.name, b.name))
      .slice(0, MAX_SUGGESTIONS);
  });

  // ── Selected place and its dossier ────────────────────────────────────────
  /** The link's place (a former id gives its current place, ADR-0023) at a level with boundaries, then the user's. */
  protected readonly selectedId = linkedSignal({
    source: () => ({
      link: { place: this.place() },
      deps: {
        entity: this.geography.entity(this.geography.currentId(this.place())),
        levels: this.boundaryLevels(),
      },
    }),
    computation: this.writes.follow<
      { place: string | undefined },
      { entity: GeoEntity | undefined; levels: GeoLevel[] },
      string | null
    >((_, { entity, levels }) => (entity && levels.includes(entity.level) ? entity.id : null)),
  });
  protected readonly selectedEntity = computed(() => this.geography.entity(this.selectedId()));

  /** Place to move the camera to as soon as its boundary is available. */
  private readonly pendingFit = signal<string | null>(null);

  /** Datasets published at the selected place's level: everything that can describe it. */
  private readonly profileDatasets = computed<readonly DatasetInfo[]>(() => {
    const level = this.selectedEntity()?.level;
    return level ? this.catalog.datasets().filter((d) => d.geoLevels.includes(level)) : [];
  });

  /** The period the dossier shows for an indicator: the map's for the indicator on the map. */
  private readonly preferredPeriod = computed(() => {
    const option = this.option();
    const period = this.selectedPeriod();
    return (datasetId: string, indicatorId: string): string | undefined =>
      option?.dataset.id === datasetId && option.indicator.id === indicatorId ? period : undefined;
  });

  /**
   * The selected place's file (ADR-0037): every dataset's values and latest ranks in one small download. Null when the
   * catalog lists no place files for the level; the dossier then loads the datasets.
   */
  private readonly placeFileRequest = computed(
    () => {
      const entity = this.selectedEntity();
      return entity ? { level: entity.level, id: entity.id } : undefined;
    },
    { equal: (a, b) => a?.id === b?.id && a?.level === b?.level },
  );
  protected readonly placeFile = rxResource({
    params: () => this.placeFileRequest(),
    stream: ({ params }) => this.places.place(params.level, params.id),
  });

  /**
   * The datasets to load once a place is selected: every one without a place file, else only those the file cannot
   * give (the map's period for the mapped indicator when it is not the place's latest, or a dataset of another
   * version). A dataset that fails is reported, not dropped silently. Of a dataset published per year only the years
   * holding the place's latest values are loaded, plus the map's year when it is the layer's dataset (ADR-0009
   * amendment).
   */
  private readonly profileRequest = computed(
    () => {
      const entity = this.selectedEntity();
      const file = valueOf(this.placeFile);
      if (!entity || file === undefined) {
        return undefined;
      }
      const layer = this.indexRequest();
      const datasets = file
        ? placeFileGaps({
            file,
            datasets: this.profileDatasets(),
            preferredPeriod: this.preferredPeriod(),
          })
        : this.profileDatasets();
      return {
        placeId: entity.id,
        level: entity.level,
        datasets: datasets.map((d) => ({
          id: d.id,
          periods: layer?.datasetId === d.id && layer.years ? layer.years : [],
        })),
      };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  protected readonly profileIndexes = rxResource({
    params: () => this.profileRequest(),
    stream: ({ params }) =>
      params.datasets.length === 0
        ? of([])
        : forkJoin(
            params.datasets.map(({ id, periods }) =>
              this.observations.forPlace(id, params.placeId, params.level, periods).pipe(
                map((index): readonly [string, ObservationIndex | null] => [id, index]),
                catchError(() => of([id, null] as const)),
              ),
            ),
          ),
  });
  protected readonly dossierLoading = computed(
    () => this.placeFile.isLoading() || this.profileIndexes.isLoading(),
  );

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
      levelNames: Object.fromEntries(
        (this.catalog.country()?.levels ?? []).map((l) => [l.id, l.name]),
      ),
    };
  });

  protected readonly dossierGroups = computed<DossierGroup[]>(() => {
    const entity = this.selectedEntity();
    const loaded = valueOf(this.profileIndexes) ?? [];
    const file = valueOf(this.placeFile);
    if (!entity || file === undefined) {
      return [];
    }
    const indexes = new Map<string, ObservationIndex>();
    for (const [id, index] of loaded) {
      if (index) {
        indexes.set(id, index);
      }
    }
    const preferredPeriod = this.preferredPeriod();
    const fromObservations = (datasets: readonly DatasetInfo[]) =>
      placeProfile({
        placeId: entity.id,
        peerIds: new Set(this.geography.atLevel(entity.level).map((e) => e.id)),
        countryId: this.geography.countryCode,
        datasets,
        indexes,
        preferredPeriod,
      });
    // From the place file where it can say, else from the observations loaded for it (`profileRequest`).
    const groups = file
      ? this.profileDatasets().flatMap(
          (d) => placeFileGroup(file, d, preferredPeriod) ?? fromObservations([d]),
        )
      : fromObservations(this.profileDatasets());
    return groups.map((group) => ({
      ...group,
      sources: this.catalog.sources(group.dataset.sourceIds),
    }));
  });

  /**
   * The rank among places of a similar size (`bandRankWords`) of each dossier row the place file gives: the file's
   * dataset version and latest period and value match the row. None without a file (the observations path).
   */
  protected readonly dossierBandRanks = computed(() => {
    const ranks = new Map<string, string>();
    const file = valueOf(this.placeFile);
    const band = file?.peers.band;
    if (!file || !band) {
      return ranks;
    }
    for (const group of this.dossierGroups()) {
      const entry = file.datasets.find((d) => d.id === group.dataset.id);
      if (!entry || entry.version !== group.dataset.version) {
        continue;
      }
      for (const row of group.rows) {
        const latest = entry.indicators.find((i) => i.id === row.indicator.id)?.latest;
        if (!latest?.bandOf || latest.period !== row.period || latest.value !== row.value) {
          continue;
        }
        const words = bandRankWords(
          latest,
          band,
          row.indicator.direction,
          this.catalog.levelCount(file.level, latest.bandOf),
        );
        if (words) {
          ranks.set(`${group.dataset.id}/${row.indicator.id}`, words);
        }
      }
    }
    return ranks;
  });

  protected readonly failedDatasets = computed(() => {
    const loaded = valueOf(this.profileIndexes) ?? [];
    const failedIds = new Set(loaded.filter(([, index]) => !index).map(([id]) => id));
    if (this.placeFile.error() || this.profileIndexes.error()) {
      return [
        $localize`:Subject of "… could not be loaded" in the place details when no dataset could be read@@godsEye.dossier.allFailed:The datasets`,
      ];
    }
    return this.profileDatasets()
      .filter((d) => failedIds.has(d.id))
      .map((d) => d.title);
  });

  /** Parts of the opening link that could not be used, judged once everything it names has loaded. */
  protected readonly linkNotices = signal<readonly string[]>([]);
  private linkChecked = false;

  protected dismissNotices(): void {
    this.linkNotices.set([]);
  }

  /**
   * Compares the link's parameters with what the page resolved from them. Runs once, before the page rewrites the
   * URL, so every fallback (unknown layer, period, place, overlay…) is said in words instead of silently replaced.
   */
  private checkLink(): string[] {
    const notices: string[] = [];
    const layer = this.layer();
    const option = this.option();
    if (layer && layer !== NO_LAYER && this.layerKey() !== layer) {
      const shown =
        option?.indicator.name ??
        $localize`:What the map shows instead of an unknown layer from the link@@godsEye.link.noLayer:no layer`;
      notices.push(
        $localize`:Link notice; the layer from the link is unknown@@godsEye.link.badLayer:${quoted(layer)}:layer: is not a layer of this map; showing ${shown}:shown:.`,
      );
    }
    const period = this.period();
    const shownPeriod = this.selectedPeriod();
    if (period && option && (!layer || this.layerKey() === layer) && period !== shownPeriod) {
      notices.push(
        shownPeriod
          ? $localize`:Link notice; the layer has no values for the period from the link@@godsEye.link.badPeriod:${option.indicator.name}:indicator: has no values for ${quoted(period)}:period:; showing ${formatPeriod(shownPeriod)}:shown:.`
          : $localize`:Link notice; the layer has no values for the period from the link, nor for any other@@godsEye.link.badPeriodNone:${option.indicator.name}:indicator: has no values for ${quoted(period)}:period:.`,
      );
    }
    const compare = this.compare();
    if (compare && compare !== NO_LAYER && this.compareKey() !== compare) {
      notices.push(
        $localize`:Link notice; the second indicator from the link cannot be compared@@godsEye.link.badCompare:${quoted(compare)}:compare: cannot be compared with this layer; showing the layer alone.`,
      );
    }
    const place = this.place();
    // A former id (ADR-0023) opens its place; the URL is rewritten to the current id.
    if (place && this.selectedId() !== this.geography.currentId(place)) {
      notices.push(
        $localize`:Link notice; the place from the link is unknown@@godsEye.link.badPlace:${quoted(place)}:place: is not a place on this map.`,
      );
    }
    const basemap = this.basemap();
    if (basemap && this.basemapId() !== basemap) {
      const shown =
        this.basemapOption()?.label ??
        $localize`:What the map shows instead of an unknown basemap from the link, when there is none@@godsEye.link.noBasemap:none`;
      notices.push(
        $localize`:Link notice; the basemap from the link is unknown@@godsEye.link.badBasemap:${quoted(basemap)}:basemap: is not a basemap; showing ${shown}:shown:.`,
      );
    }
    const borders = this.borders();
    if (borders && borders !== '0' && borders !== '1') {
      notices.push(
        $localize`:Link notice; the borders parameter of the link is not 0 or 1@@godsEye.link.badBorders:${quoted(borders)}:borders: is not a borders setting (0 or 1); borders are shown.`,
      );
    }
    const table = this.table();
    if (table && table !== '1') {
      notices.push(
        $localize`:Link notice; the table parameter of the link is not 1@@godsEye.link.badTable:${quoted(table)}:table: is not a table setting (1); showing the map.`,
      );
    }
    const opacity = this.opacity();
    if (opacity && Number(opacity) !== this.fillOpacity()) {
      // The numbers are the link's own syntax (0.2, 0.85), so they stay machine-formatted.
      notices.push(
        $localize`:Link notice; the opacity parameter of the link (numbers as written in a link) is out of range@@mapUx.link.badOpacity:${quoted(opacity)}:opacity: is not an opacity between 0.1 and 1; using ${this.fillOpacity()}:used:.`,
      );
    }
    const view = this.view();
    if (view && !parseView(view)) {
      notices.push(
        $localize`:Link notice; the view parameter of the link is not "longitude,latitude,zoom"@@godsEye.link.badView:${quoted(view)}:view: is not a map view (longitude,latitude,zoom); showing the whole map.`,
      );
    }
    const active = new Set(this.activeOverlayIds());
    for (const id of new Set((this.overlays() ?? '').split(',').filter((o) => o))) {
      if (!active.has(id)) {
        notices.push(
          $localize`:Link notice; an overlay from the link is unknown@@godsEye.link.badOverlay:${quoted(id)}:overlay: is not an overlay of this map; left out.`,
        );
      }
    }
    const measures = this.overlayMeasures();
    for (const [overlay, property] of parseMeasureRefs(this.measures())) {
      if (!active.has(overlay) || measures.get(overlay) !== property) {
        notices.push(
          $localize`:Link notice; an overlay measure from the link is unknown@@godsEye.link.badMeasure:${quoted(`${overlay}:${property}`)}:measure: is not a measure of an overlay shown; left out.`,
        );
      }
    }
    const scene = this.scene();
    if (scene && !this.activeScene()) {
      notices.push(
        $localize`:Link notice; the scene from the link is unknown@@scenes.godsEye.badScene:${quoted(scene)}:scene: is not a scene of this map; showing the layers of the link.`,
      );
    }
    // An otime= year the overlay does not cover is shown as its latest, and said (wave 15: never a silent fallback).
    for (const problem of overlayTimeProblems(this.otime(), this.catalog.overlays())) {
      notices.push(
        problem.kind === 'year'
          ? $localize`:Link notice; the overlay shown one year at a time does not cover the year from the link; e.g. "Fire detections has no year 1850 (it covers 2001–2025); showing 2025."@@overlayPick.link.badYear:${problem.overlay.title}:overlay: has no year ${problem.year}:year: (it covers ${problem.overlay.period}:period:); showing ${problem.shown}:shown:.`
          : $localize`:Link notice; a part of the overlay years in the link is not an overlay shown one year at a time and a year@@overlayPick.link.badPart:${quoted(problem.text)}:part: is not an overlay shown one year at a time with one of its years; ignored.`,
      );
    }
    const feature = this.feature();
    if (feature && !this.selectedFeature()) {
      notices.push(
        $localize`:Link notice; the selected feature from the link is unknown@@godsEye.link.badFeature:${quoted(feature)}:feature: is not a feature of an overlay shown on this map.`,
      );
    }
    const values = option
      ? valueViewNotice(
          { values: this.values(), from: this.from(), pop: this.pop() },
          this.shownView(),
          this.viewOptions(),
          option.indicator.name,
        )
      : null;
    return values ? [...notices, values] : notices;
  }

  /** All data needed before the URL may be rewritten, so a deep link is not cut short while loading. */
  private readonly ready = computed(() => {
    if (!this.catalog.catalog() || this.geography.entities().length === 0) {
      return false;
    }
    const option = this.option();
    const compare = this.compareOption();
    return (
      (!compare || settledFor(compare.dataset.id, this.compareOutline, this.compareIndex)) &&
      (!option || settledFor(option.dataset.id, this.outline, this.index)) &&
      !this.viewExtra.isLoading()
    );
  });

  constructor() {
    // Back and forward come from outside: a link value equal to what the page wrote last is then no echo of it.
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event instanceof NavigationStart && event.navigationTrigger === 'popstate') {
        this.writes.forget();
      }
    });
    // The scheduled trains follow the link (`trains=1`) and are switched off when the page goes (the clock is shared).
    effect(() => {
      const on = this.trainsAsked();
      untracked(() => {
        if (this.timetable.enabled() !== on) {
          this.timetable.setEnabled(on);
        }
      });
    });
    effect(() => {
      const { date, seconds } = this.clockAsked();
      untracked(() => {
        if (this.timetable.chosenDate() !== date) {
          this.timetable.chosenDate.set(date);
        }
        if (this.timetable.chosenSeconds() !== seconds) {
          this.timetable.chosenSeconds.set(seconds);
        }
      });
    });
    this.destroyRef.onDestroy(() => {
      this.timetable.setEnabled(false);
      this.timetable.resetToNow();
    });
    // A feature's card shows its layer's notes, which are in the catalog's details (ADR-0044): load them on first need.
    effect(() => {
      if (this.selectedFeature()) {
        this.catalog.loadDetails();
      }
    });
    // Judge the opening link once its data has loaded, before the URL is rewritten below.
    effect(() => {
      if (this.linkChecked || !this.ready()) {
        return;
      }
      this.linkChecked = true;
      const notices = untracked(() => this.checkLink());
      if (notices.length > 0) {
        this.linkNotices.set(notices);
        this.panelOpen.set(true);
      }
    });

    // Live layers (ADR-0050): the page tells the polling service what is on, the window, the box and the time mode.
    effect(() => {
      const service = this.liveService;
      service.layers.set(this.liveLayers());
      service.activeIds.set(this.liveIds());
      service.window.set(this.liveWindowAsked());
      service.countryBox.set(this.bbox());
      service.history.set(this.liveMode() === 'history');
      // "Around here now" and "Points nearby" need the selected place's box: a tiled level's comes from its bounds file.
      const active = this.activeOverlayIds();
      const nearby = this.catalog
        .overlays()
        .some((o) => o.geometry === 'point' && active.includes(o.id));
      if (
        (this.liveIds().length > 0 || nearby) &&
        this.selectedEntity()?.level === this.fineLevel()
      ) {
        this.fineBoundsWanted.set(true);
      }
    });
    // A new live event grows one ring once (none with a layer's first answer, none under reduced motion).
    effect(() => {
      const map = this.map();
      const views = this.liveService.views();
      // Answers are counted per URL: a layer switched off or another window starts again.
      const urls = new Set(views.map((v) => v.url ?? ''));
      for (const url of [...this.livePulsed.keys()].filter((u) => !urls.has(u))) {
        this.livePulsed.delete(url);
      }
      for (const view of views) {
        const key = view.url ?? '';
        if (view.answers <= (this.livePulsed.get(key) ?? 0)) {
          continue;
        }
        this.livePulsed.set(key, view.answers);
        for (const event of view.events ?? []) {
          if (view.fresh.includes(event.id)) {
            map?.pulse(
              event.lng,
              event.lat,
              MAP_INK.line,
              pulseDiameter(event.magnitude, LIVE_MAGNITUDES),
            );
          }
        }
      }
    });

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
      const bounds = this.placeBounds(id);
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
        // The year of an active overlay by year, when it is not the latest (the default).
        otime: formatOverlayTimes(
          new Map(
            this.overlayEntries()
              .filter((e) => e.active && e.year !== null && e.year !== e.years[0])
              .map((e) => [e.info.id, e.year!]),
          ),
        ),
        table: this.tableOpen() ? '1' : null,
        // Which live layers are on and their window, never what they fetched (ADR-0050).
        live: this.liveIds().length > 0 ? this.liveIds().join(',') : null,
        lwin: this.liveIds().length > 0 ? this.liveWindowParam() : null,
        // Whether the scheduled trains are on, never the clock's date and time (ADR-0051).
        trains: this.timetable.enabled() && this.timetable.available() ? '1' : null,
        // The clock the reader chose, only while the trains are on; scenes never write these.
        tdate: this.trainsOn() ? this.timetable.chosenDate() : null,
        ttime:
          this.trainsOn() && this.timetable.chosenSeconds() !== null
            ? formatClockTime(this.timetable.chosenSeconds()!)
            : null,
        ...valueViewQuery(this.layerKey() ? this.valueView() : PUBLISHED),
      };
      // A scene's link is on its way: write nothing until it lands (this effect runs again then).
      if (this.sceneNavigation()) {
        return;
      }
      // Read here so that leaving the scene rewrites the link.
      const scene = this.activeScene();
      params['scene'] = untracked(() => this.sceneAfter(params, scene));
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
    this.releaseHold(id);
    this.selectedFeature.set(null);
    this.selectedId.update((current) => (current === id ? null : id));
  }

  protected selectFeature(ref: MapFeatureRef | MapFeaturePick): void {
    if (ref.layerId.startsWith(LIVE_LAYER_PREFIX)) {
      // A live point is not a published feature: its tooltip, the table and the summary say what it is.
      return;
    }
    this.selectedId.set(null);
    if ('properties' in ref) {
      this.pickedFeature.set(ref);
    }
    this.selectedFeature.set({ layerId: ref.layerId, featureId: ref.featureId });
  }

  /**
   * The map found the selected feature of a tiled layer in its tiles (a `feature=` link): its card can show it now. A
   * pick of the same feature by a click is kept as it is.
   */
  protected onSelectedFeatureFound(pick: MapFeaturePick): void {
    const ref = this.selectedFeature();
    const picked = this.pickedFeature();
    if (
      ref?.layerId === pick.layerId &&
      ref.featureId === pick.featureId &&
      !(picked?.layerId === pick.layerId && picked.featureId === pick.featureId)
    ) {
      this.pickedFeature.set(pick);
    }
  }

  protected toggleOverlay(id: string, on: boolean): void {
    const order = this.catalog.overlays().map((o) => o.id);
    this.activeOverlayIds.update((ids) => order.filter((o) => (o === id ? on : ids.includes(o))));
    if (!on && this.selectedFeature()?.layerId === id) {
      this.selectedFeature.set(null);
    }
  }

  /** Shows another year of an overlay by year (ADR-0045). */
  protected setOverlayYear(overlayId: string, year: string): void {
    this.overlayTimes.update((current) => new Map(current).set(overlayId, year));
  }

  /** "2025 · 7,816 points" or "2025 of 2001–2025": the year shown and, when the file is loaded, its features. */
  protected yearText(entry: OverlayEntry): string {
    const year = entry.year ?? '';
    const range = entry.info.period;
    if (entry.yearCount === null) {
      return $localize`:Under an overlay shown one year at a time, drawn from tiles; e.g. "2025 of 2001–2025"@@overlayTime.shownOf:${year}:year: of ${range}:range:`;
    }
    const count = formatNumber(entry.yearCount);
    return $localize`:Under an overlay shown one year at a time; count is its features in that year@@overlayTime.shownCount:${year}:year: · ${count}:count: in this year`;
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
  /** The theme drawn (D12): legend swatches and icons show the colours the map draws. */
  private readonly colorTheme = inject(COLOR_THEME);
  protected ink(color: string | null): string | null {
    return color === null ? null : themedColor(color, this.colorTheme());
  }

  /** The "colour by" choice that shows the overlay's own colours. */
  protected categoryName(entry: OverlayEntry): string {
    const colorBy = entry.info.style.colorBy;
    return entry.categories.length > 0
      ? (entry.info.properties.find((p) => p.id === colorBy)?.name ??
          $localize`:Overlay "Colour by" choice, its categories (when the property has no name)@@godsEye.overlay.category:Category`)
      : $localize`:Overlay "Colour by" choice, its single colour@@godsEye.overlay.oneColour:One colour`;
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

  /** The overlay's published GeoJSON, offered as a download (the whole layer; ODbL 4.6 for OSM layers, ADR-0018). */
  protected overlayDownloadUrl(info: OverlayInfo): string {
    return this.dataSource.artifactUrl(info.path);
  }

  /** Overlay whose download failed (its link shows why). */
  protected readonly overlayDownloadFailed = signal<string | null>(null);

  /**
   * Downloads the whole layer with its sources, licences and disclaimer as top-level members (RFC 7946 foreign
   * members): the file's own (ADR-0025, 2026-12-04 amendment) or the app's in the page's language (`downloadCredits`).
   * The link's own URL (the published file, with its English credits) stays for "save link as".
   */
  protected downloadOverlay(event: Event, info: OverlayInfo): void {
    event.preventDefault();
    this.overlayDownloadFailed.set(null);
    this.dataSource
      .overlay(info.id)
      .pipe(take(1))
      .subscribe({
        next: (collection) => {
          const credited = credits(
            [overlayCredit(info, this.catalog.sources(info.sourceIds))],
            this.appName,
          );
          const file = {
            type: 'FeatureCollection',
            ...downloadCredits(collection, credited),
            features: collection.features,
          };
          downloadText(`${info.id}.geojson`, JSON.stringify(file), 'application/geo+json');
        },
        error: () => this.overlayDownloadFailed.set(info.id),
      });
  }

  protected formatCount(n: number): string {
    return formatNumber(n);
  }

  /** Selects a place (from the search or the dossier) and moves the camera to it. */
  protected goToPlace(id: string): void {
    this.releaseHold(id);
    this.selectedFeature.set(null);
    this.selectedId.set(id);
    this.fitTo(id);
  }

  protected onSearchSelected(id: string, input: HTMLInputElement): void {
    input.value = '';
    this.query.set('');
    input.blur();
    this.goToPlace(id);
  }

  protected zoomToSelected(): void {
    this.fitTo(this.selectedId());
  }

  /** The fine boundaries' tiles could not be read: draw that level from its GeoJSON instead. */
  protected onBoundaryTilesFailed(url: string): void {
    if (url === this.fineTiles()?.url) {
      this.fineTilesFailed.set(true);
    }
  }

  /** Moves the camera to a place once its extent is known. */
  private fitTo(id: string | null): void {
    if (id && this.geography.entity(id)?.level === this.fineLevel()) {
      this.fineBoundsWanted.set(true);
    }
    this.pendingFit.set(id);
  }

  /** A place's extent: from its polygon (GeoJSON levels) or from the bounds file of a tiled level. */
  private placeBounds(id: string): readonly [number, number, number, number] | null {
    const county = valueOf(this.coarseBoundaries)?.features.find((f) => f.id === id);
    if (county) {
      return featureBounds(county);
    }
    const region = valueOf(this.extraBoundaries)?.features.find((f) => f.id === id);
    if (region) {
      return featureBounds(region);
    }
    const fine = this.fineCollection();
    if (!fine) {
      return null;
    }
    if (!isTiled(fine)) {
      const feature = fine.features.find((f) => f.id === id);
      return feature ? featureBounds(feature) : null;
    }
    return valueOf(this.fineBounds)?.bounds[id] ?? null;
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
    return (
      this.catalog.country()?.levels.find((l) => l.id === level)?.name ??
      $localize`:Name of a boundary level the catalog does not name@@godsEye.layers.unknownLevel:Area`
    );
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
        ? mapAttribution('', [info], (ids) => this.catalog.sources(ids))
        : this.catalog
            .sources(info.sourceIds)
            .map((s) => s.attribution)
            .join(' · '),
      // A rated value says what it means, so the colour never carries it alone.
      describe: (properties) =>
        shown.map((p) => `${p.name}: ${propertyText(info, p, properties[p.id])}`),
    };
  }

  /** The level drawn as outlines over a fill of `level`. */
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
      const area =
        entity.urban === undefined
          ? null
          : entity.urban
            ? $localize`:Place details, a municipality classed as urban@@godsEye.dossier.urban:urban`
            : $localize`:Place details, a municipality classed as rural@@godsEye.dossier.rural:rural`;
      facts.push(
        [kind, area, `${this.levelName(parent.level)} ${parent.name}`].filter(Boolean).join(' · '),
      );
    }
    const children = this.geography.children(entity.id);
    if (children.length > 0) {
      const byKind = new Map<string, number>();
      for (const child of children) {
        const kind =
          child.kind ??
          $localize`:Place details, count of sub-units without a kind ("3 other")@@godsEye.dossier.otherKind:other`;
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

  /**
   * The scene still open once the page has settled on `params`: the first settled write records the scene's layers,
   * and any later change to them (fill, period, compare, overlays, measures, value view) leaves the scene.
   */
  private sceneAfter(params: Params, scene: SceneInfo | null): string | null {
    if (!scene) {
      this.sceneLayers = null;
      return null;
    }
    const signature = sceneLayerSignature(params);
    if (this.sceneLayers?.id !== scene.id) {
      this.sceneLayers = { id: scene.id, signature };
      return scene.id;
    }
    if (this.sceneLayers.signature === signature) {
      return scene.id;
    }
    this.sceneLayers = null;
    // The reader changed a layer: the map is theirs now, "Leave" has nothing to go back to.
    this.beforeScene = null;
    this.activeScene.set(null);
    return null;
  }

  private writeUrl(params: Params): void {
    // A link to another page (a scene's "Open as a scatter") is on its way: writing this page's URL now would cancel it.
    if (this.navigatingAway()) {
      return;
    }
    const current = this.route.snapshot.queryParamMap;
    const changed = Object.entries(params).some(
      ([key, value]) => (current.get(key) ?? null) !== (value ?? null),
    );
    if (changed) {
      this.writes.remember(params);
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: params,
        replaceUrl: true,
      });
    }
  }

  /** Whether the router is navigating to another path than this page's (query-only navigations are not). */
  private navigatingAway(): boolean {
    const target = this.router.currentNavigation()?.extractedUrl;
    return (
      target !== undefined && urlPath(target) !== urlPath(this.router.parseUrl(this.router.url))
    );
  }
}

/** The primary path of a URL ("gods-eye", "analytics"), without its query. */
function urlPath(url: UrlTree): string {
  return (url.root.children['primary']?.segments ?? []).map((s) => s.path).join('/');
}

/** Properties an overlay's tooltips (and its table) show: the chosen measure first, then the first other ones. */
function shownProperties(entry: OverlayEntry): OverlayProperty[] {
  const measure = entry.measure;
  return [
    ...(measure ? [measure] : []),
    ...entry.info.properties
      .filter((p) => p.kind !== 'url' && p.id !== measure?.id)
      .slice(0, TOOLTIP_PROPERTIES),
  ];
}

/** A property's value as text; a rated value says what it means, so the colour never carries it alone. */
function propertyText(
  info: OverlayInfo,
  property: OverlayProperty,
  value: OverlayFeature['properties'][string],
): string {
  const text = overlayValueText(info, property, value);
  return property.bands && typeof value === 'number'
    ? `${text} (${lowerFirst(bandOf(property.bands, value).label)})`
    : text;
}

/** Three round values across a size domain for the size legend (e.g. 2.5–8 → 3, 5, 7). */
function sampleValues(domain: readonly [number, number]): number[] {
  const [min, max] = domain;
  const values = [min + (max - min) * 0.1, (min + max) / 2, max - (max - min) * 0.1].map((v) =>
    Math.round(v),
  );
  return [...new Set(values)];
}

/** The layer panel's state stored for this session, or null (none, or storage unavailable). */
function storedPanel(): string | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(PANEL_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storePanel(value: string | null): void {
  try {
    if (value === null) {
      sessionStorage.removeItem(PANEL_STORAGE_KEY);
    } else {
      sessionStorage.setItem(PANEL_STORAGE_KEY, value);
    }
  } catch {
    // Storage refused (private mode): the panel still opens and closes, it is only not remembered.
  }
}
