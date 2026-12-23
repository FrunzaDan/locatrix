import {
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
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import type {
  MapBounds,
  MapFeatureLayer,
} from '../../../shared/map/choropleth-map/choropleth-map.component';
import type { OverlayValue, SourceInfo } from '../../../interfaces/catalog';
import type { TransitFeedEntry, TransitIndexArtifact } from '../../../interfaces/transit';
import type { FeatureTableRow } from '../feature-table/feature-table.component';
import type { ScheduledVehicle } from '../timetable/scheduled-vehicle';
import { boxesMeet } from '../../../shared/map/in-view';
import { CATEGORY_OTHER } from '../../../core/theme/palette';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { clockText, formatClockTime, zonedNow } from '../timetable/timetable-clock';
import { GodsEyeLink } from '../gods-eye-link.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import {
  prepareFeed,
  PreparedFeed,
  runningTrip,
  runningTrips,
  withinValidity,
} from './transit-schedule';
import {
  allModes,
  destinationOf,
  FeedRuns,
  modeColors,
  modeIcons,
  TRANSIT_SEGMENTS_LAYER,
  TRANSIT_VEHICLES_LAYER,
  VEHICLE_ICON_ZOOM,
  transitVehicle,
  transitVehicles,
  vehicleId,
  vehicleLabel,
  segmentsKey,
  vehiclePoints,
  vehicleSegments,
} from './transit-map';

/** Said under every vehicle's name in the map tooltip. */
const NOT_LIVE = $localize`:Map tooltip line of a scheduled bus or tram@@transit.map.notLive:Scheduled position from the timetable, not live`;

function describeVehicle(p: Readonly<Record<string, OverlayValue>>): readonly string[] {
  return [
    $localize`:Map tooltip, where a scheduled bus or tram is going (its headsign or last stop)@@transit.map.destination:→ ${p['destination']}:stop:`,
    p['state'] === 'at'
      ? $localize`:Map tooltip, a scheduled bus or tram at a stop@@transit.map.atStop:Scheduled at ${p['from']}:stop:`
      : $localize`:Map tooltip, a scheduled bus or tram between two stops@@transit.map.betweenStops:Scheduled between ${p['from']}:from: and ${p['to']}:to:`,
    String(p['feed'] ?? ''),
    NOT_LIVE,
  ];
}

function describeSegment(p: Readonly<Record<string, OverlayValue>>): readonly string[] {
  return [
    p['route']
      ? $localize`:Map tooltip of the dashed line of a bus or tram between two stops, on its route@@transit.map.segmentRoute:Route between ${p['from']}:from: and ${p['to']}:to:, as published with the timetable`
      : $localize`:Map tooltip of the straight dashed line between two stops of a bus or tram@@transit.map.segment:Straight line between ${p['from']}:from: and ${p['to']}:to:, not the route`,
    NOT_LIVE,
  ];
}

/** A city's feed file: loading, failed, or ready for the clock's ticks. */
export type TransitFeedState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | { readonly status: 'ready'; readonly prepared: PreparedFeed };

/** A city of the index as the panel lists it. */
export interface TransitCity {
  readonly entry: TransitFeedEntry;
  readonly inView: boolean;
  /** Absent until its file is wanted (it comes into view). */
  readonly state?: TransitFeedState;
  /** Vehicles scheduled under way now; null unless its file is loaded and it is in view. */
  readonly vehicles: number | null;
  /** The clock's date is outside the feed's validity (it then has no trips). */
  readonly outside: boolean;
}

/**
 * Scheduled city transit on God's Eye (wave B, ADR-0074): the switch (`transit=1`), the city feeds of the country's
 * index loaded once each when they come into view (and kept), the buses and trams their timetables have under way at
 * the shared clock's date and time (the trains' `TimetableClock`, also while the trains are off) as map layers, the same
 * vehicles for the follow card and the table. Only the cities in view are drawn. Scheduled, never live.
 */
