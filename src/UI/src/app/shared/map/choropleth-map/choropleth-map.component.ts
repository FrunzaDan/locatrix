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
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { Map as MapLibreMap } from 'maplibre-gl';
import { IndicatorDirection } from '../../../interfaces/catalog';
import { BasemapStyle } from '../basemap-style';
import { ColorScale } from '../../colour/color-scale';
import { ImageSnapshot, ImageTarget } from '../../export/image-credits';
import { MapKeyBinding, mapKeysDescription, mapKeysFor } from '../map-keys';
import { ColorTheme, MAP_INK, themedColor } from '../../../core/theme/palette';
import { MapCircles } from '../people-circles/people-circles';
import { MapHighlight } from '../map-highlight';
import { LegendEntry, legendEntryOf } from '../map-motion';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { IconComponent } from '../../ui/icon/icon.component';
import { MapLegendComponent } from '../map-legend/map-legend.component';
import { BoundaryOverlay } from './boundary-overlay';
import { FeatureLayers } from './feature-layers';
import { currentView, fitBox, flyToView, frameIfUnplaced, reportShown } from './map-camera';
import { mapImage } from './map-export';
import { MapGroups } from './map-groups';
import { MapHelp } from './map-help';
import { MapKeyboard } from './map-keyboard';
import { PARENT_NAME } from '../../hover-card/parent-name';
import { MapHoverLink, reportPointer } from './map-hover';
import {
  drawingMode,
  MapSelection,
  mapPopup,
  refreshTooltip,
  registerPointer,
  unlessDrawing,
} from './map-pointer';
import {
  addControls,
  applyFallbackTheme,
  createMap,
  fallbackStyle,
  keepSizeUntilDestroyed,
  startFailure,
} from './map-setup';
import { CameraLink, followPartner } from './map-partner';
import { pulseRing, ringSelection } from './map-rings';
import { HoverTrendOf, MapSpots } from './map-spots';
import {
  FitPadding,
  MapBoundaries,
  MapBounds,
  MapFeaturePick,
  MapFeatureLayer,
  MapFeatureRef,
  MapOverlay,
  MapPosition,
  MapView,
} from './map-types';
import { PlaceLayers } from './place-layers';
import { PlaceText } from './place-text';

// The map's public types live beside it (map-types.ts); pages import them from here.
export type * from './map-types';
import { PointedPlace } from '../../pointed-place/pointed-place.service';
export { isTiled } from '../geometry';

let nextMapId = 0;

/**
 * Choropleth map (MapLibre GL). Geometry is uploaded once; recolouring uses feature-state, so changing the
 * indicator or period does not re-upload polygons. Purely presentational: values, scale and selection are inputs.
 * `initialView`, `rotatable` and `controlsPosition` are read once, when the map is created.
 *
 * Keyboard (WCAG 2.2 AA): the map is one tab stop (role "application", named by `ariaLabel`, with its keys in
 * `aria-describedby`). Arrow keys pan and + / − zoom (MapLibre's handler); Enter or Space selects the point or place
 * under the centre mark; N / P move to the next or previous place in rank order (`placeRequested`); Escape hides the
 * tooltip. While it has keyboard focus the centre mark and its tooltip stand in for hovering, and a polite live
 * region says what is at the centre after a keyboard move and which place was selected, with its value and rank.
 * The keys come from `MAP_KEYS` (`shared/map/map-keys.ts`); a "Keyboard" control by the zoom buttons, or ? on the focused
 * map, opens their list (a non-modal dialog; Escape closes it and returns focus).
 * Its parts: README.md.
 */
