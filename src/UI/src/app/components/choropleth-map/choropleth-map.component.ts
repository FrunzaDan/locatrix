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
import {
  addProtocol,
  ExpressionSpecification,
  GeoJSONSource,
  LineLayerSpecification,
  LngLatBoundsLike,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  SourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import {
  IndicatorDirection,
  OverlayCollection,
  OverlayGeometry,
  OverlayValue,
} from '../../interfaces/catalog';
import { BoundaryCollection } from '../../interfaces/geography';
import { BasemapStyle } from '../../utils/basemap-style';
import {
  citedNationalText,
  ColorScale,
  comparisonWithValue,
  ScaleReference,
  verdictOf,
} from '../../utils/color-scale';
import { ImageSnapshot, ImageTarget } from '../../utils/image-credits';
import { MISSING_POINT_RADIUS, POINT_RADIUS } from '../../utils/overlay-format';
import {
  drawOrder,
  hitBox,
  LINE_HIGHLIGHT_EXTRA,
  lineWidth,
  opensCard,
} from '../../utils/line-layer';
import {
  placeRank,
  PlaceRank,
  placeSummary,
  rankedPlaceIds,
  stepPlace,
} from '../../utils/map-places';
import { MapKeyBinding, mapKeyAction, mapKeysDescription, mapKeysFor } from '../../utils/map-keys';
import { chartInk, ColorTheme, MAP_INK, mapInk, themedColor } from '../../utils/palette';
import {
  DIMMED_OUTLINE,
  DIMMED_SHARE,
  highlightCondition,
  MapHighlight,
} from '../../utils/map-highlight';
import { FILL_FADE_MS, LegendEntry, legendEntryOf, reducedMotion } from '../../utils/map-motion';
import { COLOR_THEME } from '../../services/theme.service';
import { IconComponent } from '../icon/icon.component';
import { MapLegendComponent } from '../map-legend/map-legend.component';

const SOURCE_ID = 'lx-boundaries';
const FILL_LAYER = 'lx-fill';
const LINE_LAYER = 'lx-line';
const SELECTED_LAYER = 'lx-selected';
/** Outline of the place under the pointer. */
const HOVER_LAYER = 'lx-hover';
/** A soft, blurred glow under that outline (UX wave 2): where the pointer is, at a glance. */
const HOVER_GLOW_LAYER = 'lx-hover-glow';
/** Length of a camera flight to a place (ms); instant under reduced motion (MapLibre checks the preference). */
const FLY_DURATION = 1400;
/** Hatching over the places whose value is a coverage gap ("none mapped", ADR-0027). */
const GAP_LAYER = 'lx-gap';
const HATCH_IMAGE = 'lx-hatch';
const OVERLAY_SOURCE = 'lx-overlay';
const OVERLAY_LAYER = 'lx-overlay-line';
const OVERLAY_SELECTED_LAYER = 'lx-overlay-selected';
const FEATURE_LAYER_PREFIX = 'lx-features-';
/** Said when the keyboard asks for the place at the centre and there is none. */
const NO_PLACE_AT_CENTRE = $localize`:Said by a screen reader when no place is under the centre mark of the map@@maps.choroplethMap.noPlaceAtCentre:No place at the centre of the map.`;
/**
 * MapLibre's own control texts (zoom buttons, compass, attribution) in the build's language; the rest of its
 * defaults are for controls this map does not show.
 */
const MAPLIBRE_LOCALE = {
  'NavigationControl.ZoomIn': $localize`:Tooltip of the map's zoom-in button@@maps.choroplethMap.zoomIn:Zoom in`,
  'NavigationControl.ZoomOut': $localize`:Tooltip of the map's zoom-out button@@maps.choroplethMap.zoomOut:Zoom out`,
  'NavigationControl.ResetBearing': $localize`:Tooltip of the map's compass button@@maps.choroplethMap.resetBearing:Drag to rotate map, click to reset north`,
  'AttributionControl.ToggleAttribution': $localize`:Tooltip of the button that shows or hides the map's credits@@maps.choroplethMap.toggleAttribution:Toggle attribution`,
  'AttributionControl.MapFeedback': $localize`:Link in the map's credits to report a problem with the map@@maps.choroplethMap.mapFeedback:Map feedback`,
};
/** Fill opacity of a solid feature layer: the basemap's roads and labels still show through. */
const SOLID_OPACITY = 0.75;

/** Outline-only boundaries drawn above the fill (e.g. county borders over municipalities). Not interactive. */
export interface MapOverlay {
  /** The polygons, or a PMTiles archive of them (ADR-0016 amendment). */
  readonly boundaries: BoundaryCollection | MapTileSource;
  readonly color: string;
  readonly width: number;
  readonly attribution?: string;
}

/**
 * Points, lines or polygons drawn above the fill (stations, rivers, protected areas). Points and lines (ADR-0045) can
 * be clicked; every feature describes itself in the hover tooltip.
 */
/** A pulse ring's element is removed after this long even if its animation never ends (≤ 1 s animation). */
const PULSE_REMOVE_MS = 1500;

export interface MapFeatureLayer {
  readonly id: string;
  /** Drawn as circles, lines (ADR-0045; width from `sizeBy`, else fixed) or filled areas with an outline. */
  readonly kind: OverlayGeometry;
  /** The features, or a PMTiles archive of them (ADR-0016). */
  readonly data: OverlayCollection | MapTileSource;
  /**
   * Colour of every feature; per value of a category property (other values get `fallback`); or by classes of a
   * numeric property: `colors[i]` from `breaks[i - 1]` (inclusive) up, `fallback` where the value is missing; or by
   * rated bands of a numeric property: the first band whose `upTo` the value does not exceed (the last has none),
   * drawn with its colour and radius; worse bands (higher `rank`) draw on top.
   */
  readonly color:
    | string
    | {
        readonly property: string;
        readonly colors: Readonly<Record<string, string>>;
        readonly fallback: string;
      }
    | {
        readonly property: string;
        readonly breaks: readonly number[];
        readonly colors: readonly string[];
        readonly fallback: string;
      }
    | {
        readonly property: string;
        readonly bands: readonly MapBand[];
        readonly fallback: string;
      };
  /** Point radius or line width from a numeric property, linear over `domain`. */
  readonly sizeBy?: { readonly property: string; readonly domain: readonly [number, number] };
  /** Polygons that tile the land (grid cells): drawn more opaque and without outlines, so they read as one surface. */
  readonly solid?: boolean;
  /**
   * Only the features whose `property` starts with `prefix` are drawn: one year of an overlay by year (ADR-0045), on
   * GeoJSON and tiled layers alike.
   */
  readonly filter?: { readonly property: string; readonly prefix: string };
  /** Points: a numeric property (0–1) that sets each point's opacity (a live layer's age, ADR-0050). */
  readonly opacityBy?: string;
  /** Points: drawn as rings (a faint fill inside a full outline in the colour), a shape of their own (ADR-0050). */
  readonly outlined?: boolean;
  readonly attribution?: string;
  /** Tooltip lines below the feature name. */
  readonly describe: (properties: Readonly<Record<string, OverlayValue>>) => readonly string[];
  /** Lines drawn dashed: straight links that are not a drawn route (ADR-0051, scheduled trains). */
  readonly dashed?: boolean;
  /** Its features show a tooltip but open no card (ADR-0051: the page lists them in its own table). */
  readonly noCard?: boolean;
}

/** A PMTiles archive (absolute URL) and the name of its one vector layer. */
export interface MapTileSource {
  readonly url: string;
  readonly layer: string;
}

/**
 * Boundaries read from a PMTiles archive (ADR-0016, 2026-12-02 amendment): features carry `id` (promoted for
 * feature-state) and `name`. `ids` lists every place in the archive, so values can be set before its tiles load.
 */
export interface MapTileBoundaries extends MapTileSource {
  readonly ids: readonly string[];
}

/** The filled places: a GeoJSON collection or a tile archive. */
export type MapBoundaries = BoundaryCollection | MapTileBoundaries;

/** Whether boundaries come from vector tiles rather than a GeoJSON collection. */
export function isTiled(
  boundaries: BoundaryCollection | MapTileSource,
): boundaries is MapTileSource {
  return 'url' in boundaries;
}

export interface MapBand {
  readonly upTo: number | null;
  readonly color: string;
  readonly radius: number;
  readonly rank: number;
}

export interface MapFeatureRef {
  readonly layerId: string;
  readonly featureId: string;
}

/**
 * A feature picked on the map: its reference and the properties the map drew it with, so a tiled layer's feature
 * (whose GeoJSON is never downloaded) can still show its card.
 */
export interface MapFeaturePick extends MapFeatureRef {
  readonly properties: Readonly<Record<string, OverlayValue>>;
}

/** Camera position, as reported by `viewChanged` and accepted by `initialView`. */
export interface MapView {
  readonly center: readonly [number, number];
  readonly zoom: number;
  readonly pitch: number;
  readonly bearing: number;
}

export interface FitPadding {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/**
 * MapLibre 6 locates its web worker relative to its own module URL, which does not survive bundling. The worker is
 * copied as a build asset (angular.json → vendor/maplibre, same package version) and registered once here.
 */
const WORKER_PATH = 'vendor/maplibre/maplibre-gl-worker.mjs';
let workerRegistered = false;

/** Registers the worker and the `pmtiles://` protocol (vector tile archives read with HTTP Range requests) once. */
function registerWorker(): void {
  if (!workerRegistered) {
    setWorkerUrl(new URL(WORKER_PATH, document.baseURI).href);
    addProtocol('pmtiles', new Protocol().tile);
    workerRegistered = true;
  }
}

let nextMapId = 0;

/** What the map says about one screen point: the tooltip, the same in one sentence, and what is there. */
interface MapSpot {
  readonly element: HTMLElement;
  readonly text: string;
  readonly key: string;
}

/** How long a download waits for the map to finish loading before it draws what is there. */
const EXPORT_IDLE_TIMEOUT_MS = 8000;

/** The background layer of the boundaries-only style (its own id: a basemap style has a `background` of its own). */
const FALLBACK_BACKGROUND = 'lx-background';

/** Style used when no basemap is configured or the basemap cannot be loaded (ADR-0006), in the theme's background. */
function fallbackStyle(theme: ColorTheme): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [
      {
        id: FALLBACK_BACKGROUND,
        type: 'background',
        paint: { 'background-color': mapInk(theme).background },
      },
    ],
  };
}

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
 * The keys come from `MAP_KEYS` (`utils/map-keys.ts`); a "Keyboard" control by the zoom buttons, or ? on the focused
 * map, opens their list (a non-modal dialog; Escape closes it and returns focus).
 */
