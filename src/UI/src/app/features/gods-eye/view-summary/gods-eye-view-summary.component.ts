import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { formatNumber } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { SourceInfo } from '../../../interfaces/catalog';
import { rankedValues } from '../../../shared/analytics/coverage-gaps';
import { ageText, clockText } from '../../../shared/live/live-summary';
import { isTiled } from '../../../shared/map/choropleth-map/choropleth-map.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { GodsEyeEventsComponent } from '../events/gods-eye-events.component';
import { GodsEyeBoundaries } from '../gods-eye-boundaries.service';
import { GodsEyeCredits } from '../gods-eye-credits.service';
import { GodsEyeLayerChoice } from '../gods-eye-layer-choice.service';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyeLiveLayers } from '../gods-eye-live-layers.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { kindsShownText } from '../../../shared/map/overlay-kinds';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyePlace } from '../gods-eye-place.service';
import { GodsEyeSelection } from '../gods-eye-selection.service';
import { GodsEyeValues } from '../gods-eye-values.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { TIMETABLE_TRAINS_LAYER, TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeTransit } from '../transit/gods-eye-transit.service';
import { TRANSIT_VEHICLES_LAYER } from '../transit/transit-map';
import { storedTab, storeTab, SummaryTab } from '../events/events';
import {
  boundaryBoxes,
  Extreme,
  extremesInView,
  gapsInView,
  LayerLabel,
  layerRows,
  liveInView,
  PlaceBox,
  placesInView,
  storedFolded,
  storeFolded,
  whyNotRanked,
} from './view-summary';
import { IconName } from '../../../core/config/icons.constants';
import { overlayIcon } from '../../../shared/indicators/thing-icons';
import { PlaceNames } from '../../../shared/geography/place-names';

/** A drawn layer's label in the summary, with the sources its row credits. */
interface SummaryLayer extends LayerLabel {
  /** What the layer shows, as on the map. */
  readonly icon: IconName;
  readonly sources: readonly SourceInfo[];
}

const TRAINS_TITLE = $localize`:View summary of God's Eye, the scheduled trains layer's name@@viewSummary.layers.trains:Scheduled trains`;
const TRANSIT_TITLE = $localize`:View summary of God's Eye, the scheduled city transit vehicles layer's name@@viewSummary.layers.transit:Scheduled city transit`;
const TRAINS_DETAIL = $localize`:View summary of God's Eye, after the scheduled trains layer's name@@viewSummary.layers.trainsDetail:scheduled, not live`;

/**
 * Wave A (ADR-0073), agent A1: what the view holds while nothing is selected (gods-eye-view's "Inspect" without a
 * selection), in the right column where the dossier goes: the level, period and indicator filled; the places in or
 * crossing the view; the fill's highest and lowest places in view (ranked indicators only, ADR-0048); each drawn
 * layer's features in view; the live events in view. Every number is counted in the browser from files and feeds
 * already loaded (`view-summary.ts`); a layer from tiles is "not counted", never 0. The numbers follow the camera
 * without being announced (no live region). Folds to an "In view" button, remembered per tab; not on narrow screens. Wave B: tabs "In view" | "Events" (the event feed, `events/`), the tab remembered per tab of the browser.
 */
