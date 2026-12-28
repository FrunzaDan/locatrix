import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { LiveLayerService } from '../../shared/live/live-layer.service';
import { formatPeriod } from '../../core/i18n/format';
import { LiveFeedAdapter } from '../../shared/live/live-feed-adapter';
import { liveFeedAdapter } from '../../shared/live/live-feed-adapters';
import { ageOpacity, liveWindow, windowMillis } from '../../shared/live/live-feed';
import { LIVE_SUMMARY_KEY, stateText, whenText } from '../../shared/live/live-summary';
import { pulseDiameter } from '../../shared/map/map-motion';
import { PANEL_KEY } from '../../shared/map/map-keys';
import { MAP_INK } from '../../core/theme/palette';
import { MapFeatureLayer } from '../../shared/map/choropleth-map/choropleth-map.component';
import { LiveMode } from './live/gods-eye-live.component';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeCamera } from './gods-eye-camera.service';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyePlace } from './gods-eye-place.service';
import { GodsEyeValues } from './gods-eye-values.service';

/** What the map draws of a feed kind besides its events. */
type LiveDrawing = Pick<MapFeatureLayer, 'sizeBy' | 'icon' | 'iconZoom' | 'describe'>;

/** A window's events are few: their icons show from the whole country's zoom on. */
const LIVE_ICON_ZOOM = 6;

/** Map layer ids of live layers (ADR-0050) start with this, so they never meet an overlay id. */
export const LIVE_LAYER_PREFIX = 'live:';

/**
 * The live layers of God's Eye (ADR-0050, wave 16 agent N): feeds the browser fetches itself, never published values.
 * Which are on (`live=`) and their window (`lwin=`), History | Now, what the map, the table and the polite regions
 * show, and what the page tells the polling `LiveLayerService` (provided by the page).
 */
@Injectable()
export class GodsEyeLiveLayers {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  readonly service = inject(LiveLayerService);
  private readonly link = inject(GodsEyeLink);
  private readonly levels = inject(GodsEyeLevels);
  private readonly place = inject(GodsEyePlace);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly values = inject(GodsEyeValues);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly camera = inject(GodsEyeCamera);