@Component({
  selector: 'lx-choropleth-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MapLegendComponent, IconComponent, MatIconButton],
  templateUrl: './choropleth-map.component.html',
  styleUrl: './choropleth-map.component.scss',
  host: {
    '[class.keyboard]': 'keyboardActive()',
    '[class.controls-bottom]': "controlsPosition() === 'bottom-right'",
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
  readonly controlsPosition = input<'top-right' | 'bottom-right'>('top-right');
  /** Set false when the page shows the legend elsewhere. */
  readonly showLegend = input(true);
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
  /** The place under the pointer (UX wave 2): its legend entry is marked. */
  private readonly pointedId = signal<string | null>(null);
  protected readonly pointedEntry = computed<LegendEntry | null>(() => {
    const id = this.pointedId();
    if (id === null) {
      return null;
    }
    const scale = this.scale();
    return legendEntryOf(scale, this.values().get(id), scale.gap?.ids.has(id) ?? false);
  });
  /** Shows a "Reset view" control under the zoom buttons; the page frames the whole map on `resetRequested`. */
  readonly resetView = input(false);
  readonly resetRequested = output<void>();

  private readonly mapNumber = nextMapId++;
  protected readonly instructionsId = `lx-map-keys-${this.mapNumber}`;
  protected readonly helpId = `lx-map-keys-help-${this.mapNumber}`;
  /** The map's keys (`MAP_KEYS`): its description, the hint while focused and the help list. */
  protected readonly keyList = computed(() => mapKeysFor(this.rotatable(), this.extraKeys()));
  protected readonly keyHints = computed(() => this.keyList().filter((b) => b.hint));
  protected readonly keysDescription = computed(() =>
    mapKeysDescription(this.rotatable(), this.extraKeys()),
  );
  /** Whether the list of keys is open, and where focus goes back to when it closes. */
  protected readonly helpOpen = signal(false);
  private helpReturn: HTMLElement | null = null;
  private readonly helpDialog = viewChild<ElementRef<HTMLElement>>('helpDialog');
  private readonly keysControl = viewChild<ElementRef<HTMLElement>>('keysControl');
  private readonly resetControl = viewChild<ElementRef<HTMLElement>>('resetControl');
  private readonly injector = inject(Injector);
  /**
   * The theme drawn (D12): every colour goes on the map through {@link themedColor}, so scales built in light colours
   * show their dark counterparts; a switch re-colours the layers in place, keeping the view.
   */
  private readonly theme = inject(COLOR_THEME);
  private drawnTheme?: ColorTheme;
  /** Set while the map has focus from the keyboard: shows the focus frame, the centre mark and the keys. */
  protected readonly keyboardActive = signal(false);
  /** The last thing the map said to screen readers (a polite live region). */
  protected readonly announcement = signal('');
  /**
   * Every place in keyboard order: those with a value by rank (rank 1 first), then the others by name. In bivariate
   * mode (`describePlace`) the values are colour cells, so all places go by name and none has a rank.
   */
  private readonly keyboardOrder = computed(() => {
    const boundaries = this.boundaries();
    const ranked = this.ranked();
    const known = new Set(ranked);
    const rest = (boundaries ? placeIds(boundaries) : []).filter((id) => !known.has(id));
    const names = new Map(rest.map((id) => [id, this.nameOf(id)]));
    rest.sort((a, b) => names.get(a)!.localeCompare(names.get(b)!));
    return [...ranked, ...rest];
  });
  private readonly ranked = computed(() => {
    if (this.describePlace()) {
      return [];
    }
    // Coverage gaps ("none mapped", ADR-0027) are not measurements: they get no rank.
    const gaps = this.scale().gap?.ids;
    const values = gaps
      ? new Map([...this.values()].filter(([id]) => !gaps.has(id)))
      : this.values();
    return rankedPlaceIds(values, this.direction());
  });
  /** The selection the live region last spoke about; undefined until the first one is seen (a deep link). */
  private spokenSelection: string | null | undefined = undefined;
  /** Set by a key that moves the camera; the next stop says what is at the centre. */
  private keyboardMove = false;

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');
  private map?: MapLibreMap;
  private currentStyle?: BasemapStyle;
  private styleReady = false;
  private usedFallback = false;
  private uploaded?: MapBoundaries;
  /** The vector layer of the fill source when it is tiled (feature-state needs it). */
  private fillTiles: MapTileSource | null = null;
  /** The place under the pointer (feature-state `hover` and the hover outline); null when none. */
  private hoveredId: string | null = null;
  /** What the places' feature-state was last set from ({@link sync}); null after the layers were (re-)added. */
  private stated: PlaceStates | null = null;
  /**
   * The old colours cross-fading into new ones (UX wave 2): a still of the map, drawn in the frame before the new
   * colours, laid over the map and faded out. Created on first use; never under reduced motion.
   */
  private fadeCanvas?: HTMLCanvasElement;
  private fade?: Animation;
  /** Set while a still is awaited: the next frame takes it, then sets the new colours ({@link applyStates}). */
  private fadePending = false;
  private uploadedAttribution?: string;
  private uploadedOverlay?: MapOverlay | null;
  private uploadedLayers: readonly MapFeatureLayer[] = [];
  /** "<layer>/<feature>" of the tiled selection last found in the tiles ({@link selectedFeatureFound}). */
  private foundSelection: string | null = null;
  /** Reason the map could not start (e.g. no WebGL2); the page keeps working through its table view. */
  protected readonly unavailable = signal<string | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      let map: MapLibreMap;
      const view = this.initialView();
      const rotatable = this.rotatable();
      this.currentStyle = this.styleUrl();
      try {
        registerWorker();
        map = new MapLibreMap({
          container: this.container().nativeElement,
          style: this.currentStyle ?? fallbackStyle(this.theme()),
          ...(view
            ? {
                center: [view.center[0], view.center[1]],
                zoom: view.zoom,
                pitch: view.pitch,
                bearing: view.bearing,
              }
            : {
                bounds: (this.bbox() as LngLatBoundsLike | null) ?? undefined,
                fitBoundsOptions: { padding: 24 },
              }),
          attributionControl: { compact: true },
          locale: MAPLIBRE_LOCALE,
          dragRotate: rotatable,
          pitchWithRotate: rotatable,
        });
      } catch (error) {
        const webgl = error instanceof Error && /webgl/i.test(error.message);
        this.unavailable.set(
          webgl
            ? $localize`:Why the map cannot start, followed by where the values are instead@@maps.choroplethMap.noWebgl:It requires WebGL2, which is unavailable or disabled.`
            : $localize`:Why the map cannot start, followed by where the values are instead@@maps.choroplethMap.rendererFailed:The map renderer failed to start.`,
        );
        console.error('Choropleth map could not be created', error);
        return;
      }
      map.addControl(
        new NavigationControl({ showCompass: rotatable, visualizePitch: rotatable }),
        this.controlsPosition(),
      );
      // "Reset view" and the "Keyboard" control (rendered by the template) sit under the zoom buttons.
      const resetControl = this.resetControl()?.nativeElement;
      if (resetControl) {
        map.addControl(
          { onAdd: () => resetControl, onRemove: () => resetControl.remove() },
          this.controlsPosition(),
        );
      }
      const keysControl = this.keysControl()?.nativeElement;
      if (keysControl) {
        map.addControl(
          { onAdd: () => keysControl, onRemove: () => keysControl.remove() },
          this.controlsPosition(),
        );
      }
      if (!rotatable) {
        map.touchZoomRotate.disableRotation();
        map.keyboard.disableRotation();
      }
      map.on('moveend', () => this.viewChanged.emit(currentView(map)));
      // A still cannot follow the camera: a move ends the cross-fade at once.
      map.on('movestart', () => this.endFade());

      map.on('error', (event) => {
        // A feature layer's tiles could not be read: say so in the panel, not only in the console.
        // Source errors carry the source id (MapLibre adds it to the event object at runtime).
        const sourceId = (event as { sourceId?: unknown }).sourceId;
        if (typeof sourceId === 'string' && sourceId.startsWith(FEATURE_LAYER_PREFIX)) {
          this.featureLayerFailed.emit(sourceId.slice(FEATURE_LAYER_PREFIX.length));
          return;
        }
        const failedTiles =
          sourceId === SOURCE_ID
            ? this.fillTiles
            : sourceId === OVERLAY_SOURCE && this.uploadedOverlay
              ? tilesOf(this.uploadedOverlay.boundaries)
              : null;
        if (failedTiles) {
          this.boundaryTilesFailed.emit(failedTiles.url);
          return;
        }
        // Basemap unreachable (no SLA, see risk R-06): fall back to boundaries-only rendering.
        if (!this.styleReady && !this.usedFallback) {
          this.usedFallback = true;
          map.setStyle(fallbackStyle(this.theme()));
        }
      });
      map.on('style.load', () => {
        this.styleReady = true;
        this.uploaded = undefined;
        this.uploadedOverlay = undefined;
        this.uploadedLayers = [];
        this.sync();
      });
      this.registerInteractions(map);
      this.map = map;

      const resizeObserver = new ResizeObserver(() => map.resize());
      resizeObserver.observe(this.container().nativeElement);
      destroyRef.onDestroy(() => {
        resizeObserver.disconnect();
        map.remove();
      });
    });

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
      this.overlay();
      this.attribution();
      this.featureLayers();
      this.selectedFeature();
      this.highlight();
      this.legendHover();
      this.sync();
    });

    // The canvas is the map's tab stop; its name follows the mapped indicator.
    effect(() => {
      const label = this.ariaLabel();
      this.map?.getCanvas().setAttribute('aria-label', label);
    });

    // Say which place was selected (from the map, the keyboard, a table or the search), with its value and rank.
    effect(() => {
      const id = this.selectedId();
      untracked(() => {
        if (this.spokenSelection === undefined || id === this.spokenSelection) {
          this.spokenSelection = id;
          return;
        }
        this.spokenSelection = id;
        this.announcement.set(
          id
            ? $localize`:Said by a screen reader when a place is selected; the place is its name, value and rank@@maps.choroplethMap.selected:Selected ${this.placeText(id)}:place:`
            : $localize`:Said by a screen reader when the map's selection is cleared@@maps.choroplethMap.selectionCleared:Selection cleared.`,
        );
      });
    });

    // Basemap switch: a full style reload; 'style.load' then re-adds the data layers.
    effect(() => {
      const style = this.styleUrl();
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
    this.map.flyTo({
      center: [view.center[0], view.center[1]],
      zoom: view.zoom,
      pitch: view.pitch,
      bearing: view.bearing,
      duration: FLY_DURATION,
      essential: false,
    });
    return true;
  }

  /**
   * Moves the camera to a [minLon, minLat, maxLon, maxLat] box; returns false before the map exists. With `minZoom`,
   * a box that would need less zoom is centred at that zoom instead (a God's Eye scene drawn at the finer level).
   */
  fitBox(
    bounds: readonly [number, number, number, number],
    padding: number | FitPadding = 48,
    maxZoom = 12,
    minZoom = 0,
  ): boolean {
    if (!this.map) {
      return false;
    }
    const camera =
      minZoom > 0
        ? this.map.cameraForBounds(bounds as unknown as LngLatBoundsLike, { padding, maxZoom })
        : undefined;
    if (camera?.center && (camera.zoom ?? 0) < minZoom) {
      this.map.flyTo({
        center: camera.center,
        zoom: minZoom,
        duration: FLY_DURATION,
        essential: false,
      });
      return true;
    }
    // A curved flight (zoom out, travel, zoom in) rather than a jump, so the reader sees where the place is.
    this.map.fitBounds(bounds as unknown as LngLatBoundsLike, {
      padding,
      maxZoom,
      duration: FLY_DURATION,
      essential: false,
    });
    return true;
  }

  /**
   * The map as it is on screen, as a PNG ("Download image", wave 11): waits until the map has loaded what it
   * shows, asks for one more frame and reads the canvas inside that frame's `render` event, when the drawing
   * buffer still holds it (no `preserveDrawingBuffer`, which would slow every frame). Rejects when the map did not
   * start, or when the browser refuses to read the canvas (a tainted canvas: a basemap host that sends no CORS
   * headers); the caller says so in a notice.
   */
  /**
   * One ring that grows once around a point (a new live event, ADR-0050): CSS-animated in under a second
   * (`.lx-map-pulse`, styles.scss), then removed; none under reduced motion or before the map exists. Decorative only:
   * the event is in the table and the summary.
   */
  pulse(lng: number, lat: number, color: string, diameter?: number): void {
    const map = this.map;
    if (!map || reducedMotion()) {
      return;
    }
    // MapLibre positions the marker's element with a transform: the ring that grows is its child.
    const element = document.createElement('div');
    element.setAttribute('aria-hidden', 'true');
    const ring = element.appendChild(document.createElement('div'));
    ring.className = 'lx-map-pulse';
    ring.style.setProperty('--lx-pulse-color', this.ink(color));
    if (diameter !== undefined && diameter > 0) {
      // Starts at the drawn point's edge (its size says its magnitude), so a bigger event's ring is bigger.
      ring.style.width = `${diameter}px`;
      ring.style.height = `${diameter}px`;
    }
    const marker = new Marker({ element }).setLngLat([lng, lat]).addTo(map);
    let removed = false;
    const remove = () => {
      if (!removed) {
        removed = true;
        marker.remove();
      }
    };
    ring.addEventListener('animationend', remove, { once: true });
    setTimeout(remove, PULSE_REMOVE_MS);
  }

  async exportImage(): Promise<ImageSnapshot> {
    const map = this.map;
    if (!map) {
      throw new Error('The map did not start.');
    }
    if (!map.loaded()) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, EXPORT_IDLE_TIMEOUT_MS);
        map.once('idle', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      map.once('render', () => {
        try {
          resolve(map.getCanvas().toDataURL('image/png'));
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
      map.triggerRepaint();
    });
    const canvas = map.getCanvas();
    // What the map's own credits control shows (basemap, boundaries, overlays): the footer repeats it.
    const attribution = this.container().nativeElement.querySelector(
      '.maplibregl-ctrl-attrib-inner',
    );
    return {
      dataUrl,
      width: canvas.clientWidth,
      height: canvas.clientHeight,
      attribution: attribution?.textContent?.trim() ?? '',
    };
  }

  /** A colour as drawn in the current theme. */
  private ink(color: string): string {
    return themedColor(color, this.theme());
  }

  /** Re-colours what is drawn for the current theme: background, hatching, outlines, overlay and feature layers. */
  private applyTheme(map: MapLibreMap): void {
    const theme = this.theme();
    this.drawnTheme = theme;
    if (map.getLayer(FALLBACK_BACKGROUND)) {
      map.setPaintProperty(FALLBACK_BACKGROUND, 'background-color', mapInk(theme).background);
    }
    if (map.hasImage(HATCH_IMAGE)) {
      map.updateImage(HATCH_IMAGE, hatchImage(theme));
    }
    const primary = chartInk(theme).primary;
    for (const layer of [SELECTED_LAYER, HOVER_LAYER, HOVER_GLOW_LAYER, OVERLAY_SELECTED_LAYER]) {
      if (map.getLayer(layer)) {
        map.setPaintProperty(layer, 'line-color', primary);
      }
    }
    if (map.getLayer(FILL_LAYER)) {
      map.setPaintProperty(FILL_LAYER, 'fill-color', [
        'coalesce',
        ['feature-state', 'color'],
        chartInk(theme).noData,
      ]);
    }
    const overlay = this.uploadedOverlay;
    if (overlay && map.getLayer(OVERLAY_LAYER)) {
      map.setPaintProperty(OVERLAY_LAYER, 'line-color', this.ink(overlay.color));
    }
    // Feature layers are re-added in their new colours; sync() also re-colours the fill and its outlines.
    this.uploadedLayers = [];
    this.sync();
  }

  private styleUrl(): BasemapStyle {
    return this.basemapStyle() ?? null;
  }

  private sync(): void {
    const map = this.map;
    const boundaries = this.boundaries();
    if (!map || !this.styleReady || !boundaries) {
      return;
    }

    if (
      !sameBoundaries(this.uploaded, boundaries) ||
      this.uploadedAttribution !== this.attribution()
    ) {
      this.addLayers(map, boundaries);
      this.stated = null;
      this.uploaded = boundaries;
      this.uploadedAttribution = this.attribution();
      // Re-add the overlay and the feature layers so they stay above the fill.
      this.uploadedOverlay = undefined;
      this.uploadedLayers = [];
    }
    this.syncOverlay(map);
    this.syncFeatureLayers(map);

    const scale = this.scale();
    const gaps = scale.gap?.ids;
    // Every place's colour and value (feature-state): only when they can have changed. Setting them re-uploads every
    // drawn tile's paint arrays, so a choice that changes nothing of them (opacity, selection, outlines, overlays)
    // must not repeat it (UX wave: buttons answer at once).
    const stated = { boundaries, values: this.values(), scale, theme: this.theme() };
    if (!sameStates(this.stated, stated) && !this.fadePending) {
      if (fadeWanted(this.stated, stated, this.fillOpacity()) && !reducedMotion()) {
        // New colours of the same places (another indicator, period or values view, a play's next frame): the old
        // ones fade into them. The next frame still shows the old ones; it is copied, then the new ones are set.
        this.fadePending = true;
        map.once('render', () => {
          this.fadePending = false;
          this.startFade(map);
          this.applyStates(map);
        });
        map.triggerRepaint();
      } else {
        this.applyStates(map);
      }
    }
    map.setFilter(GAP_LAYER, ['in', ['get', 'id'], ['literal', gaps ? [...gaps] : []]]);
    map.setFilter(SELECTED_LAYER, ['==', ['get', 'id'], this.selectedId() ?? '']);
    map.setPaintProperty(FILL_LAYER, 'fill-opacity', this.fillOpacityPaint());
    const highlighted = this.highlighted();
    map.setPaintProperty(
      LINE_LAYER,
      'line-opacity',
      highlighted ? (['case', highlighted, 1, DIMMED_OUTLINE] as ExpressionSpecification) : 1,
    );
    const outline = this.outlinePaint();
    map.setPaintProperty(LINE_LAYER, 'line-color', outline['line-color']);
    map.setPaintProperty(LINE_LAYER, 'line-width', outline['line-width']);
    map.setPaintProperty(LINE_LAYER, 'line-offset', outline['line-offset']);
    map.setLayoutProperty(LINE_LAYER, 'visibility', this.showOutlines() ? 'visible' : 'none');
  }

  /** Sets every place's colour and value (feature-state) from the current inputs. */
  private applyStates(map: MapLibreMap): void {
    const boundaries = this.boundaries();
    if (!boundaries || !this.styleReady || !map.getLayer(FILL_LAYER)) {
      return;
    }
    const scale = this.scale();
    const values = this.values();
    const gaps = scale.gap?.ids;
    // On tiles, feature-state is kept per vector layer and applied to every tile as it loads.
    const sourceLayer = this.fillTiles?.layer;
    for (const id of placeIds(boundaries)) {
      // A coverage gap gets the no-data fill under its hatching, never a class colour (ADR-0027).
      const color = this.ink(gaps?.has(id) ? scale.noDataColor : scale.colorFor(values.get(id)));
      map.setFeatureState(
        { source: SOURCE_ID, sourceLayer, id },
        { color, value: values.get(id) ?? null },
      );
    }
    this.stated = { boundaries, values, scale, theme: this.theme() };
  }

  /**
   * Copies the frame just drawn (inside its `render` event, while the drawing buffer still holds it) onto a canvas over
   * the map and fades that out: the old colours dissolve into the new ones. Decorative only; a read refused by the
   * browser or a zero-sized map simply skips it.
   */
  private startFade(map: MapLibreMap): void {
    const source = map.getCanvas();
    if (source.width === 0 || source.height === 0) {
      return;
    }
    this.endFade();
    let still = this.fadeCanvas;
    if (!still) {
      still = document.createElement('canvas');
      still.className = 'lx-fill-fade';
      still.setAttribute('aria-hidden', 'true');
      // Created here, outside the template: placed with inline styles over the map's canvas, never in the way.
      Object.assign(still.style, {
        position: 'absolute',
        left: '0',
        top: '0',
        pointerEvents: 'none',
      });
      this.fadeCanvas = still;
    }
    // Right above the map's canvas: markers, popups and controls stay above the still.
    source.after(still);
    still.width = source.width;
    still.height = source.height;
    still.style.width = `${source.clientWidth}px`;
    still.style.height = `${source.clientHeight}px`;
    still.hidden = false;
    try {
      still.getContext('2d')?.drawImage(source, 0, 0);
    } catch {
      this.endFade();
      return;
    }
    if (typeof still.animate !== 'function') {
      this.endFade();
      return;
    }
    const fade = still.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: FILL_FADE_MS,
      easing: 'ease-out',
      fill: 'forwards',
    });
    this.fade = fade;
    fade.onfinish = () => {
      if (this.fade === fade) {
        this.endFade();
      }
    };
  }

  /** Removes the still at once (a finished fade, a camera move, a new fade). */
  private endFade(): void {
    this.fade?.cancel();
    this.fade = undefined;
    const still = this.fadeCanvas;
    if (still && !still.hidden) {
      still.hidden = true;
      // Frees the copy's memory until the next fade.
      still.width = 0;
      still.height = 0;
    }
  }

  private syncOverlay(map: MapLibreMap): void {
    const overlay = this.overlay();
    if (this.uploadedOverlay !== overlay) {
      for (const layer of [OVERLAY_SELECTED_LAYER, OVERLAY_LAYER]) {
        if (map.getLayer(layer)) {
          map.removeLayer(layer);
        }
      }
      if (map.getSource(OVERLAY_SOURCE)) {
        map.removeSource(OVERLAY_SOURCE);
      }
      if (overlay) {
        map.addSource(
          OVERLAY_SOURCE,
          boundarySource(overlay.boundaries, overlay.attribution ?? ''),
        );
        const from = layerSource(OVERLAY_SOURCE, tilesOf(overlay.boundaries));
        const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
        map.addLayer(
          {
            id: OVERLAY_LAYER,
            type: 'line',
            ...from,
            paint: { 'line-color': this.ink(overlay.color), 'line-width': overlay.width },
          },
          firstSymbol,
        );
        map.addLayer({
          id: OVERLAY_SELECTED_LAYER,
          type: 'line',
          ...from,
          filter: ['==', ['get', 'id'], ''],
          paint: { 'line-color': chartInk(this.theme()).primary, 'line-width': 2.5 },
        });
      }
      this.uploadedOverlay = overlay;
    }
    if (overlay) {
      map.setFilter(OVERLAY_SELECTED_LAYER, ['==', ['get', 'id'], this.selectedId() ?? '']);
    }
  }

  /** Adds, removes or replaces the feature layers whose input changed; restyles the selection. */
  private syncFeatureLayers(map: MapLibreMap): void {
    const layers = this.featureLayers();
    const changed =
      layers.length !== this.uploadedLayers.length ||
      layers.some((l, i) => l !== this.uploadedLayers[i]);
    // A layer whose features alone changed (scheduled trains moving, ADR-0051) gets its new data, not a rebuild.
    if (changed && onlyFeaturesChanged(this.uploadedLayers, layers)) {
      layers.forEach((l, i) => {
        if (l !== this.uploadedLayers[i]) {
          (map.getSource(FEATURE_LAYER_PREFIX + l.id) as GeoJSONSource | undefined)?.setData(
            l.data as unknown as Parameters<GeoJSONSource['setData']>[0],
          );
        }
      });
      this.uploadedLayers = layers;
    } else if (changed) {
      // Remove the previous layers and any left on the map under the new ids (e.g. after the fill was re-added).
      for (const old of [...this.uploadedLayers, ...layers]) {
        for (const id of layerIds(old)) {
          if (map.getLayer(id)) {
            map.removeLayer(id);
          }
        }
        if (map.getSource(FEATURE_LAYER_PREFIX + old.id)) {
          map.removeSource(FEATURE_LAYER_PREFIX + old.id);
        }
      }
      const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
      // Polygons and lines below the place labels, points above them; all keep the input order.
      for (const layer of layers) {
        this.addFeatureLayer(map, layer, layer.kind === 'point' ? undefined : firstSymbol);
      }
      this.uploadedLayers = layers;
    }
    const selected = this.selectedFeature();
    for (const layer of layers) {
      const id = selected?.layerId === layer.id ? selected.featureId : '';
      const [, , highlight] = layerIds(layer);
      map.setFilter(highlight, ['==', ['get', 'id'], id]);
    }
  }

  private addFeatureLayer(map: MapLibreMap, layer: MapFeatureLayer, before?: string): void {
    const source = FEATURE_LAYER_PREFIX + layer.id;
    map.addSource(source, featureSource(layer));
    // A tiled layer names its vector layer in every map layer that draws it.
    const tiles = tileSource(layer);
    const from = tiles ? { source, 'source-layer': tiles.layer } : { source };
    const shown = shownFilter(layer);
    const only = shown ? { filter: shown } : {};
    const color = themedExpression(colorExpression(layer), this.theme());
    const primary = chartInk(this.theme()).primary;
    const [main, outline, highlight] = layerIds(layer);
    if (layer.kind === 'polygon') {
      map.addLayer(
        {
          id: main,
          type: 'fill',
          ...from,
          ...only,
          // Without antialiasing, cells that share an edge show no hairline between them.
          paint: {
            'fill-color': color,
            'fill-opacity': layer.solid ? SOLID_OPACITY : 0.28,
            'fill-antialias': !layer.solid,
          },
        },
        before,
      );
      map.addLayer(
        {
          id: outline,
          type: 'line',
          ...from,
          ...only,
          paint: {
            'line-color': color,
            'line-width': layer.solid ? 0 : 1,
            'line-opacity': layer.solid ? 0 : 0.9,
          },
        },
        before,
      );
      map.addLayer(
        {
          id: highlight,
          type: 'line',
          ...from,
          filter: ['==', ['get', 'id'], ''],
          paint: { 'line-color': primary, 'line-width': 2 },
        },
        before,
      );
      return;
    }
    if (layer.kind === 'line') {
      // Longer (wider) lines first, so short ones stay visible on top of them.
      const layout = {
        'line-cap': 'round' as const,
        'line-join': 'round' as const,
        ...(layer.sizeBy
          ? { 'line-sort-key': ['coalesce', ['to-number', ['get', layer.sizeBy.property]], 0] }
          : {}),
      };
      map.addLayer(
        {
          id: main,
          type: 'line',
          ...from,
          layout: layout as LineLayerSpecification['layout'],
          paint: {
            'line-color': color,
            'line-width': lineWidth(layer.sizeBy) as ExpressionSpecification,
            'line-opacity': 0.9,
            ...(layer.dashed ? { 'line-dasharray': [2, 2] } : {}),
          },
        },
        before,
      );
      // The selection outline sits under nothing else of the layer: it is drawn wider, after it.
      map.addLayer(
        {
          id: highlight,
          type: 'line',
          ...from,
          filter: ['==', ['get', 'id'], ''],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': primary,
            'line-width': lineWidth(layer.sizeBy, LINE_HIGHLIGHT_EXTRA) as ExpressionSpecification,
            'line-opacity': 0.6,
          },
        },
        before,
      );
      return;
    }
    const radius = radiusExpression(layer);
    // Larger and higher values draw on top, so they are not hidden under their neighbours.
    const sortKey =
      typeof layer.color === 'object' && 'bands' in layer.color
        ? bandExpression(layer.color, (b) => b.rank, -1)
        : (layer.sizeBy?.property ??
          (typeof layer.color === 'object' && 'breaks' in layer.color
            ? layer.color.property
            : null));
    map.addLayer(
      {
        id: main,
        type: 'circle',
        ...from,
        ...only,
        layout:
          typeof sortKey === 'string'
            ? { 'circle-sort-key': ['coalesce', ['to-number', ['get', sortKey]], -1] }
            : sortKey
              ? { 'circle-sort-key': sortKey }
              : {},
        paint: layer.outlined
          ? {
              'circle-color': color,
              'circle-radius': radius,
              'circle-opacity': pointOpacity(layer, 0.25),
              'circle-stroke-color': color,
              'circle-stroke-width': 2,
              'circle-stroke-opacity': pointOpacity(layer, 1),
            }
          : {
              'circle-color': color,
              'circle-radius': radius,
              'circle-opacity': pointOpacity(layer, 0.85),
              // A ring in the surface colour keeps overlapping points apart.
              'circle-stroke-color': this.ink(MAP_INK.separator),
              'circle-stroke-width': 1,
            },
      },
      before,
    );
    // The outline slot is unused for points; the highlight ring sits above the circle.
    map.addLayer(
      {
        id: highlight,
        type: 'circle',
        ...from,
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'circle-color': 'rgba(0,0,0,0)',
          'circle-radius': radius,
          'circle-stroke-color': primary,
          'circle-stroke-width': 2.5,
        },
      },
      before,
    );
  }

  private addLayers(map: MapLibreMap, boundaries: MapBoundaries): void {
    this.hoveredId = null;
    this.pointedId.set(null);
    for (const layer of [
      SELECTED_LAYER,
      HOVER_LAYER,
      HOVER_GLOW_LAYER,
      LINE_LAYER,
      GAP_LAYER,
      FILL_LAYER,
    ]) {
      if (map.getLayer(layer)) {
        map.removeLayer(layer);
      }
    }
    const tiles = tilesOf(boundaries);
    const existing = map.getSource(SOURCE_ID);
    if (existing?.type === 'geojson' && !tiles && this.uploadedAttribution === this.attribution()) {
      (existing as GeoJSONSource).setData(
        boundaries as unknown as Parameters<GeoJSONSource['setData']>[0],
      );
    } else {
      // A source's attribution and type are fixed when it is added: a new one needs a new source.
      if (existing) {
        map.removeSource(SOURCE_ID);
      }
      map.addSource(SOURCE_ID, boundarySource(boundaries, this.attribution()));
    }
    this.fillTiles = tiles;
    const from = layerSource(SOURCE_ID, tiles);

    // Draw data below the basemap's labels so place names stay readable.
    const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    map.addLayer(
      {
        id: FILL_LAYER,
        type: 'fill',
        ...from,
        paint: {
          'fill-color': ['coalesce', ['feature-state', 'color'], chartInk(this.theme()).noData],
          'fill-opacity': this.fillOpacityPaint(),
          'fill-opacity-transition': { duration: 300, delay: 0 },
        },
      },
      firstSymbol,
    );
    if (!map.hasImage(HATCH_IMAGE)) {
      map.addImage(HATCH_IMAGE, hatchImage(this.theme()));
    }
    map.addLayer(
      {
        id: GAP_LAYER,
        type: 'fill',
        ...from,
        filter: ['in', ['get', 'id'], ['literal', []]],
        paint: { 'fill-pattern': HATCH_IMAGE },
      },
      firstSymbol,
    );
    map.addLayer(
      {
        id: LINE_LAYER,
        type: 'line',
        ...from,
        paint: this.outlinePaint(),
      },
      firstSymbol,
    );
    map.addLayer(
      {
        id: HOVER_GLOW_LAYER,
        type: 'line',
        ...from,
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'line-color': chartInk(this.theme()).primary,
          'line-width': 7,
          'line-blur': 5,
          'line-opacity': 0.35,
        },
      },
      firstSymbol,
    );
    map.addLayer(
      {
        id: HOVER_LAYER,
        type: 'line',
        ...from,
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'line-color': chartInk(this.theme()).primary,
          'line-width': 1.5,
          'line-opacity': 0.6,
        },
      },
      firstSymbol,
    );
    map.addLayer({
      id: SELECTED_LAYER,
      type: 'line',
      ...from,
      filter: ['==', ['get', 'id'], ''],
      paint: { 'line-color': chartInk(this.theme()).primary, 'line-width': 2.5 },
    });
    this.drawnTheme = this.theme();
  }

  /** Fill opacity, a little stronger on the place under the pointer (feature-state `hover`); none without a fill. */
  private fillOpacityPaint(): ExpressionSpecification | number {
    const opacity = this.fillOpacity();
    if (opacity <= 0) {
      return 0;
    }
    const highlighted = this.highlighted();
    if (highlighted) {
      // The entry's places a little stronger, the others faint; the place under the pointer keeps its own strength.
      return [
        'case',
        highlighted,
        Math.min(opacity + 0.3, 1),
        ['boolean', ['feature-state', 'hover'], false],
        opacity,
        opacity * DIMMED_SHARE,
      ] as ExpressionSpecification;
    }
    return [
      'case',
      ['boolean', ['feature-state', 'hover'], false],
      Math.min(opacity + 0.2, 1),
      opacity,
    ] as ExpressionSpecification;
  }

  /** The highlighted legend entry's places, as a paint condition; null when none. */
  private highlighted(): ExpressionSpecification | null {
    return highlightCondition(this.highlight() ?? this.legendHover(), this.scale(), (c) =>
      this.ink(c),
    ) as ExpressionSpecification | null;
  }

  /** Marks the place under the pointer: feature-state for the fill, a filter for the outline. */
  private setHovered(map: MapLibreMap, id: string | null): void {
    if (id === this.hoveredId || !map.getLayer(HOVER_LAYER)) {
      return;
    }
    const sourceLayer = this.fillTiles?.layer;
    if (this.hoveredId !== null) {
      map.setFeatureState({ source: SOURCE_ID, sourceLayer, id: this.hoveredId }, { hover: false });
    }
    if (id !== null) {
      map.setFeatureState({ source: SOURCE_ID, sourceLayer, id }, { hover: true });
    }
    map.setFilter(HOVER_LAYER, ['==', ['get', 'id'], id ?? '']);
    map.setFilter(HOVER_GLOW_LAYER, ['==', ['get', 'id'], id ?? '']);
    this.hoveredId = id;
    this.pointedId.set(id);
  }

  /**
   * Paint of the places' outlines. Tinted: the place's colour (feature-state), offset inward by half the width; ring
   * winding is normalised by the tilers (exterior rings clockwise on screen), so a positive offset lies inside.
   */
  private outlinePaint() {
    const width = this.outlineWidth();
    if (!this.tintOutlines()) {
      return { 'line-color': this.ink(this.outlineColor()), 'line-width': width, 'line-offset': 0 };
    }
    return {
      'line-color': [
        'coalesce',
        ['feature-state', 'color'],
        this.ink(this.outlineColor()),
      ] as ExpressionSpecification,
      'line-width': width,
      'line-offset': width / 2,
    };
  }

  private registerInteractions(map: MapLibreMap): void {
    const popup = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
      className: 'lx-map-popup',
    });

    // One handler for every layer: features of the top-most feature layer win over the place under them.
    map.on('mousemove', (e) => {
      const spot = this.spotAt(map, e.point);
      map.getCanvas().style.cursor = spot ? 'pointer' : '';
      const place = map.getLayer(FILL_LAYER)
        ? map.queryRenderedFeatures(e.point, { layers: [FILL_LAYER] })[0]?.properties?.['id']
        : undefined;
      this.setHovered(map, typeof place === 'string' ? place : null);
      if (spot) {
        popup.setLngLat(e.lngLat).setDOMContent(spot.element).addTo(map);
      } else {
        popup.remove();
      }
    });
    map.on('mouseout', () => {
      map.getCanvas().style.cursor = '';
      this.setHovered(map, null);
      popup.remove();
    });
    map.on('click', (e) => {
      const hit = this.featureAt(map, e.point);
      if (hit && opensCard(hit.layer.kind) && !hit.layer.noCard) {
        this.featureSelected.emit({
          layerId: hit.layer.id,
          featureId: String(hit.properties['id']),
          properties: hit.properties,
        });
        return;
      }
      const id = map.getLayer(FILL_LAYER)
        ? map.queryRenderedFeatures(e.point, { layers: [FILL_LAYER] })[0]?.properties?.['id']
        : undefined;
      if (typeof id === 'string') {
        this.entitySelected.emit(id);
      }
    });
    this.registerKeyboard(map, popup);
  }

  /**
   * Keyboard use of the map (see the class comment). MapLibre's keyboard handler (on by default) pans and zooms; this
   * adds selection, moving between places, the centre tooltip and what the live region says.
   */
  private registerKeyboard(map: MapLibreMap, popup: Popup): void {
    const canvas = map.getCanvas();
    canvas.setAttribute('role', 'application');
    canvas.setAttribute(
      'aria-roledescription',
      $localize`:What a screen reader calls the map element (its role)@@maps.choroplethMap.roleDescription:map`,
    );
    canvas.setAttribute('aria-label', this.ariaLabel());
    canvas.setAttribute('aria-describedby', this.instructionsId);
    let centre: string | null = null;
    // The last centre message said: a later message (a selection, N / P) is newer news than the centre.
    let centreSaid: string | null = null;
    // Shows the tooltip of what is under the centre mark; says it when asked to or when it changed.
    const showCentre = (speak: boolean) => {
      const spot = this.spotAt(map, map.project(map.getCenter()));
      if (spot) {
        popup.setLngLat(map.getCenter()).setDOMContent(spot.element).addTo(map);
      } else {
        popup.remove();
      }
      const key = spot?.key ?? '';
      if (speak && key !== centre) {
        centreSaid = spot
          ? $localize`:Said by a screen reader, what is under the centre mark of the map@@maps.choroplethMap.centre:Centre of the map: ${spot.text}:place:`
          : NO_PLACE_AT_CENTRE;
        this.announcement.set(centreSaid);
      }
      centre = key;
    };
    // Keyboard use starts with focus from Tab (:focus-visible) or with the first key after a click.
    const startKeyboard = () => {
      if (!this.keyboardActive()) {
        this.keyboardActive.set(true);
        centre = null;
        showCentre(true);
      }
    };
    canvas.addEventListener('focus', () => {
      if (focusVisible(canvas)) {
        startKeyboard();
      }
    });
    canvas.addEventListener('blur', () => {
      this.keyboardActive.set(false);
      popup.remove();
    });
    canvas.addEventListener('pointerdown', () => this.keyboardActive.set(false));
    map.on('moveend', () => {
      const moved = this.keyboardMove;
      this.keyboardMove = false;
      if (this.keyboardActive() && document.activeElement === canvas) {
        showCentre(moved);
      }
    });
    // Boundaries and tiles can finish rendering after focus or after a move; whatever is under the centre mark then is
    // said once when it differs from what was last said (an unchanged centre stays quiet), unless something else was
    // said since the last centre message: a selection made meanwhile is not talked over (the tooltip still updates).
    map.on('idle', () => {
      this.findSelectedInTiles(map);
      if (this.keyboardActive() && document.activeElement === canvas) {
        showCentre(centreSaid === null || this.announcement() === centreSaid);
      }
    });
    canvas.addEventListener('keydown', (event) => {
      if (
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key !== 'Tab' &&
        event.key !== 'Shift'
      ) {
        startKeyboard();
      }
      if (this.handleKey(event, map, popup)) {
        event.preventDefault();
      }
    });
  }

  /** The last place N or P asked for, and the place shown when it asked (see `handleKey`). */
  private stepRequested: { readonly from: string | null; readonly to: string } | null = null;

  /** One key on the focused map; true when it was used here (MapLibre handles the camera keys itself). */
  private handleKey(
    event: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>,
    map?: MapLibreMap,
    popup?: Popup,
  ): boolean {
    const action = mapKeyAction(event, this.extraKeys());
    switch (action) {
      case 'camera':
        this.keyboardMove = true;
        return false;
      case 'next':
      case 'previous': {
        // A second key before the page has passed the first request back steps from that request, not from the
        // place before it (the input catches up one change detection later).
        const shown = this.selectedId();
        const current = this.stepRequested?.from === shown ? this.stepRequested.to : shown;
        const next = stepPlace(this.keyboardOrder(), current, action === 'next' ? 1 : -1);
        if (!next) {
          this.announcement.set(
            $localize`:Said by a screen reader when N or P is pressed and no place has a value@@maps.choroplethMap.noPlaces:There are no places on this map yet.`,
          );
        } else if (next !== current) {
          this.stepRequested = { from: shown, to: next };
          this.placeRequested.emit(next);
        }
        return true;
      }
      case 'select':
        if (map) {
          this.selectAtCentre(map);
        }
        return true;
      case 'close': {
        const open = !!popup?.isOpen();
        popup?.remove();
        return open;
      }
      case 'help':
        this.openHelp(map?.getCanvas() ?? null);
        return true;
      case 'extra': {
        const lower = event.key.toLowerCase();
        const binding = this.extraKeys().find(
          (b) => b.keys.includes(event.key) || b.keys.includes(lower),
        );
        if (binding) {
          this.extraKey.emit(binding.keys[0]);
        }
        return true;
      }
      default:
        return false;
    }
  }

  /** The "Keyboard" control: opens or closes the list of keys. */
  protected toggleHelp(opener: EventTarget | null): void {
    if (this.helpOpen()) {
      this.closeHelp();
    } else {
      this.openHelp(opener instanceof HTMLElement ? opener : null);
    }
  }

  /** Opens the list of keys and moves focus into it; `returnTo` gets focus back when it closes. */
  private openHelp(returnTo: HTMLElement | null): void {
    this.helpReturn = returnTo;
    this.helpOpen.set(true);
    afterNextRender(() => this.helpDialog()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Closes the list of keys (Escape or its close button) and returns focus to what opened it. */
  protected closeHelp(): void {
    this.helpOpen.set(false);
    this.helpReturn?.focus();
    this.helpReturn = null;
  }

  /** Enter or Space: selects the point under the centre mark, else the place, like a click there. */
  private selectAtCentre(map: MapLibreMap): void {
    const point = map.project(map.getCenter());
    const hit = this.featureAt(map, point);
    if (hit && opensCard(hit.layer.kind) && !hit.layer.noCard) {
      const name = String(hit.properties['name'] ?? '');
      this.featureSelected.emit({
        layerId: hit.layer.id,
        featureId: String(hit.properties['id']),
        properties: hit.properties,
      });
      this.announcement.set(
        $localize`:Said by a screen reader when a place is selected; the place is its name, value and rank@@maps.choroplethMap.selected:Selected ${placeSummary(name, hit.layer.describe(hit.properties), null)}:place:`,
      );
      return;
    }
    const id = map.getLayer(FILL_LAYER)
      ? map.queryRenderedFeatures(point, { layers: [FILL_LAYER] })[0]?.properties?.['id']
      : undefined;
    if (typeof id === 'string') {
      this.entitySelected.emit(id);
    } else {
      this.announcement.set(NO_PLACE_AT_CENTRE);
    }
  }

  /** The tooltip at a screen point: the top-most feature-layer feature and/or the place under it. */
  private spotAt(map: MapLibreMap, point: { x: number; y: number }): MapSpot | null {
    const hit = this.featureAt(map, point);
    const place = map.getLayer(FILL_LAYER)
      ? map.queryRenderedFeatures([point.x, point.y], { layers: [FILL_LAYER] })[0]
      : undefined;
    if (!hit && !place) {
      return null;
    }
    const element = document.createElement('div');
    const said: string[] = [];
    let key = '';
    if (hit) {
      const name = String(hit.properties['name'] ?? '');
      const lines = hit.layer.describe(hit.properties);
      appendLines(element, name, lines);
      said.push(placeSummary(name, lines, null));
      key = `${hit.layer.id}/${String(hit.properties['id'])}`;
    }
    if (place && (!hit || hit.layer.kind === 'polygon')) {
      const placeId = String(place.properties?.['id'] ?? place.id);
      const name = String(place.properties?.['name'] ?? this.nameOf(placeId));
      const lines = this.placeLines(placeId);
      appendLines(element, name, lines, !!hit);
      said.push(placeSummary(name, lines, this.rankOf(placeId)));
      key += `|${placeId}`;
    }
    return { element, text: said.join(' '), key };
  }

  /** What the tooltip says under a place's name: its value (or both values), flag and better/worse, and the value note. */
  private placeLines(id: string): readonly string[] {
    const lines = this.valueLines(id);
    const note = this.valueNote();
    return note && lines.length > 0 ? [...lines, note] : lines;
  }

  private valueLines(id: string): readonly string[] {
    const describe = this.describePlace();
    if (describe) {
      return describe(id);
    }
    // With no indicator mapped (empty values), the place is named only. A coverage gap is not compared with the
    // reference (ADR-0027): its flag says what the value means.
    return this.values().size > 0
      ? valueTooltipLines(
          this.values().get(id) ?? null,
          this.flagOf()?.(id) ?? null,
          this.format(),
          this.scale().gap?.ids.has(id) ? undefined : this.scale().reference,
        )
      : [];
  }

  private rankOf(id: string): PlaceRank | null {
    return placeRank(this.ranked(), id, this.direction());
  }

  /** "North: 100 people; Worse than Testland (300 people); 2nd highest of 2." */
  private placeText(id: string): string {
    return placeSummary(this.nameOf(id), this.placeLines(id), this.rankOf(id));
  }

  private nameOf(id: string): string {
    const named = this.placeName()?.(id);
    if (named) {
      return named;
    }
    const boundaries = this.boundaries();
    const feature =
      boundaries && !isTiled(boundaries) ? boundaries.features.find((f) => f.id === id) : undefined;
    return feature?.properties.name ?? id;
  }

  /**
   * Looks for the selected feature of a tiled layer in its loaded tiles and emits it with its properties
   * ({@link selectedFeatureFound}), once per selection. A feature not in any loaded tile is looked for again at the next
   * idle (after a move or a zoom).
   */
  private findSelectedInTiles(map: MapLibreMap): void {
    const selected = this.selectedFeature();
    const key = selected ? `${selected.layerId}/${selected.featureId}` : null;
    if (!selected) {
      this.foundSelection = null;
      return;
    }
    if (key === this.foundSelection) {
      return;
    }
    const layer = this.uploadedLayers.find((l) => l.id === selected.layerId);
    const tiles = layer ? tileSource(layer) : null;
    const source = FEATURE_LAYER_PREFIX + selected.layerId;
    if (!tiles || !map.getSource(source)) {
      return;
    }
    const [feature] = map.querySourceFeatures(source, {
      sourceLayer: tiles.layer,
      filter: ['==', ['to-string', ['get', 'id']], selected.featureId],
    });
    if (feature) {
      this.foundSelection = key;
      this.selectedFeatureFound.emit({
        layerId: selected.layerId,
        featureId: selected.featureId,
        properties: (feature.properties ?? {}) as Record<string, OverlayValue>,
      });
    }
  }

  /** Top-most feature-layer feature at a screen point (points, then lines, then polygons; later layers first). */
  private featureAt(
    map: MapLibreMap,
    point: { x: number; y: number },
  ): { layer: MapFeatureLayer; properties: Record<string, OverlayValue> } | null {
    // Later layers are drawn on top; the sort is stable, so that order holds within each kind.
    const layers = [...this.uploadedLayers]
      .reverse()
      .sort((a, b) => drawOrder(b.kind) - drawOrder(a.kind));
    for (const layer of layers) {
      const [main] = layerIds(layer);
      if (!map.getLayer(main)) {
        continue;
      }
      // A few pixels of slack make small points and thin lines easy to hit.
      const feature = map.queryRenderedFeatures(hitBox(layer.kind, point), { layers: [main] })[0];
      if (feature) {
        return { layer, properties: (feature.properties ?? {}) as Record<string, OverlayValue> };
      }
    }
    return null;
  }
}

/**
 * Tooltip lines for a place's value: the value with the source's flag in words ("16,800 EUR (provisional)"), and
 * better or worse than the scale's reference when it has one.
 */
export function valueTooltipLines(
  value: number | null | undefined,
  flag: string | null,
  format: (value: number) => string,
  reference: ScaleReference | undefined,
): string[] {
  if (value === null || value === undefined) {
    return [$localize`:Tooltip line of a place without a value@@maps.choroplethMap.noData:No data`];
  }
  const text = flag ? `${format(value)} (${flag})` : format(value);
  return reference
    ? [
        text,
        comparisonWithValue(
          verdictOf(value, reference.value, reference.direction),
          reference,
          format,
        ),
        // Against a cited target (ADR-0057), the country's value stays in words.
        ...[citedNationalText(reference, format)].filter((line): line is string => line !== null),
      ]
    : [text];
}

/**
 * The hatching of coverage-gap places (ADR-0027): grey 45° lines on transparent, 8 × 8 px, tiling seamlessly, so the
 * no-data fill shows between them (dark grey in light, light grey in dark: {@link mapInk}). Texture, not a colour: it
 * stays apart from every class colour.
 */
export function hatchImage(theme: ColorTheme = 'light'): {
  width: number;
  height: number;
  data: Uint8Array;
} {
  const ink = mapInk(theme).hatch;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16));
  const size = 8;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // One-pixel-wide anti-diagonal, wrapping around the tile edges.
      if ((x + y) % size === 0 || (x + y + 1) % size === 0) {
        const i = (y * size + x) * 4;
        data.set([r, g, b, (x + y) % size === 0 ? 0xff : 0x80], i);
      }
    }
  }
  return { width: size, height: size, data };
}

