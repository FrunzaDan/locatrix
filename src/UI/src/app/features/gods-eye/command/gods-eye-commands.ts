import { computed, inject } from '@angular/core';
import { valueOf } from '../../../core/stores/resource-value';
import { liveFeedAdapter } from '../../../shared/live/live-feed-adapters';
import { isTiled } from '../../../shared/map/geometry';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeBoundaries } from '../gods-eye-boundaries.service';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeCards } from '../gods-eye-cards.service';
import { GodsEyeLayerChoice } from '../gods-eye-layer-choice.service';
import { DETAIL_ZOOM, GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyeLiveLayers } from '../gods-eye-live-layers.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyePlace } from '../gods-eye-place.service';
import { GodsEyeSelection } from '../gods-eye-selection.service';
import { GodsEyeValues } from '../gods-eye-values.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { MAP_GAPS_VIEW } from '../../../core/stores/country-content';
import { GodsEyeArea } from '../area/gods-eye-area.service';
import { GodsEyeFollow } from '../follow/gods-eye-follow.service';
import { GodsEyeTrainDay } from '../timetable/train-day/gods-eye-train-day.service';
import { GodsEyePins, PinRef } from '../pins/gods-eye-pins.service';
import { CommandAction, CommandContext } from './command-parser';
import { CoordinatePoint, inBox, placeAt } from './coordinates';
import { LayerShortcuts } from '../finder/layer-shortcuts.service';
import { layerWords } from './map-gaps';
import { PlaceNames } from '../../../shared/geography/place-names';

/**
 * What the command box, the page's keys and the place search do to God's Eye (wave A, ADR-0073), through the page's
 * services: the same changes the layer panel makes, so the link and the panels follow as they do from the panel.
 * Create it in an injection context under the page (a field of the page or of a child component).
 */
export class GodsEyeCommands {
  private readonly place = inject(GodsEyePlace);
  private readonly levels = inject(GodsEyeLevels);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly camera = inject(GodsEyeCamera);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly values = inject(GodsEyeValues);
  private readonly live = inject(GodsEyeLiveLayers);
  private readonly panels = inject(GodsEyePanels);
  private readonly selection = inject(GodsEyeSelection);
  private readonly clock = inject(TimetableClock);
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly area = inject(GodsEyeArea);
  private readonly pins = inject(GodsEyePins);
  private readonly cards = inject(GodsEyeCards);
  private readonly follow = inject(GodsEyeFollow);
  private readonly trainDay = inject(GodsEyeTrainDay);
  private readonly shortcuts = inject(LayerShortcuts);

  /** The selected place or feature "pin" acts on, with its name (wave C, ADR-0075). */
  private readonly pinTarget = computed<{ ref: PinRef; name: string } | null>(() => {
    const place = this.place.selectedEntity();
    if (place) {
      return { ref: { kind: 'place', id: place.id }, name: this.placeNames.name(place.id) };
    }
    const card = this.overlays.selectedFeatureCard();
    return card ? { ref: card.pin, name: card.feature.properties.name } : null;
  });

  /** The indicators a command or a question may name, with where each is published and what it measures. */
  private readonly indicators = computed(() => {
    const options = new Map(this.catalog.indicatorOptions().map((o) => [o.key, o]));
    return this.choice.indicatorGroups().flatMap((g) =>
      g.items.map((i) => {
        const option = options.get(i.value);
        return {
          key: i.value,
          label: i.label,
          group: g.label,
          levels: option?.dataset.geoLevels,
          concept: option?.indicator.concept,
        };
      }),
    );
  });

  /** The page's state as the parser reads it. */
  readonly context = computed<CommandContext>(() => {
    const liveOn = this.live.liveIds();
    const target = this.pinTarget();
    return {
      places: (query) => this.place.searchPlaces(query),
      bbox: this.levels.bbox(),
      overlays: this.overlays.overlayEntries().map((e) => ({
        id: e.info.id,
        title: e.info.title,
        words: layerWords(this.content.view(MAP_GAPS_VIEW), e.info.id),
        on: e.active,
      })),
      indicators: this.indicators(),
      periods: this.values.periodOptions(),
      live: this.live
        .liveLayers()
        .filter((l) => !!liveFeedAdapter(l.feed))
        .map((l) => ({ id: l.id, title: l.title, on: liveOn.includes(l.id) })),
      trainsOn: this.clock.available() ? this.clock.enabled() : null,
      panelOpen: this.panels.panelOpen() && !this.panels.tableOpen(),
      tableOpen: this.panels.tableOpen(),
      // Wave C (ADR-0075): the levels a ranking may name, and the watch list.
      levels: this.levels.boundaryLevels().map((id) => ({
        id,
        name: this.catalog.levelName(id),
        plural: this.catalog.levelPlural(id),
      })),
      pinTarget: target && { ...target, pinned: this.pins.has(target.ref) },
      pinCount: this.pins.pins().length,
    };
  });

  /** Whether the country has a timetable (`T`, "trains"). */
  readonly trainsAvailable = this.clock.available;
  /** The country's name, for "Outside the map of …". */
  readonly countryName = this.levels.countryName;

