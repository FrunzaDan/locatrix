import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  Injector,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import type { TransitFeedEntry } from '../../../../interfaces/transit';
import type { MapFeatureLayer } from '../../../../shared/map/choropleth-map/map-types';
import { addDays, DAY_SECONDS } from '../../../../shared/timetable/timetable-days';
import { GodsEyeFollow } from '../../follow/gods-eye-follow.service';
import { GodsEyeCamera } from '../../gods-eye-camera.service';
import { GodsEyeCards } from '../../gods-eye-cards.service';
import { GodsEyeLevels } from '../../gods-eye-levels.service';
import { GodsEyeLink } from '../../gods-eye-link.service';
import { GodsEyePanels } from '../../gods-eye-panels.service';
import { GodsEyeViewport } from '../../gods-eye-viewport.service';
import { parseView } from '../../map-url-state';
import { clockParams } from '../../station/gods-eye-station.service';
import { TimetableClock } from '../../timetable/timetable-clock.service';
import { GodsEyeTransit } from '../gods-eye-transit.service';
import { TRANSIT_VEHICLES_LAYER } from '../transit-map';
import type { PreparedFeed } from '../transit-schedule';
import { parseStopRef, StopDeparture } from './stop-board';
import {
  chosenStopLayer,
  stopIcons,
  stopPoints,
  STOP_ZOOM,
  STOPS_ZOOM,
  stopsLayer,
  TRANSIT_STOP_CHOSEN_LAYER,
  TRANSIT_STOPS_LAYER,
} from './stop-map';

/** A stop asked for, and whether the map still has to go there. */
interface Choice {
  readonly id: string;
  readonly centre: boolean;
}

/** What is known of the stop chosen: its city's file loading, failed, or read, with or without the stop. */
export type StopState =
  | { readonly status: 'loading' | 'failed' | 'unknown' }
  | {
      readonly status: 'ready';
      readonly entry: TransitFeedEntry;
      readonly prepared: PreparedFeed;
      /** Index into the feed's `stops`. */
      readonly stop: number;
    };

/**
 * The city stops on the map and the one whose departures are shown (ADR-0116): `stop=<feed id>/<stop id>` in the link,
 * which switches the city transit on, loads that city's file wherever the map is and, when the link has no view, goes
 * to the stop. The stops come with the scheduled city transit and go with it.
 */