function tilesOf(boundaries: BoundaryCollection | MapTileSource): MapTileSource | null {
  return isTiled(boundaries) ? boundaries : null;
}

/** Every place id the fill is coloured for. */
function placeIds(boundaries: MapBoundaries): readonly string[] {
  return isTiled(boundaries) ? boundaries.ids : boundaries.features.map((f) => f.id);
}

/** The same polygons: the same collection, or the same archive and vector layer (ids may be a new array). */
function sameBoundaries(a: MapBoundaries | undefined, b: MapBoundaries): boolean {
  return a === b || (!!a && isTiled(a) && isTiled(b) && a.url === b.url && a.layer === b.layer);
}

/** A GeoJSON source, or a vector source over a `pmtiles://` archive; both promote `id` for feature-state. */
export function boundarySource(
  boundaries: BoundaryCollection | MapTileSource,
  attribution: string,
): SourceSpecification {
  return isTiled(boundaries)
    ? { type: 'vector', url: `pmtiles://${boundaries.url}`, promoteId: 'id', attribution }
    : {
        type: 'geojson',
        data: boundaries as unknown as Parameters<GeoJSONSource['setData']>[0],
        promoteId: 'id',
        attribution,
      };
}

/** The source of a map layer, naming the vector layer when it is tiled. */
export function layerSource(
  source: string,
  tiles: MapTileSource | null,
): { source: string; 'source-layer'?: string } {
  return tiles ? { source, 'source-layer': tiles.layer } : { source };
}

