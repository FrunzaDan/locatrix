import { FORM_FIELD_DEFAULTS } from '../../core/config/form-field-defaults';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { BasemapService } from '../../shared/map/basemap.service';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { themedColor } from '../../core/theme/palette';
import { COLOR_THEME } from '../../core/theme/theme.service';
import { GeoLevel } from '../../interfaces/geography';
import { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import { PeopleBarsComponent } from '../../shared/map/people-bars/people-bars.component';
import { CopyLinkComponent } from '../../shared/ui/copy-link/copy-link.component';
import { SaveViewComponent } from '../../shared/ui/save-view/save-view.component';
import { EntityPanelComponent } from './entity-panel/entity-panel.component';
import { GeoValueTableComponent } from '../../shared/ui/geo-value-table/geo-value-table.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { ImageExportComponent } from '../../shared/export/image-export/image-export.component';
import { IndicatorDescriptionComponent } from '../../shared/indicators/indicator-description/indicator-description.component';
import { IndicatorSelectComponent } from '../../shared/indicators/indicator-select/indicator-select.component';
import { LinkNoticeComponent } from '../../shared/ui/link-notice/link-notice.component';
import { AnalyticsLinksComponent } from '../../shared/ui/analytics-links/analytics-links.component';
import { OpenInComponent } from '../../shared/ui/open-in/open-in.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { PeriodPlayerComponent } from '../../shared/ui/period-player/period-player.component';
import { SourceAttributionComponent } from '../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../shared/ui/source-chip/source-chip.component';
import { ValueFlagComponent } from '../../shared/ui/value-flag/value-flag.component';
import { ValueViewControlComponent } from '../../shared/ui/value-view-control/value-view-control.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { ExploreExport } from './explore-export.service';
import { ExploreLinkSync } from './explore-link-sync.service';
import { ExploreMap } from './explore-map.service';
import { ExplorePlacePanel } from './explore-place-panel.service';
import { ExploreQuery } from './explore-query.service';
import { ExploreRankings } from './explore-rankings.service';
import { ExploreSelection } from './explore-selection.service';
import { ExploreValues } from './explore-values.service';
import { ExploreWords } from './explore-words.service';
import { DrawBarComponent } from './draw/draw-bar.component';
import { ExploreDraw, uniqueSources } from './draw/explore-draw.service';
import { ExploreSwipe } from './swipe/explore-swipe.service';
import { SwipeBarComponent } from './swipe/swipe-bar.component';
import { SwipeMapComponent } from './swipe/swipe-map.component';
import { firstValueFrom } from 'rxjs';
import { PlaceStore } from '../../core/stores/place-store.service';
import { isCategorical, rankDirection } from '../../shared/indicators/indicator-traits';
import type { HoverTrendOf } from '../../shared/map/choropleth-map/map-spots';
import { placeTrend } from './explore-hover';
import { ExploreTopBottomComponent } from './top-bottom/explore-top-bottom.component';
import { PlaceNames } from '../../shared/geography/place-names';
import { PointedPlace } from '../../shared/pointed-place/pointed-place.service';

/**
 * Map Explorer: pick an indicator and period, map it by the coarse boundary level or, where the dataset and the
 * boundaries exist, by the fine one or a level above the coarse one (`shared/map/map-levels.ts`, ADR-0035); inspect an
 * entity's trend and drill into the fine places of a coarse one.
 * Boundary levels and their names come from the catalog (plurals from the country content, ADR-0063), never from
 * here. The view is in the query (`shared/url/explore-url-state.ts`): `dataset`, `indicator`, `level`, `period`, `place`;
 * once the data has loaded the page judges the opening link (a notice for each part it could not use) and rewrites the
 * URL in place to what it shows, so "Copy link" reopens exactly this view. The main indicator's values are read only
 * through the value view (`shared/analytics/value-view.ts`, wave 11; `values`, `from`, `pop` in the URL): as published, or
 * computed and marked. "Compare" turns on the swipe map (`swipe/`, ADR-0080): a second map under a divider shows an
 * earlier period or another indicator; `swipe` and `split` in the URL. "People" over the map (`draw/`, ADR-0134) draws
 * places as circles sized by their people; `draw` in the URL.
 */
@Component({
  selector: 'lx-explore-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CopyLinkComponent,
    ExploreTopBottomComponent,
    SaveViewComponent,
    LinkNoticeComponent,
    RouterLink,
    MatButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    IndicatorSelectComponent,
    MatTabsModule,
    IconComponent,
    PageHeaderComponent,
    ChoroplethMapComponent,
    PeopleBarsComponent,
    EntityPanelComponent,
    IndicatorDescriptionComponent,
    GeoValueTableComponent,
    SourceAttributionComponent,
    SourceChipComponent,
    AnalyticsLinksComponent,
    OpenInComponent,
    ViewStateComponent,
    ValueFlagComponent,
    ValueViewControlComponent,
    PeriodPlayerComponent,
    ImageExportComponent,
    SwipeMapComponent,
    SwipeBarComponent,
    DrawBarComponent,
  ],
  providers: [
    PointedPlace,
    FORM_FIELD_DEFAULTS,
    ExploreQuery,
    ExploreSelection,
    ExploreValues,
    ExploreWords,
    ExploreMap,
    ExploreRankings,
    ExplorePlacePanel,
    ExploreExport,
    ExploreLinkSync,
    ExploreSwipe,
    ExploreDraw,
  ],
  templateUrl: './explore.component.html',
  styleUrl: './explore.component.scss',
})
export class ExploreComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly theme = inject(COLOR_THEME);
  private readonly defaultBasemap = inject(APP_CONFIG).basemaps[0];
  /** The default basemap (ADR-0019), or boundaries only. */
  protected readonly basemapStyle = inject(BasemapService).styleOf(() => this.defaultBasemap);

  // The page's state lives in the feature-local services below (provided per page); this class binds the router's
  // inputs to them and gives the template its names.
  private readonly query = inject(ExploreQuery);
  private readonly selection = inject(ExploreSelection);
  private readonly valueState = inject(ExploreValues);
  private readonly words = inject(ExploreWords);
  private readonly layers = inject(ExploreMap);
  private readonly rankings = inject(ExploreRankings);
  private readonly placePanel = inject(ExplorePlacePanel);
  private readonly exports = inject(ExploreExport);
  private readonly linkSync = inject(ExploreLinkSync);
  private readonly swipeState = inject(ExploreSwipe);
  private readonly draws = inject(ExploreDraw);

  /** Query params (router input binding). */
  readonly dataset = input<string>();
  readonly indicator = input<string>();
  readonly level = input<string>();
  readonly period = input<string>();
  readonly place = input<string>();
  /** The category filter (`category=<id>`) and the drill-down tab (`tab=uat`); named by their query keys. */
  readonly category = input<string>();
  readonly tab = input<string>();
  /** The value view (`shared/url/value-view-url.ts`): `values=published|change|capita|km2`, `from`, `pop`. */
  readonly values = input<string>();
  readonly from = input<string>();
  readonly pop = input<string>();
  /** The swipe map (`swipe/swipe-state.ts`, ADR-0080): `swipe=<period>` or `swipe=<dataset>.<indicator>`, `split`. */
  readonly swipe = input<string>();
  readonly split = input<string>();
  /** `draw=people`: circles sized by people instead of areas (ADR-0134). */
  readonly draw = input<string>();

  protected readonly map = viewChild(ChoroplethMapComponent);
  private readonly sideHeading = viewChild<ElementRef<HTMLElement>>('sideHeading');
  private readonly compareButton = viewChild('compareButton', { read: ElementRef<HTMLElement> });
  private readonly injector = inject(Injector);

  constructor() {
    this.query.connect({
      dataset: this.dataset,
      indicator: this.indicator,
      level: this.level,
      period: this.period,
      place: this.place,
      category: this.category,
      tab: this.tab,
      values: this.values,
      from: this.from,
      pop: this.pop,
      swipe: this.swipe,
      split: this.split,
      draw: this.draw,
    });
    this.layers.connect(this.map);
  }

  // ── What is shown: category, indicator, level, period, place and tab ──
  protected readonly categories = this.selection.categories;
  protected readonly categoryShown = this.selection.categoryShown;
  protected readonly indicatorGroups = this.selection.indicatorGroups;
  protected readonly indicatorKey = this.selection.indicatorKey;
  protected readonly option = this.selection.option;
  protected readonly sources = this.selection.sources;
  protected readonly levelOptions = this.selection.levelOptions;
  protected readonly mapLevel = this.selection.mapLevel;
  protected readonly placeIds = this.selection.placeIds;
  protected readonly isFine = this.selection.isFine;
  protected readonly hasUatData = this.selection.hasUatData;
  protected readonly outline = this.selection.outline;
  protected readonly index = this.selection.index;
  protected readonly periods = this.selection.periods;
  protected readonly periodOptions = this.selection.periodOptions;
  protected readonly selectedPeriod = this.selection.selectedPeriod;
  protected readonly selectedId = this.selection.selectedId;
  protected readonly tabShown = this.selection.tabShown;
  protected readonly countryName = this.selection.countryName;
  protected readonly selectEntity = this.selection.selectEntity.bind(this.selection);
  protected readonly selectPeriod = this.selection.selectPeriod.bind(this.selection);
  protected readonly setIndicator = this.selection.setIndicator.bind(this.selection);
  protected readonly setLevel = this.selection.setLevel.bind(this.selection);
  protected readonly setCategory = this.selection.setCategory.bind(this.selection);

  /** Closes the place panel; its focused button goes with it, so focus moves to the heading that takes its place. */
  protected clearSelection(): void {
    this.selectedId.set(null);
    afterNextRender(() => this.sideHeading()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  // ── The values: value view, colour scale, number format, period player ──
  protected readonly viewOptions = this.valueState.viewOptions;
  protected readonly valueView = this.valueState.valueView;
  protected readonly viewExtra = this.valueState.viewExtra;
  protected readonly viewed = this.valueState.viewed;
  protected readonly shownValues = this.valueState.shownValues;
  protected readonly scale = this.valueState.scale;
  protected readonly scaleRange = this.valueState.scaleRange;
  protected readonly playing = this.valueState.playing;
  protected readonly unit = this.valueState.unit;
  protected readonly decimals = this.valueState.decimals;
  protected readonly formatFn = this.valueState.formatFn;
  protected readonly nationalValue = this.valueState.nationalValue;
  /** How many places have a measured value: what the links into Analytics need (ADR-0125). */
  protected readonly measuredCount = computed(() => this.valueState.measured().measured.size);
  protected readonly playBusy = this.valueState.playBusy;
  protected readonly playPrepare = this.valueState.playPrepare;
  protected readonly setValueView = this.valueState.setValueView.bind(this.valueState);

  // ── Words: subtitle, labels, level names in a sentence ──
  protected readonly levelHint = this.words.levelHint;
  protected readonly levelInstead = this.selection.levelInstead;
  protected readonly levelInsteadLabel = this.words.levelInsteadLabel;
  protected readonly periodLabel = this.words.periodLabel;
  protected readonly rankOrder = this.words.rankOrder;
  /** What the map's ranks follow: none for a total (ADR-0097). */
  protected readonly ranksBy = computed(() => rankDirection(this.valueState.scaleIndicator()));
  protected readonly tableNote = this.words.tableNote.bind(this.words);
  protected readonly kindNote = this.words.kindNote;
  protected readonly legendTitle = this.words.legendTitle;
  protected readonly valueName = this.words.valueName;
  protected readonly levelNoun = this.words.levelNoun;
  protected readonly placesLabel = this.words.placesLabel;
  protected readonly placesNoun = this.words.placesNoun;
  /** The name "Save view" offers: indicator, level and period. */
  protected readonly saveName = computed(() => {
    const o = this.option();
    return o
      ? [o.indicator.name, this.selection.levelName(this.mapLevel()), this.periodLabel()]
          .filter(Boolean)
          .join(', ')
      : '';
  });
  /** A place's recent trend on its hover card, from its place file (idea 1); none for a categorical indicator. */
  protected readonly hoverTrend = computed<HoverTrendOf | null>(() => {
    const o = this.option();
    const level = this.mapLevel();
    if (!o || !level || isCategorical(o.indicator)) {
      return null;
    }
    return (id) =>
      firstValueFrom(this.placeFiles.place(level, id)).then((f) =>
        placeTrend(f, o.dataset.id, o.indicator.id),
      );
  });
  protected readonly hoverHint = $localize`:Last line of a place's hover card on Explore's map@@hoverCard.explore.hint:Click for its details`;
  private readonly placeFiles = inject(PlaceStore);
  protected readonly fineNoun = this.words.fineNoun;
  protected readonly fineNounOne = this.words.fineNounOne;
  protected readonly subtitle = this.words.subtitle;
  protected readonly mapLabel = this.words.mapLabel;
  protected readonly drillLabel = this.words.drillLabel;
  protected readonly selectedCountyName = this.words.selectedCountyName;
  protected readonly indicatorRef = this.words.indicatorRef;
  protected readonly datasetPage = this.words.datasetPage;

  // ── The map layers and the camera ──
  protected readonly boundaries = this.layers.boundaries;
  protected readonly overlay = this.layers.overlay;
  protected readonly boundaryCollection = this.layers.boundaryCollection;
  protected readonly loadingMessage = this.layers.loadingMessage;
  protected readonly bbox = this.layers.bbox;
  protected readonly boundaryAttribution = this.layers.boundaryAttribution;
  protected readonly onBoundaryTilesFailed = this.layers.onBoundaryTilesFailed.bind(this.layers);
  protected readonly selectFromTable = this.layers.selectFromTable.bind(this.layers);

  // ── The tables under the map ──
  protected readonly rankingRows = this.rankings.rankingRows;
  /** Top and bottom: the ranks its moves are counted from, and why there are none across a change of method. */
  protected readonly rankMoves = this.rankings.rankMoves;
  protected readonly uatRows = this.rankings.uatRows;
  protected readonly uatView = this.rankings.uatView;
  protected readonly uatNotice = this.rankings.uatNotice;
  protected readonly tableDetails = this.rankings.details;
  protected readonly uatDetails = this.rankings.uatDetails;
  protected readonly uatReference = this.rankings.uatReference;

  // ── The selected place's side panel ──
  protected readonly flagOf = this.placePanel.flagOf;
  protected readonly nationalFlag = this.placePanel.nationalFlag;
  protected readonly selectedDetail = this.placePanel.selectedDetail;
  protected readonly selectedDistribution = this.placePanel.selectedDistribution;
  protected readonly bandRank = this.placePanel.bandRank;

  // ── Downloads ──
  protected readonly exporting = this.exports.exporting;
  protected readonly exportFailed = this.exports.exportFailed;
  protected readonly exportGeoJson = this.exports.exportGeoJson.bind(this.exports);
  protected readonly exportContext = this.exports.exportContext;
  protected readonly exportNotes = this.exports.exportNotes;
  protected readonly exportName = this.exports.exportName;
  protected readonly municipalityNotes = this.exports.municipalityNotes;
  protected readonly imageFooter = this.exports.imageFooter;

  // ── The swipe map (ADR-0080) ──
  protected readonly swipeOn = this.swipeState.on;
  protected readonly canCompare = this.swipeState.canCompare;
  /** The sources of both sides while comparing two indicators, else the indicator's; with circles, their people's too. */
  protected readonly creditSources = computed(() =>
    uniqueSources([...this.swipeState.sources(), ...this.draws.sources()]),
  );
  /** The places as circles sized by their people; null: as areas. */
  protected readonly circles = this.draws.circles;
  protected readonly mapZoom = this.draws.zoom;
  /** The page map's colours: one scale over both periods while comparing two, else the page's. */
  protected readonly mapScale = computed(() => this.swipeState.rightScale() ?? this.scale());
  /** The bars of the top and bottom places take the map's colours, in the theme on screen. */
  protected readonly barColor = computed(() => {
    const scale = this.mapScale();
    const theme = this.theme();
    return (value: number) => themedColor(scale.colorFor(value), theme);
  });
  /** The legend entry pointed at in the comparison's legends, on the page's map (the right side). */
  protected readonly swipeHighlight = this.swipeState.rightHighlight;
  /** Where the divider stands: the page's map keeps its key hints right of it. */
  protected readonly swipeSplit = this.swipeState.split;
  /** "Stop comparing" goes with its bar: focus returns to the button that started the comparison. */
  protected focusCompare(): void {
    this.compareButton()?.nativeElement.focus({ preventScroll: true });
  }
  protected toggleSwipe(): void {
    if (this.swipeState.on()) {
      this.swipeState.stop();
    } else {
      this.swipeState.start();
    }
  }

  // ── The opening link ──
  protected readonly linkNotices = this.linkSync.linkNotices;
  protected readonly dismissNotices = this.linkSync.dismissNotices.bind(this.linkSync);

  protected levelName(level: GeoLevel | null | undefined): string {
    return this.selection.levelName(level);
  }

  /** A category's display name in the build's language, from the catalog. */
  protected categoryName(id: string): string {
    return this.catalog.categoryName(id);
  }

  /** A place's name, for what the map says to screen readers. */
  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);
}
