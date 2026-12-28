import { FORM_FIELD_DEFAULTS } from '../../core/config/form-field-defaults';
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
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { GeoLevel } from '../../interfaces/geography';
import { LiveLayerService } from '../../shared/live/live-layer.service';
import { formatNumber, formatPercent } from '../../core/i18n/format';
import { bivariateHighlight, MapHighlight } from '../../shared/map/map-highlight';
import {
  COMMAND_KEY,
  godsEyeKeys,
  PANEL_KEY,
  PERIOD_NEXT_KEY,
  PERIOD_PREVIOUS_KEY,
  TRAINS_KEY,
} from '../../shared/map/map-keys';
import { LIVE_SUMMARY_KEY } from '../../shared/live/live-summary';
import { GodsEyeLegendFoldComponent } from './legend-fold/gods-eye-legend-fold.component';
import { BivariateLegendComponent } from '../../shared/map/bivariate-legend/bivariate-legend.component';
import { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import { CopyLinkComponent } from '../../shared/ui/copy-link/copy-link.component';
import { FeatureTableComponent } from './feature-table/feature-table.component';
import { GeoValueTableComponent } from '../../shared/ui/geo-value-table/geo-value-table.component';
import { GodsEyeLiveComponent } from './live/gods-eye-live.component';
import { LiveNearbyComponent } from './live/live-nearby.component';
import { GodsEyeScenesComponent } from './scenes/gods-eye-scenes.component';
import { GodsEyeTimetableComponent } from './timetable/gods-eye-timetable.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { ImageExportComponent } from '../../shared/export/image-export/image-export.component';
import { IndicatorSelectComponent } from '../../shared/indicators/indicator-select/indicator-select.component';
import { LinkNoticeComponent } from '../../shared/ui/link-notice/link-notice.component';
import { PeopleBarsComponent } from '../../shared/map/people-bars/people-bars.component';
import { MapLegendComponent } from '../../shared/map/map-legend/map-legend.component';
import { NearbyPointsComponent } from '../../shared/map/nearby-points/nearby-points.component';
import { OverlayFeatureCardComponent } from './overlays/overlay-feature-card/overlay-feature-card.component';
import { PlaceDossierComponent } from './dossier/place-dossier.component';
import { SourceAttributionComponent } from '../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../shared/ui/source-chip/source-chip.component';
import { TimetableDeparturesComponent } from './timetable/timetable-departures/timetable-departures.component';
import { TimetableTableComponent } from './timetable/timetable-table/timetable-table.component';
import { ValueViewControlComponent } from '../../shared/ui/value-view-control/value-view-control.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { GodsEyeBasemap } from './gods-eye-basemap.service';
import { GodsEyeBivariate } from './gods-eye-bivariate.service';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeCamera } from './gods-eye-camera.service';
import { GodsEyeCredits } from './gods-eye-credits.service';
import { GodsEyeDossier } from './gods-eye-dossier.service';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { GodsEyeLinkNotices } from './gods-eye-link-notices.service';
import { GodsEyeLiveLayers } from './gods-eye-live-layers.service';
import { GodsEyeOverlayListComponent } from './gods-eye-overlay-list.component';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyePanels } from './gods-eye-panels.service';
import { FeatureSuggestion, GodsEyePlace } from './gods-eye-place.service';
import { GodsEyeSceneState } from './gods-eye-scene-state.service';
import { GodsEyeSelection } from './gods-eye-selection.service';
import { GodsEyeTable } from './gods-eye-table.service';
import { GodsEyeTrains } from './gods-eye-trains.service';
import { GodsEyeUrl } from './gods-eye-url.service';
import { GodsEyeValues } from './gods-eye-values.service';
import { GodsEyeViewport } from './gods-eye-viewport.service';
import { GodsEyeYearPulse } from './overlays/overlay-time/gods-eye-year-pulse.service';
import { FollowGesturesDirective } from './follow/follow-gestures.directive';
import { GodsEyeFollow } from './follow/gods-eye-follow.service';
import { GodsEyeVehicleCardComponent } from './follow/gods-eye-vehicle-card.component';
import { GodsEyeSceneFrame } from './scenes/gods-eye-scene-frame.service';
import { GodsEyeTrainDay } from './timetable/train-day/gods-eye-train-day.service';
import { GodsEyeTimelineComponent } from './timeline/gods-eye-timeline.component';
import { GodsEyeTransit } from './transit/gods-eye-transit.service';
import { GodsEyeArea } from './area/gods-eye-area.service';
import { GodsEyeAreaReportComponent } from './area/gods-eye-area-report.component';
import { GodsEyeAroundComponent } from './area/gods-eye-around.component';
import { GodsEyeAreaStepsComponent } from './area/gods-eye-area-steps.component';
import { GodsEyeAreaToolsComponent } from './area/gods-eye-area-tools.component';
import { MapPointing } from '../../shared/map/map-pointing';
import { overlayIcon } from '../../shared/indicators/thing-icons';
import { loadingOverlay, overlayNotLoaded } from './overlay-entry';
import { partialFileNote } from './overlays/overlay-file';
import { SHEET } from './panel-room';
import { GodsEyePinButtonComponent } from './pins/gods-eye-pin-button.component';
import { GodsEyePins } from './pins/gods-eye-pins.service';
import { GodsEyePinsComponent } from './pins/gods-eye-pins.component';
import { CountedInComponent } from './overlays/counted-in.component';
import { GodsEyeStationComponent } from './station/gods-eye-station.component';
import { GodsEyeStation } from './station/gods-eye-station.service';
import { GodsEyeTrip } from './trip/gods-eye-trip.service';
import { GodsEyeTripComponent } from './trip/gods-eye-trip.component';
import { GodsEyeTripEntryComponent } from './trip/gods-eye-trip-entry.component';
import { GodsEyeStop } from './transit/stop/gods-eye-stop.service';
import { GodsEyeStopComponent } from './transit/stop/gods-eye-stop.component';
import { GodsEyeLayerFinderComponent } from './finder/gods-eye-layer-finder.component';
import { GodsEyeStories } from './stories/gods-eye-stories.service';
import { GodsEyeStoriesComponent } from './stories/gods-eye-stories.component';
import { GodsEyeStoryBannerComponent } from './stories/gods-eye-story-banner.component';
import { GodsEyeTransitComponent } from './transit/gods-eye-transit.component';
import { GodsEyeTransitTableComponent } from './transit/gods-eye-transit-table.component';
import { GodsEyeCommandComponent } from './command/gods-eye-command.component';
import { GodsEyeCommands } from './command/gods-eye-commands';
import { CoordinatePoint } from './command/coordinates';
import { GodsEyeStatusStripComponent } from './status-strip/gods-eye-status-strip.component';
import { MapControlsClearanceDirective } from './map-controls-clearance.directive';
import { GodsEyeViewSummaryComponent } from './view-summary/gods-eye-view-summary.component';
import { PointedPlace } from '../../shared/pointed-place/pointed-place.service';