/** The MapLibre filter of a layer's `filter`: its property, as text, starts with the prefix. */
export function shownFilter(layer: MapFeatureLayer): ExpressionSpecification | undefined {
  const f = layer.filter;
  return f
    ? ['==', ['slice', ['to-string', ['get', f.property]], 0, f.prefix.length], f.prefix]
    : undefined;
}

function tileSource(layer: MapFeatureLayer): MapTileSource | null {
  return 'url' in layer.data ? layer.data : null;
}

function featureSource(layer: MapFeatureLayer): SourceSpecification {
  const attribution = layer.attribution ?? '';
  const tiles = tileSource(layer);
  return tiles
    ? { type: 'vector', url: `pmtiles://${tiles.url}`, promoteId: 'id', attribution }
    : {
        type: 'geojson',
        data: layer.data as unknown as Parameters<GeoJSONSource['setData']>[0],
        promoteId: 'id',
        attribution,
      };
}

/**
 * Whether `next` differs from `previous` in its GeoJSON features only (same id, kind, style and functions), so the
 * map can set the source's data instead of rebuilding its layers.
 */
/**
 * Whether the map can keep its feature layers and only give some of them new data: the same layers in the same
 * order, each unchanged or with only its features changed. A layer switched off or added always rebuilds (an empty
 * or shorter list must not pass, or the removed layers stay drawn).
 */