@Component({
  selector: 'lx-choropleth-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MapLegendComponent, IconComponent, MatIconButton, MatTooltip],
  templateUrl: './choropleth-map.component.html',
  styleUrl: './choropleth-map.component.scss',
  host: {
    '[class.keyboard]': 'keyboardActive()',
    '[class.controls-bottom]': "controlsPosition() === 'bottom-right'",
    '[class.docked]': 'legendDocked()',
  },
})
export class ChoroplethMapComponent implements ImageTarget {
  readonly boundaries = input<MapBoundaries | undefined>();
  readonly values = input<ReadonlyMap<string, number>>(new Map());
  readonly scale = input.required<ColorScale>();
  readonly selectedId = input<string | null>(null);
  readonly bbox = input<readonly [number, number, number, number] | null>(null);
  readonly legendTitle = input('');
  readonly attribution = input('');
  readonly ariaLabel = input(
    $localize`:Default accessible name of a map@@maps.choroplethMap.defaultName:Map`,
  );
  readonly format = input<(value: number) => string>((v) => String(v));
  /** Basemap (`BasemapService.styleOf`): a style or its URL; `null` = boundaries only, as is `undefined` (not known yet). */
  readonly basemapStyle = input<BasemapStyle | undefined>(undefined);
  /** Draws each place as a circle sized by its people instead of filling its area (ADR-0134); null: areas. */
  readonly circles = input<MapCircles | null>(null);
  readonly initialView = input<MapView | null>(null);
  readonly fillOpacity = input(0.88);
  readonly showOutlines = input(true);
  /** Drawn in the theme's counterpart ({@link themedColor}): the white default is the dark surface in dark mode. */
  readonly outlineColor = input(MAP_INK.separator);
  readonly outlineWidth = input(1);
  /**
   * Draws each place's outline in its own fill colour at full strength, just inside its border (so neighbours never
   * paint over each other): the colour stays readable under a faint fill. `outlineColor` remains for places with none.
   */
  readonly tintOutlines = input(false);
  /** Optional second set of boundaries drawn as outlines above the fill; the selection is highlighted in both. */
  readonly overlay = input<MapOverlay | null>(null);
  /** Allows rotating and tilting (needed for 3D buildings). */
  readonly rotatable = input(false);
  /** A small map inside a page: the wheel and one finger scroll the page, not the map (read once, at start). */
  readonly cooperativeGestures = input(false);
  /** Where the zoom and "Keyboard" controls go; 'none': none (a map under another's, Explore's swipe). */
  readonly controlsPosition = input<'top-right' | 'bottom-right' | 'none'>('top-right');
  /** Set false when the page shows the legend elsewhere. */
  readonly showLegend = input(true);
  /** Whether the page lists the same values in a table: what a map that cannot start points to. */
  readonly hasTable = input(true);
  /** Over the map instead of beside it: only for a map that fills the page, with room around the country. */
  readonly floatingLegend = input(false);
  protected readonly legendShown = computed(
    () => this.showLegend() && this.scale().classes.length > 0,
  );
  /** The legend has room of its own, kept while the values load, so it hides no place and the country is framed once. */
  protected readonly legendDocked = computed(() => this.showLegend() && !this.floatingLegend());
  /** The level's plural in a sentence ("counties"): the legend then ends with the values' distribution strip. */
  readonly legendPlaces = input('');
  /** The selected place's name for the legend's strip. */
  protected readonly selectedName = computed(() => {
    const id = this.selectedId();
    return id ? (this.placeName()?.(id) ?? undefined) : undefined;
  });
  /** Point and polygon layers drawn above the fill, in order (later ones on top). */
  readonly featureLayers = input<readonly MapFeatureLayer[]>([]);
  readonly selectedFeature = input<MapFeatureRef | null>(null);
  /** A feature pointed at outside the map (a row of a list): a soft ring, no card and no camera move. */
  readonly pointedFeature = input<MapFeatureRef | null>(null);
  /** Tooltip lines for a place; replaces the formatted value (e.g. both values of a bivariate map). */
  readonly describePlace = input<((id: string) => readonly string[]) | null>(null);
  /** The source's flag on a place's value, in words ("provisional"), added to its tooltip value. */
  readonly flagOf = input<((id: string) => string | null) | null>(null);
  /** A last tooltip line under every place's value, e.g. "Modelled (RCP4.5)" (ADR-0041); null: none. */
  readonly valueNote = input<string | null>(null);
  /** Direction of the mapped indicator: rank 1 is then the best place, else the highest value (ADR-0015). */
  readonly direction = input<IndicatorDirection | undefined>(undefined);
  /** A place's name for what the map says (tiled boundaries name a place only once its tile is drawn). */
  readonly placeName = input<((id: string) => string | undefined) | null>(null);