/**
 * God's Eye (Documentation/Research/05-gods-eye.md): one zoomable OpenStreetMap-based map with every published indicator as
 * a switchable fill layer, and a dossier with everything the datasets say about the selected place. Boundary levels,
 * layers and sources come from the catalog and the basemaps from APP_CONFIG; the whole state lives in the URL.
 *
 * The page holds the wiring: the link's inputs, the template and the effects, in the order they run. Each concern
 * lives in a feature-local service provided here (README.md in this folder): the link and its writes, the boundary
 * levels and the level filled, the indicator choice and its values, the bivariate map, overlays, live layers, the
 * scheduled trains, scenes, the dossier, the table view, the credits, the link notices and the URL written back.
 */
@Component({
  selector: 'lx-gods-eye-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MapControlsClearanceDirective,
    BivariateLegendComponent,
    ChoroplethMapComponent,
    CopyLinkComponent,
    FollowGesturesDirective,
    FeatureTableComponent,
    GeoValueTableComponent,
    GodsEyeCommandComponent,
    GodsEyeLegendFoldComponent,
    GodsEyeLiveComponent,
    GodsEyeOverlayListComponent,
    GodsEyeScenesComponent,
    CountedInComponent,
    GodsEyeStationComponent,
    GodsEyeTripComponent,
    GodsEyeTripEntryComponent,
    GodsEyeStopComponent,
    GodsEyeLayerFinderComponent,
    GodsEyeStatusStripComponent,
    GodsEyeStoriesComponent,
    GodsEyeStoryBannerComponent,
    GodsEyeTimelineComponent,
    GodsEyeTimetableComponent,
    GodsEyeTransitComponent,
    GodsEyeTransitTableComponent,
    GodsEyeAreaStepsComponent,
    GodsEyeAreaToolsComponent,
    GodsEyeAreaReportComponent,
    GodsEyeAroundComponent,
    GodsEyePinsComponent,
    GodsEyePinButtonComponent,
    GodsEyeVehicleCardComponent,
    GodsEyeViewSummaryComponent,
    IconComponent,
    ImageExportComponent,
    IndicatorSelectComponent,
    LinkNoticeComponent,
    LiveNearbyComponent,
    MapLegendComponent,
    PeopleBarsComponent,
    MatAutocompleteModule,
    MatButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconButton,
    MatInput,
    MatSelectModule,
    MatSlideToggle,
    MatSliderModule,
    NearbyPointsComponent,
    NgTemplateOutlet,
    OverlayFeatureCardComponent,
    PlaceDossierComponent,
    RouterLink,
    SourceAttributionComponent,
    SourceChipComponent,
    TimetableDeparturesComponent,
    TimetableTableComponent,
    ValueViewControlComponent,
    ViewStateComponent,
  ],
  providers: [
    PointedPlace,
    FORM_FIELD_DEFAULTS,
    // Live layers (ADR-0050) poll only while this page is open.
    LiveLayerService,
    GodsEyeLink,
    GodsEyeLevels,
    GodsEyePanels,
    GodsEyePlace,
    GodsEyeLayerChoice,
    GodsEyeBoundaries,
    GodsEyeValues,
    GodsEyeBivariate,
    GodsEyeBasemap,
    GodsEyeCamera,
    GodsEyeOverlays,
    GodsEyeLiveLayers,
    GodsEyeTrains,
    GodsEyeTransit,
    GodsEyeViewport,
    GodsEyeYearPulse,
    MapPointing,
    GodsEyeFollow,
    GodsEyeTrainDay,
    GodsEyeStation,
    GodsEyeTrip,
    GodsEyeStop,
    GodsEyeArea,
    GodsEyePins,
    GodsEyeSceneFrame,
    GodsEyeSceneState,
    GodsEyeDossier,
    GodsEyeTable,
    GodsEyeCredits,
    GodsEyeSelection,
    GodsEyeUrl,
    GodsEyeLinkNotices,
    GodsEyeStories,
  ],
  templateUrl: './gods-eye.component.html',
  styleUrl: './gods-eye.component.scss',
})
export class GodsEyeComponent {
  protected readonly partialFileNote = partialFileNote;
  protected readonly loadingOverlay = loadingOverlay;
  protected readonly overlayNotLoaded = overlayNotLoaded;
  protected readonly overlayIcon = overlayIcon;
  protected readonly sheet = SHEET;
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
  /** Kinds of features switched off in the overlays' legends: "<overlay id>:<value>~<value>", comma-separated. */
  readonly ohide = input<string>();
  /** "1" when the table view of the map is open. */
  readonly table = input<string>();
  /** The value view (`shared/url/value-view-url.ts`): `values=published|change|capita|km2`, `from`, `pop`. */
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
  /** "1" when the scheduled city transit is on (wave B, ADR-0074). */
  readonly transit = input<string>();
  /** The area of interest drawn (wave C, ADR-0075). */
  readonly area = input<string>();
  /** The watch list's pins (wave C, ADR-0075). */
  readonly pins = input<string>();
  /** "1" when the stations reached by train from the selected station are shown (ADR-0113). */
  readonly reach = input<string>();
  /** The station (its code) whose way by train is shown. */
  readonly way = input<string>();
  /** The stations (their codes) of the trip by train planned (ADR-0115). */
  readonly tfrom = input<string>();
  readonly tto = input<string>();
  readonly tby = input<string>();
  /** The city stop whose departures are shown (ADR-0116). */
  readonly stop = input<string>();