export function onlyFeaturesChanged(
  previous: readonly MapFeatureLayer[],
  next: readonly MapFeatureLayer[],
): boolean {
  return (
    previous.length === next.length &&
    next.every((l, i) => l === previous[i] || onlyDataChanged(previous[i], l))
  );
}

export function onlyDataChanged(
  previous: MapFeatureLayer | undefined,
  next: MapFeatureLayer,
): boolean {
  if (!previous || 'url' in previous.data || 'url' in next.data) {
    return false;
  }
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]) as Set<
    keyof MapFeatureLayer
  >;
  return [...keys].every((k) => k === 'data' || previous[k] === next[k]);
}

/** [main, outline, highlight] MapLibre layer ids of a feature layer. */
function layerIds(layer: MapFeatureLayer): readonly [string, string, string] {
  const base = FEATURE_LAYER_PREFIX + layer.id;
  return [`${base}-main`, `${base}-outline`, `${base}-highlight`];
}

/** An expression with every palette colour in it drawn in `theme` ({@link themedColor}); other strings untouched. */
export function themedExpression<T>(expression: T, theme: ColorTheme): T {
  if (typeof expression === 'string') {
    return themedColor(expression, theme) as T;
  }
  return Array.isArray(expression)
    ? (expression.map((part: unknown) => themedExpression(part, theme)) as T)
    : expression;
}