@Injectable()
export class GodsEyeTransit {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);
  private readonly clock = inject(TimetableClock);
  private readonly link = inject(GodsEyeLink);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  /** City transit is on. */
  readonly enabled = signal(false);
  /** Whether the country publishes city transit. */
  readonly available = computed(() => !!this.catalog.country()?.transit);

  /**
   * The switch as the link sets it (`transit=1`, or a city stop, which is part of it); the echo of this page's own write
   * keeps it as it is.
   */
  private readonly asked = linkedSignal({
    source: () => ({
      link: { transit: this.link.query.transit(), stop: this.link.query.stop() },
      deps: null,
    }),
    computation: this.link.writes.follow<
      { transit: string | undefined; stop: string | undefined },
      null,
      boolean
    >(
      ({ transit, stop }) => transit === '1' || !!stop,
      () => untracked(() => this.enabled()),
    ),
    equal: () => false,
  });

  /** Latched on first switching on: the index is loaded once. */
  private readonly wanted = signal(false);
  private readonly indexFile = rxResource({
    params: () =>
      this.wanted() && this.available() ? { country: this.catalog.country()!.code } : undefined,
    stream: ({ params }) => (params ? this.dataSource.transitIndex(params.country) : of(null)),
  });
  readonly index = computed<TransitIndexArtifact | null>(() =>
    this.indexFile.hasValue() ? (this.indexFile.value() ?? null) : null,
  );
  readonly loading = computed(() => this.indexFile.isLoading());
  readonly failed = computed(() => !!this.indexFile.error());

  /** A city wanted wherever the map is: a stop of it is chosen. */
  private readonly wantedCity = signal<string | null>(null);

  /** Each city's file by feed id, once it was wanted. */
  private readonly feeds = signal<ReadonlyMap<string, TransitFeedState>>(new Map());

  /**
   * The camera's box. The viewport lists this service's layers, so it is read lazily (injecting it here would be a
   * cycle); null until the map has loaded.
   */
  private readonly box = computed<MapBounds | null>(
    () => this.injector.get(GodsEyeViewport, null)?.box() ?? null,
  );

  /** The index's feeds whose stops' box meets the camera's. */
  readonly feedsInView = computed<TransitFeedEntry[]>(() => {
    const index = this.index();
    const box = this.box();
    return this.enabled() && index && box
      ? index.feeds.filter(
          (f) => f.bbox.length === 4 && boxesMeet(f.bbox as unknown as MapBounds, box),
        )
      : [];
  });

  /** The cities in view with their files loaded: the same object while they are the same, whatever the clock does. */
  readonly drawnFeeds = computed(
    () => {
      const states = this.feeds();
      return this.feedsInView().flatMap((entry) => {
        const state = states.get(entry.id);
        return state?.status === 'ready' ? [{ feed: state.prepared.feed, name: entry.name }] : [];
      });
    },
    { equal: (a, b) => a.length === b.length && a.every((f, i) => f.feed === b[i].feed) },
  );

  // ── The clock: the trains' (one clock, ADR-0074) ──

  /** Today and now in the feeds' zone, for a country without a trains timetable. */
  private readonly zonedToday = computed(() => {
    const index = this.index();
    return index ? zonedNow(this.clock.now(), index.timeZone) : null;
  });
  /** The clock's date: the trains' clock's; without a trains timetable, the chosen date or today. */
  readonly date = computed<string | null>(
    () => this.clock.date() ?? this.clock.chosenDate() ?? this.zonedToday()?.date ?? null,
  );
  readonly seconds = computed(() =>
    this.clock.timetable()
      ? this.clock.seconds()
      : (this.clock.chosenSeconds() ?? this.zonedToday()?.seconds ?? 0),
  );
  readonly timeText = computed(() => clockText(this.seconds()));

  /** The vehicles under way in each city in view with its file loaded, at the clock's date and time. */
  readonly runs = computed<FeedRuns[]>(() => {
    const date = this.date();
    if (!this.enabled() || !date) {
      return [];
    }
    const seconds = this.seconds();
    const states = this.feeds();
    const runs: FeedRuns[] = [];
    for (const entry of this.feedsInView()) {
      const state = states.get(entry.id);
      if (state?.status === 'ready') {
        runs.push({
          prepared: state.prepared,
          name: entry.name,
          sourceId: entry.sourceId,
          runs: runningTrips(state.prepared, date, seconds),
        });
      }
    }
    return runs;
  });

  /** The modes of the index, in the legend's order, with their colours (one object while the index is the same). */
  readonly modes = computed(() => allModes(this.index()?.feeds ?? []));
  private readonly color = computed(() => ({
    property: 'mode',
    colors: modeColors(this.modes()),
    fallback: CATEGORY_OTHER,
  }));

  /** One object while the index is the same, as the colours: a tick of the clock changes neither. */
  private readonly icon = computed(() => modeIcons(this.modes()));

  /** Whether vehicles of a city in view run along their published routes. */
  readonly onRoutes = computed(() => this.runs().some((r) => r.prepared.hasWays));

  private readonly segmentsKey = computed(() => segmentsKey(this.runs(), this.box()));
  /** The vehicles' dashed lines: the same object until one leaves for another stop, or enters or leaves the view. */
  private readonly segments = computed(() => {
    this.segmentsKey();
    return untracked(() => vehicleSegments(this.runs(), this.box()));
  });

  /** The map layers (dashed segments, vehicles), drawn after the trains; empty while off. */
  readonly layers = computed<MapFeatureLayer[]>(() => {
    if (!this.enabled() || !this.index()) {
      return [];
    }
    const runs = this.runs();
    const color = this.color();
    return [
      {
        id: TRANSIT_SEGMENTS_LAYER,
        kind: 'line',
        data: this.segments(),
        color,
        describe: describeSegment,
        dashed: true,
        noCard: true,
      },
      // Clickable: a vehicle's card and following are the follow service's (its features carry `id`).
      {
        id: TRANSIT_VEHICLES_LAYER,
        kind: 'point',
        data: vehiclePoints(runs),
        color,
        icon: this.icon(),
        iconZoom: VEHICLE_ICON_ZOOM,
        headingBy: 'bearing',
        describe: describeVehicle,
      },
    ];
  });

  /** The vehicles under way in the cities drawn, for the follow card. */
  readonly vehicles = computed<ScheduledVehicle[]>(() => transitVehicles(this.runs()));

  /**
   * One vehicle under way by its id (`feed|trip|service date`), without building the others, also when its city is not in
   * view; null when it does not run now.
   */
  vehicle(id: string): ScheduledVehicle | null {
    const entry = this.index()?.feeds.find((f) => id.startsWith(`${f.id}|`));
    const state = entry ? this.feeds().get(entry.id) : undefined;
    const date = this.date();
    if (!this.enabled() || !entry || state?.status !== 'ready' || !date) {
      return null;
    }
    const { prepared } = state;
    const [, trip, serviceDate] = id.split('|');
    const run = runningTrip(prepared, Number(trip), serviceDate, date, this.seconds());
    return run && transitVehicle(prepared, entry.name, entry.sourceId, run);
  }

  /** A city's file; undefined until it was wanted. */
  feedState(id: string): TransitFeedState | undefined {
    return this.feeds().get(id);
  }

  /** Loads a city's file although the map may be elsewhere (null: none any more). */
  wantCity(id: string | null): void {
    this.wantedCity.set(id);
  }

  /** Every city of the index with whether it is in view, its file's state and its vehicles now. */
  readonly cities = computed<TransitCity[]>(() => {
    const index = this.index();
    if (!this.enabled() || !index) {
      return [];
    }
    const inView = new Set(this.feedsInView().map((f) => f.id));
    const counts = new Map(this.runs().map((r) => [r.prepared.feed.id, r.runs.length]));
    const states = this.feeds();
    const date = this.date();
    return index.feeds.map((entry) => ({
      entry,
      inView: inView.has(entry.id),
      state: states.get(entry.id),
      vehicles: counts.get(entry.id) ?? null,
      outside: !!date && !withinValidity(entry, date),
    }));
  });

  /** The sources of the cities in view (their licences, "not stated" for most, are shown with them). */
  readonly sourcesInView = computed<SourceInfo[]>(() =>
    this.catalog.sources([...new Set(this.feedsInView().map((f) => f.sourceId))]),
  );

  /** The vehicles under way in the cities drawn, as table rows: vehicle, city, where, destination. */
  readonly rows = computed<FeatureTableRow[]>(() =>
    this.runs().flatMap(({ prepared, name, runs }) => {
      const feed = prepared.feed;
      return runs.map((run) => {
        const trip = feed.trips[run.trip];
        const from = feed.stops[trip.stops[run.from]]?.name ?? '';
        const to = feed.stops[trip.stops[run.to]]?.name ?? '';
        return {
          id: vehicleId(feed, run),
          name: vehicleLabel(feed, run.trip),
          cells: [
            name,
            run.from === run.to
              ? $localize`:Table cell, a scheduled bus or tram at a stop@@transit.table.atStop:At ${from}:stop:`
              : $localize`:Table cell, a scheduled bus or tram between two stops@@transit.table.betweenStops:Between ${from}:from: and ${to}:to:`,
            destinationOf(feed, run.trip),
          ],
        };
      });
    }),
  );

  constructor() {
    // A city's file is loaded the first time it comes into view, and kept.
    effect(() => this.loadFeeds(this.feedsInView()));
    effect(() => {
      const id = this.wantedCity();
      this.loadFeeds((this.index()?.feeds ?? []).filter((f) => f.id === id));
    });
    // The clock outlives the page.
    this.destroyRef.onDestroy(() => this.clock.shared.set(false));
  }

  /** The transit part of the page's link: the switch, and the clock the reader chose while it is on. */
  params(): { transit: string | null; tdate?: string | null; ttime?: string | null } {
    if (!this.enabled() || !this.available()) {
      return { transit: null };
    }
    // While the clock plays the link keeps the time it had: it is written once, when the clock pauses (as the trains').
    const read = () => ({ date: this.clock.chosenDate(), seconds: this.clock.chosenSeconds() });
    const clock = this.clock.playing() ? untracked(read) : read();
    return {
      transit: '1',
      tdate: clock.date,
      ttime: clock.seconds !== null ? formatClockTime(clock.seconds) : null,
    };
  }

  /** The switch follows the link (`transit=1`; run in an effect). */
  followSwitch(): void {
    const on = this.asked();
    untracked(() => {
      if (this.enabled() !== on) {
        this.setEnabled(on);
      }
    });
  }

  /** Switches city transit on (loading the index and the shared clock's timetable) or off. */
  setEnabled(on: boolean): void {
    this.clock.shared.set(on);
    if (on) {
      this.wanted.set(true);
      this.clock.want();
      if (!this.clock.playing()) {
        this.clock.now.set(new Date());
      }
    } else if (!this.clock.enabled()) {
      // Nothing moves on the clock any more.
      this.clock.pause();
    }
    this.enabled.set(on);
  }

  private loadFeeds(entries: readonly TransitFeedEntry[]): void {
    untracked(() => {
      const states = this.feeds();
      const wanted = entries.filter((e) => !states.has(e.id));
      if (wanted.length === 0) {
        return;
      }
      const next = new Map(states);
      for (const e of wanted) {
        next.set(e.id, { status: 'loading' });
      }
      this.feeds.set(next);
      for (const e of wanted) {
        this.dataSource
          .transitFeed(e.path)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (feed) => this.setFeed(e.id, { status: 'ready', prepared: prepareFeed(feed) }),
            error: () => this.setFeed(e.id, { status: 'failed' }),
          });
      }
    });
  }

  private setFeed(id: string, state: TransitFeedState): void {
    this.feeds.update((m) => new Map(m).set(id, state));
  }
}