  readonly entitySelected = output<string>();
  readonly featureSelected = output<MapFeaturePick>();
  /**
   * The selected feature of a tiled layer (`selectedFeature`, e.g. from a `feature=` link) with the properties its tile
   * carries, once a drawn tile holds it: a tiled layer's GeoJSON is never downloaded, so this is how its card gets them.
   * Emitted once per selection.
   */
  readonly selectedFeatureFound = output<MapFeaturePick>();
  /** The id of a feature layer whose tiles could not be read. */
  readonly featureLayerFailed = output<string>();
  /** The URL of a boundary archive (fill or outlines) whose tiles could not be read. */
  readonly boundaryTilesFailed = output<string>();
  /** Emitted after every camera move (user or programmatic). */
  readonly viewChanged = output<MapView>();
  /** What the camera shows, once the map has loaded and after every camera move (wave A, God's Eye's counts in view). */
  readonly boundsChanged = output<MapBounds>();
  /** The zoom (not rounded), at the same moments as `boundsChanged`: which tiled layers have tiles to draw. */
  readonly zoomChanged = output<number>();
  /** The mouse position on the map, at most once per frame; null when it leaves. Never from touch or keyboard. */
  readonly pointerMoved = output<MapPosition | null>();
  /**
   * A click's position while `drawing` is on (God's Eye's area and measure tools): a click, Enter or Space then selects
   * nothing, the cursor is a crosshair and a double-click (the drawing's second click at one point) does not zoom.
   */
  readonly mapClicked = output<MapPosition>();
  /** A place chosen from the keyboard (N / P): the page selects it and brings it into view. */
  readonly placeRequested = output<string>();
  /**
   * The page's own keys (`MapKeyBinding`s with action `extra`, e.g. God's Eye's `L`, ADR-0050): listed with the map's
   * keys and handed back through `extraKey` (the binding's first key) when pressed on the focused map.
   */
  readonly extraKeys = input<readonly MapKeyBinding[]>([]);
  readonly extraKey = output<string>();
  /**
   * The legend entry the reader points at (`lx-map-legend`'s `classHover`): every other place is dimmed (fill and
   * outline opacity, one paint expression over the feature-state; no per-place work). Null: none.
   */
  readonly highlight = input<MapHighlight>(null);
  /** The entry pointed at in the map's own floating legend (`showLegend`); the page's `highlight` wins. */
  protected readonly legendHover = signal<MapHighlight>(null);
  /** Shows a "Reset view" control under the zoom buttons; the page frames the whole map on `resetRequested`. */
  readonly resetView = input(false);
  /** Clicks draw (`mapClicked`) instead of selecting a place or a feature (wave C). */
  readonly drawing = input(false);
  readonly resetRequested = output<void>();
  /** A map sharing this one's camera both ways (Explore's swipe map, `map-partner.ts`); null: none. */
  readonly cameraPartner = input<ChoroplethMapComponent | null>(null);
  /** With a partner: one camera for both, or (`relative`) each its own place, moved by the same amount on screen. */
  readonly cameraLink = input<CameraLink>('same');
  /** The hover card's last line, what a click on a place does ("Click to open"); null: none (idea 1). */
  readonly hoverHint = input<string | null>(null);
  /** A place's recent trend for its hover card, from the page (the place's file); null: no trend. */
  readonly hoverTrend = input<HoverTrendOf | null>(null);
  /** The card's second line: the place's parent, unless that is the country (idea 1). */
  readonly parentName = inject(PARENT_NAME);
  /** The point or line under the pointer as it changes (null when it leaves every one), for the page to light its row. */
  readonly featurePointed = output<MapFeatureRef | null>();

  private readonly mapNumber = nextMapId++;
  protected readonly instructionsId = `lx-map-keys-${this.mapNumber}`;
  protected readonly helpId = `lx-map-keys-help-${this.mapNumber}`;
  /** The map's keys (`MAP_KEYS`): its description, the hint while focused and the help list. */
  protected readonly keyList = computed(() => mapKeysFor(this.rotatable(), this.extraKeys()));
  protected readonly keyHints = computed(() => this.keyList().filter((b) => b.hint));
  protected readonly keysDescription = computed(() =>
    mapKeysDescription(this.rotatable(), this.extraKeys()),
  );
  private readonly helpDialog = viewChild<ElementRef<HTMLElement>>('helpDialog');
  private readonly keysControl = viewChild<ElementRef<HTMLElement>>('keysControl');
  private readonly resetControl = viewChild<ElementRef<HTMLElement>>('resetControl');
  protected readonly help = new MapHelp(this.helpDialog, inject(Injector));
  /** The theme drawn (D12): every colour goes on the map through {@link themedColor}; a switch re-colours in place. */
  private readonly theme = inject(COLOR_THEME);
  private drawnTheme?: ColorTheme;
  /** The last thing the map said to screen readers (a polite live region). */
  protected readonly announcement = signal('');