function colorExpression(layer: MapFeatureLayer): string | ExpressionSpecification {
  const color = layer.color;
  if (typeof color === 'string') {
    return color;
  }
  if ('bands' in color) {
    return bandExpression(color, (b) => b.color, color.fallback);
  }
  if ('breaks' in color) {
    const value = ['get', color.property];
    const steps = color.breaks.flatMap((b, i) => [b, color.colors[i + 1]]);
    return [
      'case',
      ['==', ['typeof', value], 'number'],
      steps.length > 0 ? ['step', value, color.colors[0], ...steps] : color.colors[0],
      color.fallback,
    ] as unknown as ExpressionSpecification;
  }
  const pairs = Object.entries(color.colors).flat();
  return pairs.length === 0
    ? color.fallback
    : ([
        'match',
        ['coalesce', ['get', color.property], ''],
        ...pairs,
        color.fallback,
      ] as unknown as ExpressionSpecification);
}

/** One output per band: the first band whose bound the value does not exceed; `missing` when there is no number. */
function bandExpression<T extends string | number>(
  color: { readonly property: string; readonly bands: readonly MapBand[] },
  pick: (band: MapBand) => T,
  missing: T,
): ExpressionSpecification {
  const value = ['get', color.property];
  const bounded = color.bands.filter((b) => b.upTo !== null);
  const open = color.bands.find((b) => b.upTo === null) ?? color.bands[color.bands.length - 1];
  return [
    'case',
    ['!=', ['typeof', value], 'number'],
    missing,
    ...bounded.flatMap((b) => [['<=', value, b.upTo], pick(b)]),
    pick(open),
  ] as unknown as ExpressionSpecification;
}