@Injectable()
export class GodsEyeStop {
  private readonly transit = inject(GodsEyeTransit);
  private readonly catalog = inject(CatalogStore);
  private readonly clock = inject(TimetableClock);
  private readonly follow = inject(GodsEyeFollow);
  private readonly cards = inject(GodsEyeCards);
  private readonly camera = inject(GodsEyeCamera);
  private readonly levels = inject(GodsEyeLevels);
  private readonly panels = inject(GodsEyePanels);
  private readonly link = inject(GodsEyeLink);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);

  private readonly choice = linkedSignal({
    source: () => ({ link: { stop: this.link.query.stop() }, deps: null }),
    computation: this.link.writes.follow<{ stop: string | undefined }, null, Choice | null>(
      ({ stop }) =>
        stop ? { id: stop, centre: !parseView(untracked(() => this.link.query.view())) } : null,
    ),
  });
  /** The stop chosen, as the link writes it. */
  readonly chosen = computed(() => this.choice()?.id ?? null);
  readonly open = computed(() => this.chosen() !== null);
  /** What the link asked for and cannot be shown, once its file has loaded; said once by the page. */
  readonly linkNotice = signal<string | null>(null);

  readonly state = computed<StopState | null>(() => {
    const id = this.chosen();
    if (id === null) {
      return null;
    }
    const ref = parseStopRef(id);
    if (!ref || (this.catalog.country() && !this.transit.available())) {
      return { status: 'unknown' };
    }
    const index = this.transit.index();
    if (!index) {
      return { status: this.transit.failed() ? 'failed' : 'loading' };
    }
    const entry = index.feeds.find((f) => f.id === ref.feed);
    if (!entry) {
      return { status: 'unknown' };
    }
    const file = this.transit.feedState(entry.id);
    if (file?.status !== 'ready') {
      return { status: file?.status ?? 'loading' };
    }
    const stop = file.prepared.feed.stops.findIndex((s) => s.id === ref.stop);
    return stop < 0
      ? { status: 'unknown' }
      : { status: 'ready', entry, prepared: file.prepared, stop };
  });

  // ── The map ──

  /** Near enough for the stops to be told apart. The viewport lists this service's layers, so it is read lazily. */
  readonly closeEnough = computed(
    () => (this.injector.get(GodsEyeViewport, null)?.zoom() ?? 0) >= STOPS_ZOOM,
  );
  private readonly icons = computed(() => stopIcons(this.transit.modes()));
  /** One object while the cities in view are the same: neither the clock nor a move of the map builds it again. */
  private readonly allStops = computed(() =>
    this.closeEnough() ? stopsLayer(stopPoints(this.transit.drawnFeeds()), this.icons()) : null,
  );
  private readonly chosenStop = computed(() => {
    const state = this.state();
    return state?.status === 'ready'
      ? chosenStopLayer(state.prepared.feed, state.entry.name, state.stop, this.icons())
      : null;
  });
  readonly layers = computed<MapFeatureLayer[]>(() =>
    this.transit.enabled()
      ? [this.allStops(), this.chosenStop()].filter((layer) => layer !== null)
      : [],
  );

  /** A vehicle is followed from a row of the board. */
  private fromRow = false;
  private wasOn = false;

  constructor() {
    this.cards.register('stop', () => this.close(), inject(DestroyRef));
    effect(() => {
      const id = this.chosen();
      this.transit.wantCity((id !== null && parseStopRef(id)?.feed) || null);
      if (id !== null) {
        this.clock.refreshNow();
      }
    });
    effect(() => {
      if (this.state()?.status === 'unknown') {
        untracked(() => {
          this.linkNotice.set(
            $localize`:Link notice; the bus or tram stop from the link is in none of the timetables; stop is the link's own text@@cityStop.link.unknown:“${this.chosen()}:stop:” is not a stop of a city timetable on this map.`,
          );
          this.close();
        });
      }
    });
    // To the stop, once its file is read and the map can move (the box is reported when it can).
    effect(() => {
      const choice = this.choice();
      const state = this.state();
      this.injector.get(GodsEyeViewport, null)?.box();
      if (choice?.centre && state?.status === 'ready') {
        untracked(() => this.centre(state));
      }
    });
    // The transit switched off takes its stops along.
    effect(() => {
      const on = this.transit.enabled();
      if (this.wasOn && !on) {
        untracked(() => this.close());
      }
      this.wasOn = on;
    });
    // The card of a vehicle followed from here is closed by its button: the reader goes on from the board.
    effect(() => {
      if (!this.follow.picked() && this.fromRow) {
        this.fromRow = false;
        const active = this.document.activeElement;
        if (
          !active ||
          active === this.document.body ||
          active.closest('lx-gods-eye-vehicle-card')
        ) {
          this.focusCard();
        }
      }
    });
  }

  /** Whether a map layer's points are city stops (the page sends their clicks here). */
  owns(layerId: string): boolean {
    return layerId === TRANSIT_STOPS_LAYER || layerId === TRANSIT_STOP_CHOSEN_LAYER;
  }

  select(id: string): void {
    this.cards.opening('stop');
    this.choice.set({ id, centre: false });
  }

  /** The map goes to the stop chosen and the focus to its card: it was not chosen on the map. */
  goTo(id: string): void {
    this.cards.opening('stop');
    this.choice.set({ id, centre: true });
    this.focusCard();
  }

  close(): void {
    this.choice.set(null);
  }

  /**
   * Follows the vehicle of a departure. The clock moves to its start if it has not left yet, and is put back when the
   * vehicle's card closes ({@link GodsEyeFollow.followFrom}). The stop stays chosen, so its card is back then.
   */
  followDeparture({ trip, serviceDate, date, starts }: StopDeparture): void {
    const state = this.state();
    const now = this.transit.date();
    if (state?.status !== 'ready' || !now) {
      return;
    }
    const startDate = addDays(date, Math.floor(starts / DAY_SECONDS));
    const startTime = ((starts % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
    const waits =
      startDate > now || (startDate === now && startTime > untracked(this.transit.seconds));
    this.follow.followFrom(
      {
        layerId: TRANSIT_VEHICLES_LAYER,
        featureId: `${state.entry.id}|${trip}|${serviceDate}`,
      },
      () => {
        if (waits) {
          this.clock.chosenDate.set(startDate);
          this.clock.chosenSeconds.set(startTime);
        }
      },
    );
    this.fromRow = true;
    this.focusNext('lx-gods-eye-vehicle-card button');
  }

  /**
   * The stop's part of the page's link; the transit's own part has the switch and the clock. While a vehicle of the board
   * is followed, the time the board was asked for.
   */
  params(): Record<string, string | null> {
    const stop = this.chosen();
    return stop !== null && this.follow.askedClock()
      ? { stop, ...clockParams(this.clock, this.follow) }
      : { stop };
  }

  private centre({ prepared, stop }: StopState & { status: 'ready' }): void {
    const { longitude: lng, latitude: lat } = prepared.feed.stops[stop];
    const zoom = Math.max(this.levels.currentView()?.zoom ?? 0, STOP_ZOOM);
    if (this.camera.map()?.fitBox([lng, lat, lng, lat], this.panels.fitPadding(true), zoom, zoom)) {
      this.choice.update((choice) => choice && { ...choice, centre: false });
    }
  }

  private focusCard(): void {
    this.focusNext('#city-stop-title');
  }

  /** Puts the focus on an element once the page has drawn it. */
  private focusNext(selector: string): void {
    afterNextRender(
      () => this.document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }
}