  // ── The page's state, one concern per service (named apart from the inputs above) ──
  private readonly link = inject(GodsEyeLink);
  protected readonly panels = inject(GodsEyePanels);
  protected readonly levels = inject(GodsEyeLevels);
  protected readonly placeState = inject(GodsEyePlace);
  protected readonly choice = inject(GodsEyeLayerChoice);
  protected readonly fill = inject(GodsEyeBoundaries);
  protected readonly valueState = inject(GodsEyeValues);
  protected readonly bivariate = inject(GodsEyeBivariate);
  protected readonly look = inject(GodsEyeBasemap);
  protected readonly camera = inject(GodsEyeCamera);
  protected readonly overlayState = inject(GodsEyeOverlays);
  protected readonly liveState = inject(GodsEyeLiveLayers);
  private readonly overlayPulse = inject(GodsEyeYearPulse);
  private readonly trainState = inject(GodsEyeTrains);
  /** The feature layers drawn, the box in view and the pointer (wave A, ADR-0073). */
  protected readonly viewport = inject(GodsEyeViewport);
  /** The feature pointed at in a list or on the map, marked in the other. */
  protected readonly pointing = inject(MapPointing);
  /** Scheduled city transit and the followed vehicle (wave B, ADR-0074). */
  private readonly transitState = inject(GodsEyeTransit);
  /** The area drawn and its report, the measure, and the watch list (wave C, ADR-0075). */
  protected readonly areaState = inject(GodsEyeArea);
  private readonly pinState = inject(GodsEyePins);
  protected readonly follow = inject(GodsEyeFollow);
  /** A whole day of scheduled trains (ADR-0137). */
  protected readonly trainDay = inject(GodsEyeTrainDay);
  /** The trip by train planned (ADR-0115) and the city stop chosen (ADR-0116). */
  protected readonly trip = inject(GodsEyeTrip);
  protected readonly cityStop = inject(GodsEyeStop);
  protected readonly sceneState = inject(GodsEyeSceneState);
  protected readonly dossier = inject(GodsEyeDossier);
  protected readonly tableView = inject(GodsEyeTable);
  protected readonly credits = inject(GodsEyeCredits);
  protected readonly selection = inject(GodsEyeSelection);
  private readonly url = inject(GodsEyeUrl);
  protected readonly notices = inject(GodsEyeLinkNotices);
  /** The reader's own story (ADR-0112). */
  private readonly storyState = inject(GodsEyeStories);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  protected readonly map = viewChild(ChoroplethMapComponent);
  /** The command box (wave A, ADR-0073), its actions and the page keys they share with the map. */
  private readonly commandBox = viewChild(GodsEyeCommandComponent);
  private readonly commands = new GodsEyeCommands();
  /** The map's page keys: `H`, `L` while live layers are on, then `[` `]` with periods, `T` with a timetable, `/`. */
  protected readonly pageKeys = computed(() => [
    ...this.liveState.liveKeys(),
    ...godsEyeKeys({
      periods: this.valueState.periods().length > 1,
      trains: this.commands.trainsAvailable(),
    }),
    // Wave C (ADR-0075, agent C1): M measures; A, Enter, Backspace, Escape while drawing.
    ...this.areaState.keys(),
  ]);
  private readonly tableHeading = viewChild<ElementRef<HTMLElement>>('tableHeading');
  private readonly tableButton = viewChild('tableButton', { read: ElementRef });
  private readonly panelHeading = viewChild<ElementRef<HTMLElement>>('panelHeading');
  private readonly layersButton = viewChild('layersButton', { read: ElementRef });
  private readonly mapElement = viewChild(ChoroplethMapComponent, { read: ElementRef });
  protected readonly percent = (value: number): string => formatPercent(value);