/** A point layer's opacity: `full` times its `opacityBy` property (0–1) when it has one. */
function pointOpacity(layer: MapFeatureLayer, full: number): number | ExpressionSpecification {
  return layer.opacityBy
    ? ['*', full, ['coalesce', ['to-number', ['get', layer.opacityBy]], 1]]
    : full;
}

function radiusExpression(layer: MapFeatureLayer): number | ExpressionSpecification {
  const size = layer.sizeBy;
  const color = layer.color;
  if (!size && typeof color === 'object' && 'bands' in color) {
    return bandExpression(color, (b) => b.radius, MISSING_POINT_RADIUS);
  }
  if (!size && typeof color === 'object' && 'breaks' in color) {
    // Coloured by a value: features without one stay visible but recede.
    return ['case', ['==', ['typeof', ['get', color.property]], 'number'], 6, MISSING_POINT_RADIUS];
  }
  if (!size) {
    return 5;
  }
  const [min, max] = size.domain;
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['to-number', ['get', size.property]], min],
    min,
    POINT_RADIUS[0],
    max,
    POINT_RADIUS[1],
  ];
}

function appendLines(
  el: HTMLElement,
  title: string,
  lines: readonly string[],
  secondary = false,
): void {
  const heading = document.createElement(secondary ? 'div' : 'strong');
  heading.textContent = title;
  if (secondary) {
    heading.className = 'lx-popup-secondary';
  }
  el.append(heading);
  for (const line of lines) {
    const body = document.createElement('div');
    body.textContent = line;
    el.append(body);
  }
}