  private readonly text = new PlaceText(this);
  private readonly places = new PlaceLayers({
    boundaries: this.boundaries,
    values: this.values,
    scale: this.scale,
    selectedId: this.selectedId,
    attribution: this.attribution,
    fillOpacity: this.fillOpacity,
    showOutlines: this.showOutlines,
    outlineColor: this.outlineColor,
    outlineWidth: this.outlineWidth,
    tintOutlines: this.tintOutlines,
    circles: this.circles,
    highlight: computed(() => this.highlight() ?? this.legendHover()),
    theme: this.theme,
    styleReady: () => this.styleReady,
  });
  private readonly outlineOverlay = new BoundaryOverlay({
    overlay: this.overlay,
    selectedId: this.selectedId,
    theme: this.theme,
  });
  private readonly features = new FeatureLayers({
    featureLayers: this.featureLayers,
    selectedFeature: this.selectedFeature,
    pointedFeature: this.pointedFeature,
    theme: this.theme,
  });
  /** What a place's card is made of: the card shown is made anew when one changes. */
  private readonly cardInputs = computed(() => [this.values(), this.scale(), this.circles()]);
  private refreshCard = (): void => undefined;
  private readonly spots = new MapSpots(
    this.places,
    this.features,
    this.text,
    this.hoverTrend,
    () => this.cardInputs(),
  );
  /** The place the page points at (ADR-0123): told from here, outlined here when another view points at it. */
  private readonly pointed = inject(PointedPlace, { optional: true });
  private readonly hoverLink = new MapHoverLink(this.places, this.pointed);
  /** The last feature picked here, or found in its tiles: where a tiled point is, for its ring. */
  private readonly picked = signal<MapFeaturePick | null>(null);
  private readonly pick = (pick: MapFeaturePick) => {
    this.picked.set(pick);
    this.featureSelected.emit(pick);
  };
  private readonly groups = new MapGroups(this.pick);
  /** While drawing, nothing is selected from the map (a click is `mapClicked`; Enter and Space do nothing). */
  private readonly selected: MapSelection = unlessDrawing(this.drawing, {
    feature: this.pick,
    group: (hit) => void (this.map && this.groups.open(this.map, hit)),
    place: (id) => this.entitySelected.emit(id),
  });
  private readonly keyboard = new MapKeyboard({
    selectedId: this.selectedId,
    drawing: this.drawing,
    extraKeys: this.extraKeys,
    ariaLabel: this.ariaLabel,
    instructionsId: this.instructionsId,
    text: this.text,
    spots: this.spots,
    announcement: this.announcement,
    selected: this.selected,
    placeRequested: (id) => this.placeRequested.emit(id),
    extraKey: (key) => this.extraKey.emit(key),
    openHelp: (returnTo) => this.help.show(returnTo),
  });
  /** Set while the map has focus from the keyboard: shows the focus frame, the centre mark and the keys. */
  protected readonly keyboardActive = this.keyboard.active;
  /** The place under the pointer (UX wave 2): its legend entry is marked. */
  protected readonly pointedEntry = computed<LegendEntry | null>(() => {
    const id = this.places.pointed();
    if (id === null) {
      return null;
    }
    const scale = this.scale();
    return legendEntryOf(scale, this.values().get(id), scale.gap?.ids.has(id) ?? false);
  });

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');
  private map?: MapLibreMap;
  private readonly created = signal<MapLibreMap | null>(null); // for `cameraPartner`
  private currentStyle?: BasemapStyle;
  private styleReady = false;
  private usedFallback = false;
  /** Reason the map could not start (e.g. no WebGL2); the page keeps working through its table view. */
  protected readonly unavailable = signal<string | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.hoverLink.end();
      this.spots.leave();
    });

    afterNextRender(() => {
      let map: MapLibreMap;
      const rotatable = this.rotatable();
      this.currentStyle = this.basemapStyle() ?? null;
      try {
        map = createMap({
          container: this.container().nativeElement,
          style: this.currentStyle,
          theme: this.theme(),
          view: this.initialView(),
          bbox: this.bbox(),
          rotatable,
          cooperative: this.cooperativeGestures(),
        });
      } catch (error) {
        this.unavailable.set(startFailure(error));
        console.error('Choropleth map could not be created', error);
        return;
      }
      // "Reset view" and the "Keyboard" control (rendered by the template) sit under the zoom buttons.
      addControls(map, rotatable, this.controlsPosition(), [
        this.resetControl()?.nativeElement,
        this.keysControl()?.nativeElement,
      ]);
      map.on('moveend', () => this.viewChanged.emit(currentView(map)));
      reportShown(map, this.boundsChanged, this.zoomChanged);
      reportPointer(map, (position) => this.pointerMoved.emit(position));
      // A still cannot follow the camera: a move ends the cross-fade at once.
      map.on('movestart', () => this.places.endFade());
      map.on('error', (event) => this.onError(map, event));
      map.on('style.load', () => {
        this.styleReady = true;
        this.places.reset();
        this.outlineOverlay.reset();
        this.features.reset();
        this.sync();
      });
      map.on('idle', () => {
        const found = this.features.selectedInTiles(map);
        if (found) {
          this.picked.set(found);
          this.selectedFeatureFound.emit(found);
        }
      });
      const popup = mapPopup(() =>
        this.cameraLink() === 'same' ? this.cameraPartner()?.created() : null,
      );
      this.refreshCard = registerPointer(map, popup, this.spots, this.places, this.selected, {
        drawing: { active: this.drawing, clicked: (at) => this.mapClicked.emit(at) },
        covered: () => this.groups.isOpen(),
        keyboard: this.keyboardActive,
        pointed: (feature) => this.featurePointed.emit(feature),
      });
      this.keyboard.register(map, popup);
      this.hoverLink.register(map, (point) => this.spots.placeAt(map, point));
      this.map = map;
      this.created.set(map);

      keepSizeUntilDestroyed(map, this.container().nativeElement, destroyRef);
    });

    effect(() => frameIfUnplaced(this.created(), this.bbox()));
    // A place pointed at in another view is outlined as if hovered, unless the pointer is on a place of the map.
    effect(() => this.hoverLink.follow(this.created()));

    // Re-sync whenever any input changes.
    effect(() => {
      this.boundaries();
      this.values();
      this.scale();
      this.selectedId();
      this.fillOpacity();
      this.showOutlines();
      this.outlineColor();
      this.outlineWidth();
      this.tintOutlines();
      this.circles();
      this.overlay();
      this.attribution();
      this.featureLayers();
      this.selectedFeature();
      this.pointedFeature();
      this.highlight();
      this.legendHover();
      this.sync();
    });

    // After the sync above, so the circles and areas asked are the new ones.
    refreshTooltip(this.cardInputs, () => this.refreshCard());
    effect(() => this.groups.follow(this.featureLayers()));
    ringSelection({
      map: this.created,
      layers: this.featureLayers,
      selected: this.selectedFeature,
      picked: this.picked,
      theme: this.theme,
    });
    followPartner(this.created, () => this.cameraPartner()?.created(), this.cameraLink);

    // Drawing (wave C): a crosshair at once, and no zoom on a double-click (it finishes a polygon or a measure).
    effect(() => drawingMode(this.map, this.drawing()));

    // The canvas is the map's tab stop; its name follows the mapped indicator.
    effect(() => this.created()?.getCanvas().setAttribute('aria-label', this.ariaLabel()));

    // Say which place was selected (from the map, the keyboard, a table or the search), with its value and rank.
    effect(() => this.keyboard.saySelection(this.selectedId()));

    // Basemap switch: a full style reload; 'style.load' then re-adds the data layers.
    effect(() => {
      const style = this.basemapStyle() ?? null;
      const map = this.map;
      if (map && style !== this.currentStyle) {
        this.currentStyle = style;
        this.styleReady = false;
        this.usedFallback = false;
        map.setStyle(style ?? fallbackStyle(untracked(this.theme)), { diff: false });
      }
    });

    // Theme switch: the layers take the new theme's colours in place (no style reload, so the view stays). A basemap
    // with a dark flavor arrives as a new basemapStyle and reloads through the effect above.
    effect(() => {
      const theme = this.theme();
      const map = this.map;
      if (map && this.styleReady && theme !== this.drawnTheme) {
        untracked(() => this.applyTheme(map));
      }
    });
  }

  /** Flies the camera back to a view it reported earlier (`viewChanged`); returns false before the map exists. */
  flyToView(view: MapView): boolean {
    if (!this.map) {
      return false;
    }
    flyToView(this.map, view);
    return true;
  }

  /** Puts a position at the centre at once (following a vehicle while the clock plays); false before the map exists. */
  centerOn(position: MapPosition): boolean {
    if (!this.map) {
      return false;
    }
    this.map.jumpTo({ center: [position[0], position[1]] });
    return true;
  }

  /**
   * The place drawn at a position once the map has settled (after any flight, its tiles loaded): what a click there
   * would select. Undefined when no place is drawn there or before the map exists (wave A: "go to" coordinates on a
   * level drawn from tiles, whose polygons the page never holds).
   */
  placeAtPosition(position: MapPosition): Promise<string | undefined> {
    return this.map ? this.spots.settledPlace(this.map, position) : Promise.resolve(undefined);
  }

  /** Moves the camera to a [minLon, minLat, maxLon, maxLat] box (`fitBox` in map-camera.ts); false before the map. */
  fitBox(
    bounds: readonly [number, number, number, number],
    padding: number | FitPadding = 48,
    maxZoom = 12,
    minZoom = 0,
  ): boolean {
    if (!this.map) {
      return false;
    }
    fitBox(this.map, bounds, padding, maxZoom, minZoom);
    return true;
  }

  /**
   * One ring that grows once around a point (a new live event, ADR-0050), in the theme's colour; none under reduced
   * motion or before the map exists. Decorative only: the event is in the table and the summary.
   */
  pulse(lng: number, lat: number, color: string, diameter?: number): void {
    if (this.map) {
      pulseRing(this.map, lng, lat, themedColor(color, this.theme()), diameter);
    }
  }

  /**
   * The map as it is on screen, as a PNG ("Download image", wave 11), with the text of its credits. Rejects when the
   * map did not start, or when the browser refuses to read the canvas; the caller says so in a notice.
   */
  async exportImage(): Promise<ImageSnapshot> {
    if (!this.map) {
      throw new Error('The map did not start.');
    }
    return mapImage(this.map, this.container().nativeElement);
  }

  /**
   * A map error: a feature layer's or a boundary archive's tiles that could not be read are reported to the page (not
   * only in the console); an unreachable basemap (no SLA, risk R-06) falls back to boundaries-only rendering.
   */
  private onError(map: MapLibreMap, event: unknown): void {
    // Source errors carry the source id (MapLibre adds it to the event object at runtime).
    const sourceId = (event as { sourceId?: unknown }).sourceId;
    const layer = typeof sourceId === 'string' ? this.features.layerOfSource(sourceId) : null;
    if (layer !== null) {
      this.featureLayerFailed.emit(layer);
      return;
    }
    const failedTiles =
      this.places.failedTiles(sourceId) ?? this.outlineOverlay.failedTiles(sourceId);
    if (failedTiles) {
      this.boundaryTilesFailed.emit(failedTiles.url);
      return;
    }
    if (!this.styleReady && !this.usedFallback) {
      this.usedFallback = true;
      map.setStyle(fallbackStyle(this.theme()));
    }
  }

  /** Re-colours what is drawn for the current theme: background, hatching, outlines, overlay and feature layers. */
  private applyTheme(map: MapLibreMap): void {
    const theme = this.theme();
    this.drawnTheme = theme;
    applyFallbackTheme(map, theme);
    this.places.applyTheme(map);
    this.outlineOverlay.applyTheme(map);
    // Feature layers are re-added in their new colours; sync() also re-colours the fill and its outlines.
    this.features.reset();
    this.sync();
  }

  /** Brings the map up to the inputs: the places' layers, the outline overlay, the feature layers, the colours. */
  private sync(): void {
    const map = this.map;
    const boundaries = this.boundaries();
    if (!map || !this.styleReady || !boundaries) {
      return;
    }
    if (this.places.needsLayers(boundaries)) {
      this.places.addLayers(map, boundaries);
      this.drawnTheme = this.theme();
      // Re-add the overlay and the feature layers so they stay above the fill.
      this.outlineOverlay.reset();
      this.features.reset();
    }
    this.outlineOverlay.sync(map);
    this.features.sync(map);
    this.places.sync(map, boundaries);
  }
}