  // ── Legend hover (UX wave): the places of the legend entry pointed at stay, the others dim ──
  protected readonly legendHighlight = signal<MapHighlight>(null);

  constructor() {
    this.link.bind(this);
    this.camera.bind(this.map);
    this.panels.bindCard(
      () =>
        !!this.placeState.selectedId() ||
        !!this.overlayState.selectedFeature() ||
        !!this.follow.selected() ||
        this.trip.open() ||
        this.cityStop.open() ||
        this.areaState.cardOpen(),
    );
    // Back and forward come from outside: a link value equal to what the page wrote last is then no echo of it.
    this.url.followBackForward();
    // The scheduled trains follow the link (`trains=1`) and are switched off when the page goes (the clock is shared).
    effect(() => this.trainState.followSwitch());
    effect(() => this.trainState.followClock());
    effect(() => this.transitState.followSwitch());
    effect(() => this.areaState.followLink());
    effect(() => this.pinState.followLink());
    this.destroyRef.onDestroy(() => this.trainState.switchOff());
    // A feature's card shows its layer's notes, which are in the catalog's details (ADR-0044): load them on first need.
    effect(() => this.overlayState.loadCardNotes());
    // Judge the opening link once its data has loaded, before the URL is rewritten below.
    effect(() => this.notices.checkOnce());
    effect(() => this.notices.checkClockDate());
    effect(() => this.notices.checkTripAndStop());
    effect(() => void this.storyState.followLink());
    // Live layers (ADR-0050): the page tells the polling service what is on, the window, the box and the time mode.
    effect(() => this.liveState.configure());
    // A new live event grows one ring once (none with a layer's first answer, none under reduced motion).
    effect(() => this.liveState.pulseNewEvents());
    // Another year of an overlay by year, chosen or played: one ring around each of its features.
    effect(() => this.overlayPulse.pulseYears());
    // A feature selected from the search, a pin or a link: its layer shows the year it is of.
    effect(() => this.overlayState.showSelectedYear());
    // Fetch each overlay file the first time it is switched on; a failure is shown in the panel.
    effect(() => this.overlayState.fetchActiveFiles());
    // Fetch the fine boundaries once they are drawn or a place at that level is selected (latched).
    effect(() => this.fill.wantFineWhenNeeded());
    // Fit the camera to a place chosen from the search or the dossier, or named by a link without a view, once its
    // polygon is loaded. The box in view is read so that it runs again once the map can move (boundaries kept from
    // another page come before the map).
    effect(() => this.camera.frameLinkedPlace());
    // The same for a scene that names no area: its values choose it (ADR-0136).
    effect(() => this.sceneState.frameLinked());
    effect(() => {
      this.viewport.box();
      this.camera.fitPending();
    });
    // The whole state to the link, once the data it names has loaded.
    effect(() => this.url.writeState());
  }

