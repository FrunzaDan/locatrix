import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { LiveLayerInfo } from '../../interfaces/catalog';
import { LiveFeedAdapter } from './live-feed-adapter';
import { liveFeedAdapter } from './live-feed-adapters';
import {
  byNewest,
  inBox,
  LiveEvent,
  liveRequestUrl,
  liveUrl,
  liveWindow,
  newEventIds,
} from './live-feed';
import {
  IDLE_PAUSE_MS,
  isDue,
  LiveFetchTimes,
  LivePause,
  livePause,
  LiveState,
  liveState,
} from './live-state';

/** The clock of live layers: the chip's "n s ago" and the due checks run once a second while polling. */
export const LIVE_TICK_MS = 1000;

/** What the reader's browser has fetched for one layer, from one URL. */
interface FeedEntry extends LiveFetchTimes {
  readonly url: string;
  /** Null until the first good answer from this URL. */
  readonly events: readonly LiveEvent[] | null;
  /** Events that arrived with the latest answer (none with the first one), and a counter of answers. */
  readonly fresh: readonly string[];
  readonly answers: number;
}

/** A switched-on live layer as the page shows it (its state is in `stateOf`, which follows the clock). */
export interface LiveLayerView {
  readonly info: LiveLayerInfo;
  /** How its feed is read and its events are worded (by `info.feed`). */
  readonly adapter: LiveFeedAdapter;
  readonly window: string | null;
  /** The URL fetched: always the catalog's template with one of the layer's windows (null: nothing to fetch). */
  readonly url: string | null;
  /** Events inside the layer's box, newest first; null before the first answer. */
  readonly events: readonly LiveEvent[] | null;
  readonly lastSuccess: number | null;
  readonly fresh: readonly string[];
  readonly answers: number;
}

const EMPTY: Omit<FeedEntry, 'url'> = {
  lastAttempt: null,
  lastSuccess: null,
  lastFailed: false,
  events: null,
  fresh: [],
  answers: 0,
};

interface NetworkInformationLike {
  readonly saveData?: boolean;
}

/**
 * Live layers in God's Eye (ADR-0050): polls the feeds of the switched-on layers of `catalog.live`, and only those
 * URLs, at each layer's `refreshSeconds` and never faster. It stops while the tab is hidden, while the map shows
 * history, after 10 minutes without interaction ("Live paused, resume") and, when the browser asks to save data, until
 * the reader starts it. Nothing is stored: the answers live in memory while the page is open. Provided by the page.
 */