/** Whether the element shows keyboard focus (false where the selector is not supported). */
function focusVisible(element: Element): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return false;
  }
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function currentView(map: MapLibreMap): MapView {
  const center = map.getCenter();
  return {
    center: [round(center.lng, 4), round(center.lat, 4)],
    zoom: round(map.getZoom(), 2),
    pitch: Math.round(map.getPitch()),
    bearing: Math.round(map.getBearing()),
  };
}

/** What the places' colours and values (feature-state) are computed from. */
export interface PlaceStates {
  readonly boundaries: MapBoundaries;
  readonly values: ReadonlyMap<string, number>;
  readonly scale: ColorScale;
  readonly theme: ColorTheme;
}

/**
 * Whether new colours should fade in from the old ones: the same places already coloured (not the first draw, not a new
 * level or theme), a fill that shows, and new values or a new scale.
 */
export function fadeWanted(
  before: PlaceStates | null,
  now: PlaceStates,
  fillOpacity: number,
): boolean {
  return (
    before !== null &&
    fillOpacity > 0 &&
    sameBoundaries(before.boundaries, now.boundaries) &&
    before.theme === now.theme &&
    (before.values !== now.values || before.scale !== now.scale)
  );
}

/** Whether the places' feature-state set from `before` still holds for `now` (same inputs, by identity). */
function sameStates(before: PlaceStates | null, now: PlaceStates): boolean {
  return (
    before !== null &&
    sameBoundaries(before.boundaries, now.boundaries) &&
    before.values === now.values &&
    before.scale === now.scale &&
    before.theme === now.theme
  );
}