  /** "Loading municipality boundaries…", while the finer level's GeoJSON downloads. */
  protected loadingBoundaries(level: GeoLevel | null): string {
    return $localize`:Shown while the finer boundaries load (lower-case level name)@@godsEye.layers.loadingBoundaries:Loading ${this.levels.levelNoun(level)}:level: boundaries…`;
  }

  protected formatCount(n: number): string {
    return formatNumber(n);
  }

  /** A cell of the bivariate legend pointed at (its `classHover`, `{x, y}` thirds). */
  protected onBivariateHover(cell: { readonly x: number; readonly y: number } | null): void {
    this.legendHighlight.set(bivariateHighlight(cell));
  }

  /** The timeline's period player started (true) or paused or stopped (false): holds the level filled (History), or not. */
  protected onPlaying(playing: boolean): void {
    this.fill.hold(playing);
    this.liveState.livePlaying.set(playing);
  }

  /**
   * The page's keys handed back by the focused map: `H` hides or shows the panel, `L` reads the live summary, `[` and
   * `]` step the period, `T` switches the scheduled trains, `/` opens the command box. What a key changed is said once.
   */
  protected onMapKey(key: string): void {
    switch (key) {
      case PANEL_KEY.keys[0]:
        this.onPanelKey();
        break;
      case LIVE_SUMMARY_KEY.keys[0]:
        this.liveState.readLiveSummary();
        break;
      case PERIOD_PREVIOUS_KEY.keys[0]:
      case PERIOD_NEXT_KEY.keys[0]:
        this.stepPeriod(key === PERIOD_NEXT_KEY.keys[0]);
        break;
      case TRAINS_KEY.keys[0]:
        this.commandBox()?.say(
          this.commands.toggleTrains()
            ? $localize`:Said by a screen reader after the T key@@command.keys.trainsOn:Scheduled trains on`
            : $localize`:Said by a screen reader after the T key@@command.keys.trainsOff:Scheduled trains off`,
        );
        break;
      case COMMAND_KEY.keys[0]:
        this.commandBox()?.open();
        break;
      default:
        // Wave C (ADR-0075, agent C1): the drawing keys.
        this.areaState.onKey(key);
    }
  }

