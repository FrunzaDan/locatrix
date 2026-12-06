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
import { PANEL_KEY } from '../../shared/map/map-keys';
import { BivariateLegendComponent } from './bivariate-legend/bivariate-legend.component';
import {
  ChoroplethMapComponent,
  MapFeatureLayer,
} from '../../shared/map/choropleth-map/choropleth-map.component';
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
import { MapLegendComponent } from '../../shared/map/map-legend/map-legend.component';
import { NearbyPointsComponent } from '../../shared/map/nearby-points/nearby-points.component';
import { OverlayFeatureCardComponent } from './overlays/overlay-feature-card/overlay-feature-card.component';
import { PeriodPlayerComponent } from '../../shared/ui/period-player/period-player.component';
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
import { GodsEyePlace } from './gods-eye-place.service';
import { GodsEyeSceneState } from './gods-eye-scene-state.service';
import { GodsEyeSelection } from './gods-eye-selection.service';
import { GodsEyeTable } from './gods-eye-table.service';
import { GodsEyeTrains } from './gods-eye-trains.service';
import { GodsEyeUrl } from './gods-eye-url.service';
import { GodsEyeValues } from './gods-eye-values.service';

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
    BivariateLegendComponent,
    ChoroplethMapComponent,
    CopyLinkComponent,
    FeatureTableComponent,
    GeoValueTableComponent,
    GodsEyeLiveComponent,
    GodsEyeOverlayListComponent,
    GodsEyeScenesComponent,
    GodsEyeTimetableComponent,
    IconComponent,
    ImageExportComponent,
    IndicatorSelectComponent,
    LinkNoticeComponent,
    LiveNearbyComponent,
    MapLegendComponent,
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
    OverlayFeatureCardComponent,
    PeriodPlayerComponent,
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
    GodsEyeSceneState,
    GodsEyeDossier,
    GodsEyeTable,
    GodsEyeCredits,
    GodsEyeSelection,
    GodsEyeUrl,
    GodsEyeLinkNotices,
  ],
  templateUrl: './gods-eye.component.html',
  styleUrl: './gods-eye.component.scss',
})
export class GodsEyeComponent {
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
  private readonly trainState = inject(GodsEyeTrains);
  protected readonly sceneState = inject(GodsEyeSceneState);
  protected readonly dossier = inject(GodsEyeDossier);
  protected readonly tableView = inject(GodsEyeTable);
  protected readonly credits = inject(GodsEyeCredits);
  protected readonly selection = inject(GodsEyeSelection);
  private readonly url = inject(GodsEyeUrl);
  protected readonly notices = inject(GodsEyeLinkNotices);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  protected readonly map = viewChild(ChoroplethMapComponent);
  private readonly tableHeading = viewChild<ElementRef<HTMLElement>>('tableHeading');
  private readonly tableButton = viewChild('tableButton', { read: ElementRef });
  protected readonly percent = (value: number): string => formatPercent(value);

  /**
   * The overlays, then the scheduled trains (ADR-0051), which change alone while the clock is scrubbed, then the live
   * layers (ADR-0050), which change once a minute.
   */
  protected readonly featureLayers = computed<MapFeatureLayer[]>(() => [
    ...this.overlayState.overlayLayers(),
    ...this.trainState.layers(),
    ...this.liveState.liveFeatureLayers(),
  ]);

  // ── Legend hover (UX wave): the places of the legend entry pointed at stay, the others dim ──
  protected readonly legendHighlight = signal<MapHighlight>(null);

  constructor() {
    this.link.bind(this);
    this.camera.bind(this.map);
    // Back and forward come from outside: a link value equal to what the page wrote last is then no echo of it.
    this.url.forgetOnBackForward();
    // The scheduled trains follow the link (`trains=1`) and are switched off when the page goes (the clock is shared).
    effect(() => this.trainState.followSwitch());
    effect(() => this.trainState.followClock());
    this.destroyRef.onDestroy(() => this.trainState.switchOff());
    // A feature's card shows its layer's notes, which are in the catalog's details (ADR-0044): load them on first need.
    effect(() => this.overlayState.loadCardNotes());
    // Judge the opening link once its data has loaded, before the URL is rewritten below.
    effect(() => this.notices.checkOnce());
    // Live layers (ADR-0050): the page tells the polling service what is on, the window, the box and the time mode.
    effect(() => this.liveState.configure());
    // A new live event grows one ring once (none with a layer's first answer, none under reduced motion).
    effect(() => this.liveState.pulseNewEvents());
    // Fetch each overlay file the first time it is switched on; a failure is shown in the panel.
    effect(() => this.overlayState.fetchActiveFiles());
    // Fetch the fine boundaries once they are drawn or a place at that level is selected (latched).
    effect(() => this.fill.wantFineWhenNeeded());
    // Fit the camera to a place chosen from the search or the dossier once its polygon is loaded.
    effect(() => this.camera.fitPending());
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

  /** The player started (true) or paused or stopped (false): holds the level filled now (History), or releases it. */
  protected onPlaying(playing: boolean): void {
    this.fill.hold(playing);
    this.liveState.livePlaying.set(playing);
  }

  /** The page's keys handed back by the focused map: `L` reads the live summary, `H` hides or shows the panel. */
  protected onMapKey(key: string): void {
    if (key === PANEL_KEY.keys[0]) {
      this.panels.setPanelOpen(!this.panels.panelOpen());
    } else {
      this.liveState.readLiveSummary();
    }
  }

  protected onSearchSelected(id: string, input: HTMLInputElement): void {
    input.value = '';
    this.placeState.query.set('');
    input.blur();
    this.selection.goToPlace(id);
  }

  protected openTable(): void {
    this.panels.tableOpen.set(true);
    afterNextRender(() => this.tableHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  protected closeTable(): void {
    this.panels.tableOpen.set(false);
    afterNextRender(() => (this.tableButton()?.nativeElement as HTMLElement | undefined)?.focus(), {
      injector: this.injector,
    });
  }
}