  /**
   * Runs an action (not `template` or `help`, which only change the command box's input, nor `question`, answered in
   * the box by `GodsEyeAnalyst`). The table is opened by the
   * page, which moves focus to its heading: `openTable` is its method.
   */
  run(action: CommandAction, openTable: () => void, closeTable: () => void): void {
    switch (action.kind) {
      case 'place':
        this.selection.goToPlace(action.place.id);
        break;
      case 'point':
        this.goToPoint(action.point);
        break;
      case 'overlay':
        this.shortcuts.switched(action.id, action.on);
        this.overlays.toggleOverlay(action.id, action.on);
        break;
      case 'indicator':
        this.choice.setLayer(action.key);
        break;
      case 'period':
        this.values.selectedPeriod.set(action.value);
        break;
      case 'live':
        for (const id of action.ids) {
          this.shortcuts.switched(`live:${id}`, action.on);
          this.live.toggleLive({ id, on: action.on });
        }
        break;
      case 'trains':
        this.switchTrains(action.on);
        break;
      case 'trainsTime':
        if (!this.clock.enabled() || this.follow.trainsLent()) {
          this.switchTrains(true);
        }
        this.clock.chosenSeconds.set(action.seconds);
        break;
      case 'trainsDay':
        this.trainDay.start();
        break;
      case 'panel':
        this.panels.setPanelOpen(action.open);
        if (action.open && this.panels.tableOpen()) {
          // The table has the panel's place.
          closeTable();
        }
        break;
      case 'table':
        if (action.open) {
          openTable();
        } else {
          closeTable();
        }
        break;
      case 'reset':
        this.follow.stop();
        this.camera.resetView();
        break;
      case 'draw':
        this.area.start(action.tool);
        break;
      case 'measure':
        this.area.start('measure');
        break;
      case 'around':
        this.area.start('around');
        break;
      case 'clearArea':
        this.area.clear();
        break;
      case 'pin':
        if (action.on !== this.pins.has(action.ref)) {
          this.pins.toggle(action.ref);
        }
        break;
      case 'pinsClear':
        this.pins.clear();
        break;
      case 'template':
      case 'help':
      case 'question':
        // Typed into the box, or answered in it (`GodsEyeAnalyst`).
        break;
    }
  }

  /**
   * Flies to a point at the detail zoom or closer, clear of the panels, and selects the place whose loaded polygon
   * holds it (the finer level's when its GeoJSON is loaded, else the coarse level's); never the nearest place. A
   * point outside the country's box only moves the camera. Returns the place selected, or null. When the camera has
   * settled, the place the map draws at the point (a finer level read from tiles) replaces it, unless the reader has
   * selected something else meanwhile.
   */
  goToPoint(point: CoordinatePoint): string | null {
    const zoom = Math.max(this.levels.currentView()?.zoom ?? 0, DETAIL_ZOOM + 1);
    const box = this.levels.bbox();
    const id = box && !inBox(point, box) ? null : this.placeHolding(point);
    this.camera
      .map()
      ?.fitBox(
        [point.lng, point.lat, point.lng, point.lat],
        this.panels.fitPadding(id !== null),
        zoom,
        zoom,
      );
    this.cards.closeAll();
    this.boundaries.releaseHold(id);
    this.overlays.selectedFeature.set(null);
    this.place.selectedId.set(id);
    if (id !== null) {
      void this.camera
        .map()
        ?.placeAtPosition([point.lng, point.lat])
        .then((drawn) => {
          if (drawn && drawn !== id && this.place.selectedId() === id) {
            this.place.selectedId.set(drawn);
          }
        });
    }
    return id;
  }

  /** The place whose loaded polygon holds the point: the finer level's when it is filled from GeoJSON, else the coarse. */
  private placeHolding(point: CoordinatePoint): string | null {
    const fine = this.boundaries.fillIsFine() ? this.boundaries.fillCollection() : undefined;
    for (const collection of [fine, valueOf(this.boundaries.coarseBoundaries)]) {
      const id = collection && !isTiled(collection) ? placeAt(point, collection) : null;
      if (id) {
        return id;
      }
    }
    return null;
  }

  /** `[` and `]`: the period before or after the one shown (periods are latest first); false at either end. */
  stepPeriod(later: boolean): boolean {
    const periods = this.values.periods();
    const index = periods.indexOf(this.values.selectedPeriod() ?? '');
    const next = index < 0 ? undefined : periods[later ? index - 1 : index + 1];
    if (next === undefined) {
      return false;
    }
    this.values.selectedPeriod.set(next);
    return true;
  }

  /** The label of the period shown ("2019"), for what the keys say. */
  periodLabel(): string {
    const value = this.values.selectedPeriod();
    return this.values.periodOptions().find((p) => p.value === value)?.label ?? '';
  }

  /** `T`: the scheduled trains on or off; returns whether they are now on (false where there is no timetable). */
  toggleTrains(): boolean {
    if (!this.clock.available()) {
      return false;
    }
    const on = !this.clock.enabled();
    this.switchTrains(on);
    return on;
  }

  /** The reader's own switch: remembered by the layer finder, and not turned back when a followed train's card closes. */
  private switchTrains(on: boolean): void {
    this.shortcuts.switched('scheduled:trains', on);
    this.follow.keepTrains();
    this.clock.setEnabled(on);
  }
}