  /** `[` or `]` on the map: the period before or after, said once; at either end, that there is none. */
  private stepPeriod(later: boolean): void {
    const moved = this.commands.stepPeriod(later);
    const period = this.commands.periodLabel();
    this.commandBox()?.say(
      moved
        ? $localize`:Said by a screen reader after the period keys; period is the period now shown@@command.keys.period:Period ${period}:period:`
        : later
          ? $localize`:Said by a screen reader when ] is pressed on the latest period@@command.keys.latest:${period}:period: is the latest period`
          : $localize`:Said by a screen reader when [ is pressed on the earliest period@@command.keys.earliest:${period}:period: is the earliest period`,
    );
  }

  /**
   * A line of the place search: a place (its id), typed coordinates (fly there, select the place holding it), or an
   * overlay's feature (switch its layer on, select it, fly there; ADR-0075).
   */
  protected onSearchSelected(
    value: string | CoordinatePoint | FeatureSuggestion,
    input: HTMLInputElement,
  ): void {
    input.value = '';
    this.placeState.query.set('');
    input.blur();
    if (typeof value === 'string') {
      this.selection.goToPlace(value);
    } else if ('kind' in value) {
      this.selection.goToFeature(value);
    } else {
      this.commands.goToPoint(value);
    }
    this.uncoverMap();
  }

  /**
   * A place or a feature was chosen in the layer panel, whose card opens now. On a narrow screen the panel and the card
   * together cover the map: the panel closes, and the reader goes on from the map.
   */
  protected uncoverMap(): void {
    if (this.panels.narrow()) {
      this.panels.setPanelOpen(false);
      // After the search field has taken the focus back from its list.
      afterNextRender(() => this.focusMap(), { injector: this.injector });
    }
  }

  protected openTable(): void {
    this.panels.tableOpen.set(true);
    this.focusNext(() => this.tableHeading());
  }

  protected closeTable(): void {
    this.panels.tableOpen.set(false);
    this.focusNext(() => this.tableButton());
  }

  /** The panel's own buttons, which go with it: focus follows to what takes their place (the map's `H` keeps it). */
  protected showPanel(): void {
    this.panels.setPanelOpen(true);
    this.focusNext(() => this.panelHeading());
  }

  protected hidePanel(): void {
    this.panels.setPanelOpen(false);
    this.focusNext(() => this.layersButton());
  }

  /** `H` hides or shows the layer panel; while the table has its place, it brings the panel back. */
  private onPanelKey(): void {
    const table = this.panels.tableOpen();
    this.panels.tableOpen.set(false);
    this.panels.setPanelOpen(table || !this.panels.panelOpen());
  }

  /** A card on the right closed by its button: the reader goes on from the map. */
  protected closeDossier(): void {
    this.placeState.selectedId.set(null);
    this.focusMap();
  }

  protected closeTrip(): void {
    this.trip.close();
    this.focusMap();
  }

  protected closeStop(): void {
    this.cityStop.close();
    this.focusMap();
  }

  protected closeAround(): void {
    this.areaState.closeReport();
    this.focusMap();
  }

  protected closeFeature(): void {
    this.overlayState.selectedFeature.set(null);
    this.focusMap();
  }

  protected focusMap(): void {
    const map = this.mapElement()?.nativeElement as HTMLElement | undefined;
    map?.querySelector<HTMLElement>('canvas')?.focus({ preventScroll: true });
  }

  /** A vehicle's card closed: the list it was followed from takes the focus itself; without one the map has it. */
  protected focusMapIfLost(): void {
    afterNextRender(
      () => {
        const active = document.activeElement;
        if (!active || active === document.body || active.closest('lx-gods-eye-vehicle-card')) {
          this.focusMap();
        }
      },
      { injector: this.injector },
    );
  }

  /** Focuses an element once the page has drawn it. */
  private focusNext(element: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => element()?.nativeElement.focus(), { injector: this.injector });
  }
}