  /** The catalog's live layers of the country shown (the only URLs ever fetched live), readable or not. */
  readonly liveLayers = computed(() =>
    (this.catalog.catalog()?.live ?? []).filter(
      (l) => l.countryCode === this.geography.countryCode,
    ),
  );
  /** The ids that can be switched on: a layer of a kind this build cannot read never can (the panel says why). */
  private readonly readableIds = computed(
    () => new Set(this.liveLayers().flatMap((l) => (liveFeedAdapter(l.feed) ? [l.id] : []))),
  );
  /** Live layers switched on: from the link (`live=`), then the panel. Every one is off by default. */
  readonly liveIds = linkedSignal({
    source: () => ({
      link: { live: this.link.query.live() },
      deps: this.readableIds(),
    }),
    computation: this.link.writes.follow<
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
    source: () => ({ link: { lwin: this.link.query.lwin() }, deps: null }),
    computation: this.link.writes.follow<{ lwin: string | undefined }, null, string | null>(
      ({ lwin }) => lwin ?? null,
    ),
  });
  private readonly liveHistoryChosen = signal(false);
  /** Set while the period player plays: History. */
  readonly livePlaying = signal(false);
  /** The fill's latest published period (a modelled indicator's: the one containing this year); null without a fill. */
  private readonly liveLatest = computed(() =>
    this.choice.option() ? (this.values.firstPeriod(this.values.periods()) ?? null) : null,
  );
  readonly liveLatestLabel = computed(() => {
    const latest = this.liveLatest();
    return latest ? formatPeriod(latest) : null;
  });
  /** Now: the fill shows its latest period and live layers run; History (chosen, another period, playing) pauses them. */
  readonly liveMode = computed<LiveMode>(() => {
    const latest = this.liveLatest();
    return !this.liveHistoryChosen() &&
      !this.livePlaying() &&
      (!latest || this.values.selectedPeriod() === latest)
      ? 'now'
      : 'history';
  });
  /** The states of the live layers in words, for the polite region: it changes, and is read, only when a state does. */
  readonly liveAnnouncement = computed(() =>
    this.service
      .views()
      .map((v) => stateText(v.info.title, this.service.stateOf(v), this.service.pause()))
      .join(' '),
  );
  /** The summary read on request (button or key L), in its own polite region. */
  readonly liveSummaryText = signal('');
  readonly liveKeys = computed(() =>
    this.service.views().length > 0 ? [PANEL_KEY, LIVE_SUMMARY_KEY] : [PANEL_KEY],
  );
  /** Each live layer on the map: rings in map ink, sized by its adapter's value, fading with age (never the rating palette). */
  readonly liveFeatureLayers = computed<MapFeatureLayer[]>(() =>
    this.service.views().flatMap((v) => {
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
              ...e.values,
              id: e.id,
              name: e.place || v.adapter.name(e),
              time: e.time,
              opacity: ageOpacity(reference - e.time, span),
              layer: v.info.title,
            },
            geometry: { type: 'Point' as const, coordinates: [e.lng, e.lat] },
          })),
        },
        color: MAP_INK.line,
        opacityBy: 'opacity',
        outlined: true,
        ...this.drawingOf(v.adapter),
      };
      return [layer];
    }),
  );
  /** Feed kind → its points' size and tooltip function. */
  private readonly drawings = new Map<string, LiveDrawing>();
  /**
   * How a live point is sized, its icon and its tooltip: what the event is (its adapter's words), time, layer. One object per feed
   * kind for every answer, so the map can replace the points without rebuilding the layer.
   */
  private drawingOf(adapter: LiveFeedAdapter): LiveDrawing {
    let drawing = this.drawings.get(adapter.feed);
    if (!drawing) {
      drawing = {
        sizeBy: { property: adapter.size.value, domain: adapter.size.domain },
        icon: adapter.icon,
        iconZoom: LIVE_ICON_ZOOM,
        describe: (p) => {
          const time = typeof p['time'] === 'number' ? p['time'] : null;
          return [
            adapter.what(p),
            // With its age: in a window of a week the time of day alone reads as today's.
            ...(time === null ? [] : [whenText(time, Date.now())]),
            String(p['layer'] ?? ''),
          ];
        },
      };
      this.drawings.set(adapter.feed, drawing);
    }
    return drawing;
  }
  /** Live features as rows of the table view, with their adapter's columns, row noun and count. */
  readonly liveTables = computed(() =>
    this.service.views().map((v) => ({
      info: v.info,
      icon: v.adapter.icon,
      columns: v.adapter.columns,
      rowsLabel: v.adapter.rowsLabel,
      count: v.adapter.count,
      rows:
        v.events?.map((e) => ({
          id: e.id,
          name: e.place || v.adapter.name(e),
          cells: v.adapter.cells(e, v.lastSuccess ?? e.time),
        })) ?? null,
    })),
  );
  /** The selected place's box, for "Around here now". */
  readonly liveBox = computed(() => {
    const id = this.place.dossierPlace()?.id;
    return id && this.service.views().length > 0 ? this.boundaries.placeBounds(id) : null;
  });
  /** Each live layer on, when its feed last answered well (null before the first) or that it failed: the status strip's. */
  readonly liveAnswers = computed(() =>
    this.service.views().map((v) => ({
      title: v.info.title,
      lastSuccess: v.lastSuccess,
      failed: this.service.stateOf(v) === 'failed',
    })),
  );
  /** Feed URL → the answers whose new events have already grown their ring. */
  private readonly livePulsed = new Map<string, number>();

  toggleLive(change: { readonly id: string; readonly on: boolean }): void {
    const order = this.liveLayers().map((l) => l.id);
    this.liveIds.update((ids) =>
      order.filter((id) => (id === change.id ? change.on : ids.includes(id))),
    );
  }

  setLiveWindow(window: string): void {
    this.liveWindowAsked.set(window);
  }

  /** History | Now: Now shows the fill's latest period and runs the live layers; History pauses them. */
  setLiveMode(mode: LiveMode): void {
    this.liveHistoryChosen.set(mode === 'history');
    const latest = this.liveLatest();
    if (mode === 'now' && latest && this.values.selectedPeriod() !== latest) {
      this.values.selectedPeriod.set(latest);
    }
  }

  /** "Live summary" (button or key L): one sentence per layer on, read once by the polite region. */
  readLiveSummary(): void {
    const now = this.service.now();
    const views = this.service.views();
    const text =
      views.length === 0
        ? $localize`:Live summary when no live layer is on@@live.summary.off:No live layer is on.`
        : views
            .map((v) =>
              v.events === null
                ? stateText(v.info.title, this.service.stateOf(v), this.service.pause())
                : v.adapter.summary(v.info.title, v.events, v.window, now),
            )
            .join(' ');
    // Emptied first, so the same summary asked twice is read twice.
    this.liveSummaryText.set('');
    setTimeout(() => this.liveSummaryText.set(text), 100);
  }

  /** The URL value of the live window: only when a layer on shows a window other than its default. */
  liveWindowParam(): string | null {
    const view = this.service.views()[0];
    return view && view.window && view.window !== liveWindow(view.info, null) ? view.window : null;
  }

  /** Tells the polling service what is on, the window, the box and the time mode (run in an effect). */
  configure(): void {
    const service = this.service;
    service.layers.set(this.liveLayers());
    service.activeIds.set(this.liveIds());
    service.window.set(this.liveWindowAsked());
    service.countryBox.set(this.levels.bbox());
    service.history.set(this.liveMode() === 'history');
    // "Around here now" and "Points nearby" need the selected place's box: a tiled level's comes from its bounds file.
    const active = this.overlays.activeOverlayIds();
    const nearby = this.catalog
      .overlays()
      .some((o) => o.geometry === 'point' && active.includes(o.id));
    if (
      (this.liveIds().length > 0 || nearby) &&
      this.place.selectedEntity()?.level === this.levels.fineLevel()
    ) {
      this.boundaries.fineBoundsWanted.set(true);
    }
  }

  /** A new live event grows one ring once: none with a layer's first answer, none under reduced motion (an effect). */
  pulseNewEvents(): void {
    const map = this.camera.map();
    const views = this.service.views();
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
          const { value, domain } = view.adapter.size;
          map?.pulse(
            event.lng,
            event.lat,
            MAP_INK.line,
            pulseDiameter(event.values[value], domain),
          );
        }
      }
    }
  }
}