@Component({
  selector: 'lx-gods-eye-view-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GodsEyeEventsComponent, IconComponent, MatButton, MatIconButton, SourceChipComponent],
  templateUrl: './gods-eye-view-summary.component.html',
  styleUrl: './gods-eye-view-summary.component.scss',
})
export class GodsEyeViewSummaryComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly panels = inject(GodsEyePanels);
  private readonly viewport = inject(GodsEyeViewport);
  private readonly levels = inject(GodsEyeLevels);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly values = inject(GodsEyeValues);
  private readonly layerChoice = inject(GodsEyeLayerChoice);
  private readonly place = inject(GodsEyePlace);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly live = inject(GodsEyeLiveLayers);
  private readonly clock = inject(TimetableClock);
  private readonly transit = inject(GodsEyeTransit);
  private readonly selection = inject(GodsEyeSelection);
  protected readonly credits = inject(GodsEyeCredits);
  private readonly injector = inject(Injector);

  // Material buttons: the element, not the component.
  private readonly foldButton = viewChild('foldButton', { read: ElementRef<HTMLElement> });
  private readonly unfoldButton = viewChild('unfoldButton', { read: ElementRef<HTMLElement> });

  /** Folded to its button by the reader (remembered for this tab). */
  protected readonly folded = signal(storedFolded());
  /** The tab shown, remembered for this tab of the browser: "In view" or "Events" (wave B, agent B4). */
  protected readonly tab = signal<SummaryTab>(storedTab());
  /** Wide screens only, and only while no place and no feature is selected (the page's `@else` says the same). */
  protected readonly shown = computed(
    () => !this.panels.narrow() && !this.place.selectedId() && !this.overlays.selectedFeature(),
  );

  /** The fill indicator, if any. */
  protected readonly choice = computed(() => this.layerChoice.option());

  // ── 1. The context: level, period, indicator ──
  protected readonly context = computed(() => {
    if (this.choice()) {
      return this.values.legendTitle();
    }
    const level = lowerFirst(this.boundaries.fillLevelName());
    return $localize`:View summary of God's Eye, its context line when no indicator is mapped (lower-case level name)@@viewSummary.context.none:No indicator, places by ${level}:level:`;
  });

  // ── 2. Places of the level filled in view ──
  /** The fill level is drawn from tiles: its places' boxes come from its bounds file. */
  private readonly fillTiled = computed(() => {
    const collection = this.boundaries.fillCollection();
    return !!collection && isTiled(collection);
  });
  /** Each place of the level filled and its box: from its polygon, or from the bounds file of a tiled level. */
  private readonly boxes = computed<readonly PlaceBox[]>(() => {
    const collection = this.boundaries.fillCollection();
    const level = this.boundaries.fillLevel();
    if (!collection || !level) {
      return [];
    }
    if (!isTiled(collection)) {
      return boundaryBoxes(collection);
    }
    return this.geography
      .atLevel(level)
      .map((p) => ({ id: p.id, box: this.boundaries.placeBounds(p.id) }));
  });
  protected readonly places = computed(() => {
    const view = this.viewport.box();
    const boxes = this.boxes();
    return view && boxes.length > 0 ? placesInView(boxes, view) : null;
  });
  /** "12 counties in or crossing the view, of 42"; null when no box is known yet. */
  protected readonly placesLine = computed(() => {
    const p = this.places();
    if (!p || p.unboxed === p.total) {
      return null;
    }
    const level = this.boundaries.fillLevel();
    const inView = this.catalog.levelCount(level, p.inView.length);
    const total = formatNumber(p.total);
    return $localize`:View summary of God's Eye, how many places of the level filled are in view, e.g. "12 counties in or crossing the view, of 42"@@viewSummary.places.count:${inView}:places: in or crossing the view, of ${total}:total:`;
  });
  /** Why there is no count: the level is drawn from tiles and its boxes are not loaded (yet, or at all). */
  protected readonly placesUncounted = computed(() => {
    const p = this.places();
    return !!p && p.unboxed === p.total && this.fillTiled();
  });
  protected readonly placesUnboxed = computed(() => {
    const p = this.places();
    return p && p.unboxed > 0 && p.unboxed < p.total ? p.unboxed : 0;
  });
  protected readonly fillPlural = computed(() =>
    this.catalog.levelPlural(this.boundaries.fillLevel()),
  );

  // ── 3. The fill's highest and lowest places in view ──
  protected readonly notRanked = computed(() => whyNotRanked(this.choice()?.indicator));
  protected readonly extremes = computed(() => {
    const p = this.places();
    const option = this.choice();
    if (!p || !option || this.notRanked() || !this.values.viewed()) {
      return null;
    }
    const extremes = extremesInView(rankedValues(this.values.measured()), p.inView);
    return extremes.valued > 0 ? extremes : null;
  });
  /** Places in view whose value is a coverage gap (ADR-0027): left out of the lists, said once. */
  protected readonly gapsLeftOut = computed(() => {
    const p = this.places();
    return p && this.extremes() ? gapsInView(this.values.measured().gaps, p.inView) : 0;
  });

  // ── 4. Layers on the map ──
  private readonly labels = computed(() => {
    const labels = new Map<string, SummaryLayer>();
    for (const e of this.overlays.overlayEntries()) {
      if (e.active) {
        labels.set(e.info.id, {
          title: e.info.title,
          icon: overlayIcon(e.info),
          detail: [e.year, kindsShownText(e)].filter((t) => t).join(' · ') || null,
          sources: this.catalog.sources(e.info.sourceIds),
        });
      }
    }
    labels.set(TIMETABLE_TRAINS_LAYER, {
      title: TRAINS_TITLE,
      icon: 'train',
      detail: TRAINS_DETAIL,
      sources: this.clock.sources(),
    });
    labels.set(TRANSIT_VEHICLES_LAYER, {
      title: TRANSIT_TITLE,
      icon: 'directions_bus',
      detail: TRAINS_DETAIL,
      sources: this.transit.sourcesInView(),
    });
    return labels;
  });
  protected readonly layers = computed(() =>
    this.viewport.box()
      ? layerRows(this.viewport.featureLayers(), this.labels(), this.viewport.countsInView())
      : [],
  );

  // ── 5. Live events in view ──
  protected readonly liveRows = computed(() => {
    const view = this.viewport.box();
    if (!view) {
      return [];
    }
    return this.live.service.views().flatMap((v) => {
      if (!v.events) {
        return [];
      }
      const inView = liveInView(v.events, view);
      return [
        {
          id: v.info.id,
          title: v.info.title,
          icon: v.adapter.icon,
          count: v.adapter.count(inView.count),
          newest: inView.newest,
          sources: this.catalog.sources(v.info.sourceIds),
        },
      ];
    });
  });
  /** The live clock (once a second while polling), for the newest event's age. */
  private readonly now = this.live.service.now;

  constructor() {
    // A tiled fill level is counted from its bounds file (the one framing a place reads): ask for it once shown.
    effect(() => {
      if (this.shown() && !this.folded() && this.fillTiled()) {
        this.boundaries.fineBoundsWanted.set(true);
      }
    });
  }

  /** Whether the panel stands on the map: shown and not folded to its button. */
  readonly open = computed(() => this.shown() && !this.folded());

  protected setFolded(folded: boolean): void {
    this.folded.set(folded);
    storeFolded(folded);
    // Focus follows the control the reader used: the button that replaces the panel, or the panel's fold button.
    afterNextRender(
      () => (folded ? this.unfoldButton() : this.foldButton())?.nativeElement.focus(),
      { injector: this.injector },
    );
  }

  protected setTab(tab: SummaryTab, focus = false): void {
    this.tab.set(tab);
    storeTab(tab);
    if (focus) {
      afterNextRender(() => document.getElementById(`view-summary-tab-${tab}`)?.focus(), {
        injector: this.injector,
      });
    }
  }

  /** Arrow keys, Home and End move between the two tabs (tablist pattern). */
  protected onTabKey(event: KeyboardEvent): void {
    const order: SummaryTab[] = ['view', 'events'];
    const at = order.indexOf(this.tab());
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? order[(at + 1) % 2]
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? order[(at + 1) % 2]
          : event.key === 'Home'
            ? order[0]
            : event.key === 'End'
              ? order[1]
              : null;
    if (next) {
      event.preventDefault();
      this.setTab(next, true);
    }
  }

  /** Selects a place of a list and frames it (the dossier then takes this panel's place). */
  protected goTo(id: string): void {
    this.selection.goToPlace(id);
  }

  protected placeName(id: string): string {
    return this.placeNames.name(id);
  }

  protected formatValue(e: Extreme): string {
    return this.values.formatFn()(e.value);
  }

  protected formatCount(n: number | null): string {
    return formatNumber(n);
  }

  /** "3 earthquakes in view, newest at 14:02 (3 min ago)", or "0 earthquakes in view". */
  protected liveLine(count: string, newest: number | null): string {
    if (newest === null) {
      return $localize`:View summary of God's Eye, a live layer's events in view, none (the count is in words, e.g. "0 earthquakes")@@viewSummary.live.none:${count}:count: in view`;
    }
    const clock = clockText(newest);
    const age = ageText(this.now() - newest);
    return $localize`:View summary of God's Eye, a live layer's events in view and when the newest happened, e.g. "3 earthquakes in view, newest at TIME (3 min ago)" where TIME is the clock time@@viewSummary.live.count:${count}:count: in view, newest at ${clock}:time: (${age}:age:)`;
  }
}