@Injectable()
export class LiveLayerService {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);

  /** The catalog's live layers of the country shown (set by the page), readable or not. */
  readonly layers = signal<readonly LiveLayerInfo[]>([]);
  /** The ids switched on (from the link or the panel); unknown ids are ignored. */
  readonly activeIds = signal<readonly string[]>([]);
  /** The window asked for (`lwin=`); each layer takes it when it offers it, else its default. */
  readonly window = signal<string | null>(null);
  /** The country's box, for layers without their own. */
  readonly countryBox = signal<readonly number[] | null>(null);
  /** The map shows history (the History switch, an earlier period or the period player): polling pauses. */
  readonly history = signal(false);

  readonly saveData = !!(
    this.document.defaultView?.navigator as
      (Navigator & { connection?: NetworkInformationLike }) | undefined
  )?.connection?.saveData;
  private readonly saveDataStarted = signal(false);
  private readonly hidden = signal(!!this.document.hidden);
  private readonly idle = signal(false);
  private lastInteraction = Date.now();

  /** The clock, advanced once a second while polling. */
  readonly now = signal(Date.now());

  private readonly feeds = signal<ReadonlyMap<string, FeedEntry>>(new Map());
  private readonly requests = new Map<string, Subscription>();
  private timer: ReturnType<typeof setInterval> | null = null;

  /** The layers whose feed kind has no adapter in this build: never fetched or drawn, said in the page instead. */
  readonly unknown = computed(() => this.layers().filter((l) => !liveFeedAdapter(l.feed)));
  /** The switched-on layers known to the catalog and readable, in catalog order, with their adapters. */
  private readonly activeWithAdapter = computed(() =>
    this.layers().flatMap((info) => {
      const adapter = liveFeedAdapter(info.feed);
      return adapter && this.activeIds().includes(info.id) ? [{ info, adapter }] : [];
    }),
  );
  readonly active = computed(() => this.activeWithAdapter().map((a) => a.info));

  /** Why polling is paused, or null while it runs. */
  readonly pause = computed<LivePause | null>(() =>
    livePause({
      saveData: this.saveData,
      saveDataStarted: this.saveDataStarted(),
      history: this.history(),
      hidden: this.hidden(),
      idle: this.idle(),
    }),
  );

  /** Polling runs: a layer is on and nothing pauses it. */
  readonly running = computed(() => this.active().length > 0 && this.pause() === null);

  readonly views = computed<readonly LiveLayerView[]>(() =>
    this.activeWithAdapter().map(({ info, adapter }) => {
      const window = liveWindow(info, this.window());
      const url = liveUrl(info, window);
      const entry = this.feeds().get(info.id);
      const current = entry && entry.url === url ? entry : null;
      const box = info.bbox ?? this.countryBox();
      return {
        info,
        adapter,
        window,
        url,
        events: current?.events ? byNewest(inBox(current.events, box)) : null,
        lastSuccess: current?.lastSuccess ?? null,
        fresh: current?.fresh ?? [],
        answers: current?.answers ?? 0,
      };
    }),
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    const onInteraction = () => {
      this.lastInteraction = Date.now();
    };
    const onVisibility = () => {
      this.hidden.set(!!this.document.hidden);
      if (!this.document.hidden) {
        // Coming back to the tab is use: the 10 minutes count from here.
        this.lastInteraction = Date.now();
      }
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const name of events) {
      this.document.addEventListener(name, onInteraction, { passive: true, capture: true });
    }
    this.document.addEventListener('visibilitychange', onVisibility);
    destroyRef.onDestroy(() => {
      for (const name of events) {
        this.document.removeEventListener(name, onInteraction, { capture: true });
      }
      this.document.removeEventListener('visibilitychange', onVisibility);
      this.stopClock();
      this.requests.forEach((r) => r.unsubscribe());
      this.requests.clear();
    });

    // A layer of a feed kind this build cannot read is a problem of the catalog or of this build: said once per layer.
    const warned = new Set<string>();
    effect(() => {
      for (const layer of this.unknown()) {
        if (!warned.has(layer.id)) {
          warned.add(layer.id);
          console.warn(
            `Live layer "${layer.id}": unknown feed kind "${layer.feed}", not fetched or drawn`,
          );
        }
      }
    });

    // Run the clock (and the polls it makes) only while a layer is on and nothing pauses it.
    effect(() => {
      const running = this.running();
      this.views();
      untracked(() => {
        this.dropOffLayers();
        if (running) {
          this.startClock();
          this.tick();
        } else {
          this.stopClock();
        }
      });
    });
  }

  /** The state of a switched-on layer now: loading, live, stale or failed. */
  stateOf(view: LiveLayerView): LiveState {
    const entry = this.feeds().get(view.info.id);
    const times = entry && entry.url === view.url ? entry : EMPTY;
    return liveState(times, this.now(), view.info.refreshSeconds);
  }

  /** "Resume" after the 10-minute pause. */
  resume(): void {
    this.lastInteraction = Date.now();
    this.idle.set(false);
  }

  /** Starts polling although the browser asks to save data (the reader chose to). */
  startDespiteSaveData(): void {
    this.lastInteraction = Date.now();
    this.saveDataStarted.set(true);
  }

  private startClock(): void {
    if (this.timer === null) {
      this.timer = setInterval(() => this.tick(), LIVE_TICK_MS);
    }
  }

  private stopClock(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** One second: the clock, the idle pause, and every feed that is due. */
  private tick(): void {
    const now = Date.now();
    this.now.set(now);
    if (now - this.lastInteraction >= IDLE_PAUSE_MS) {
      this.idle.set(true);
      return;
    }
    if (!this.running()) {
      return;
    }
    for (const view of this.views()) {
      if (!view.url || this.requests.has(view.info.id)) {
        continue;
      }
      const entry = this.feeds().get(view.info.id);
      const lastAttempt = entry?.url === view.url ? entry.lastAttempt : null;
      if (isDue(lastAttempt, now, view.info.refreshSeconds)) {
        this.fetch(view, view.url, now);
      }
    }
  }

  private fetch(view: LiveLayerView, url: string, now: number): void {
    const id = view.info.id;
    const previous = this.feeds().get(id);
    const base: FeedEntry = previous?.url === url ? previous : { ...EMPTY, url };
    this.setEntry(id, { ...base, lastAttempt: now });
    const request = this.http.get<unknown>(liveRequestUrl(url, view.window, now)).subscribe({
      next: (json) => {
        this.requests.delete(id);
        const feed = view.adapter.parse(json);
        const current = this.feeds().get(id);
        if (!current || current.url !== url) {
          return;
        }
        if (!feed) {
          this.setEntry(id, { ...current, lastFailed: true });
          return;
        }
        this.setEntry(id, {
          ...current,
          lastSuccess: Date.now(),
          lastFailed: false,
          events: feed.events,
          fresh: newEventIds(current.events, feed.events),
          answers: current.answers + 1,
        });
      },
      error: () => {
        this.requests.delete(id);
        const current = this.feeds().get(id);
        if (current && current.url === url) {
          this.setEntry(id, { ...current, lastFailed: true });
        }
      },
    });
    if (!request.closed) {
      this.requests.set(id, request);
    }
  }

  private setEntry(id: string, entry: FeedEntry): void {
    this.feeds.update((feeds) => new Map(feeds).set(id, entry));
  }

  /** Forgets layers switched off: their requests stop and their answers go (nothing is kept). */
  private dropOffLayers(): void {
    const on = new Set(this.active().map((l) => l.id));
    for (const [id, request] of this.requests) {
      if (!on.has(id)) {
        request.unsubscribe();
        this.requests.delete(id);
      }
    }
    const feeds = this.feeds();
    if ([...feeds.keys()].some((id) => !on.has(id))) {
      this.feeds.set(new Map([...feeds].filter(([id]) => on.has(id))));
    }
  }
}
