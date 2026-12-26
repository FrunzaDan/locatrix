import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  computed,
  effect,
  inject,
  Injectable,
  Injector,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import type { TimetableTrain } from '../../../interfaces/timetable';
import type { MapFeatureLayer } from '../../../shared/map/choropleth-map/map-types';
import { addDays, DAY_SECONDS, stationIndex } from '../../../shared/timetable/timetable-days';
import { dayUnderWay } from '../../../shared/timetable/station-day';
import { trainReach } from '../../../shared/timetable/train-reach';
import { AskedClock } from '../follow/clock-loan';
import { GodsEyeFollow } from '../follow/gods-eye-follow.service';
import { GodsEyeLink } from '../gods-eye-link.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { formatClockTime } from '../timetable/timetable-clock';
import { TIMETABLE_TRAINS_LAYER, TimetableClock } from '../timetable/timetable-clock.service';
import { trainId } from '../timetable/timetable-map';
import { isStationLayer, REACH_LAYER, reachLayers, stationCode } from './station-map';

/** What the reach is counted from. */
interface ReachStart {
  readonly code: string;
  readonly date: string;
  readonly seconds: number;
}

/**
 * The railway station selected on God's Eye (ADR-0113): its code in the timetable, the trains the reader follows from
 * its board, and the stations reached from it by train (`reach=1`, the way shown `way=<code>`), computed only while
 * asked for. The station is the selected feature of the stations' overlay, so it is in the link as `feature=`.
 */
@Injectable()
export class GodsEyeStation {
  private readonly clock = inject(TimetableClock);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly follow = inject(GodsEyeFollow);
  private readonly link = inject(GodsEyeLink);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);

  /** The selected feature is a railway station and the country has a timetable: known before any file is loaded. */
  readonly selected = computed(() => {
    const ref = this.overlays.selectedFeature();
    const info = ref
      ? this.overlays.overlayEntries().find((e) => e.info.id === ref.layerId)?.info
      : undefined;
    return this.clock.available() && !!info && isStationLayer(info);
  });
  /** Its code, once its feature is loaded. */
  readonly code = computed(() => {
    const card = this.selected() ? this.overlays.selectedFeatureCard() : null;
    return card ? stationCode(card.feature.properties) : null;
  });
  private readonly stations = computed(() => {
    const t = this.clock.timetable();
    return t ? stationIndex(t) : null;
  });
  /** The station in the timetable; null while that loads, undefined when the timetable does not have it. */
  readonly station = computed(() => {
    const stations = this.stations();
    const code = this.code();
    return stations && code !== null ? stations.get(code) : null;
  });

  /** The clock's time in whole minutes, so the lists do not change with every frame while it plays. */
  readonly minute = computed(() => Math.floor(this.clock.seconds() / 60) * 60);

  /** The date the station's day shown started on (ADR-0115): at 02:00 it is still the evening's. */
  readonly dayDate = computed(() => {
    const date = this.clock.date();
    return date ? dayUnderWay(date, this.clock.seconds()) : null;
  });

  // ── Reach by train ──

  /** "Show on the map": from the link, then the reader's; it goes with the station, never from one asked for before. */
  readonly reachOn = linkedSignal({
    source: () => ({ link: { reach: this.link.query.reach() }, deps: this.selected() }),
    computation: this.link.writes.follow<{ reach: string | undefined }, boolean, boolean>(
      ({ reach }) => reach === '1',
      (previous, selected) => previous && selected,
    ),
  });
  /** While the clock plays, the reach stays as it was when it started. */
  private readonly start = linkedSignal<
    { start: ReachStart | null; playing: boolean },
    ReachStart | null
  >({
    source: () => {
      const code = this.reachOn() ? this.code() : null;
      const date = this.clock.date();
      return {
        start: code !== null && date ? { code, date, seconds: this.minute() } : null,
        playing: this.clock.playing(),
      };
    },
    computation: ({ start, playing }, previous) =>
      playing && start && previous?.value?.code === start.code ? previous.value : start,
    equal: (a, b) =>
      a === b || (a?.code === b?.code && a?.date === b?.date && a?.seconds === b?.seconds),
  });
  readonly reach = computed(() => {
    const t = this.clock.timetable();
    const start = this.start();
    return t && start ? trainReach(t, start.code, start.date, start.seconds) : null;
  });

  /** The station whose way is shown, by its code. */
  readonly wayTo = linkedSignal({
    source: () => ({ link: { way: this.link.query.way() }, deps: this.reachOn() }),
    computation: this.link.writes.follow<{ way: string | undefined }, boolean, string | null>(
      ({ way }, on) => (on && way ? way : null),
      (previous, on) => (on ? previous : null),
    ),
  });
  readonly wayStation = computed(() => this.stations()?.get(this.wayTo() ?? '') ?? null);
  /** The way itself; null when none is chosen or the station is not reached in time. */
  readonly way = computed(
    () => this.reach()?.reached.find((r) => r.station.code === this.wayTo()) ?? null,
  );

  /** The hours switched off in the legend. */
  readonly hiddenHours = signal<readonly string[]>([]);

  /** The map layers; none while a followed vehicle's card has the place of the station's card with the legend. */
  readonly layers = computed<MapFeatureLayer[]>(() => {
    const reach = this.reach();
    const stations = this.stations();
    return reach && stations && !this.follow.picked()
      ? reachLayers(reach, this.way(), stations, this.hiddenHours())
      : [];
  });

  /** A train is followed from a row of the board (or of a place's departures). */
  private fromRow = false;

  constructor() {
    // Its card is closed: the reader goes on from the list they came from.
    effect(() => {
      if (!this.follow.picked() && this.fromRow) {
        this.fromRow = false;
        // Closed by its own button, not by a click on the map, which keeps the focus.
        const active = this.document.activeElement;
        if (
          !active ||
          active === this.document.body ||
          active.closest('lx-gods-eye-vehicle-card')
        ) {
          this.focusNext('#station-board-title, #timetable-departures-title, #train-trip-title');
        }
      }
    });
    // A station on the map asks about its trains: the timetable is loaded with the first one selected.
    effect(() => {
      if (this.selected()) {
        this.clock.want();
        untracked(() => {
          if (!this.clock.playing() && this.clock.chosenSeconds() === null) {
            this.clock.now.set(new Date());
          }
        });
      }
    });
  }

  /** Whether a map layer's points are reached stations (the page sends their clicks here). */
  owns(layerId: string): boolean {
    return layerId === REACH_LAYER;
  }

  /** Shows the way to a reached station, or none when it is shown already. */
  toggleWay(code: string): void {
    this.wayTo.update((current) => (current === code ? null : code));
  }

  /**
   * Follows a train on the map: the scheduled trains are switched on, the clock moves to the train's start if it has not
   * left yet, and its card opens. The station stays selected, so its card is back when the train's is closed, with the
   * clock and the switch as they were (`GodsEyeFollow.followFrom`). With `at`, a time of the train's own count, the clock
   * moves there instead: when it leaves the station asked about.
   */
  followTrain(train: TimetableTrain, serviceDate: string, at?: number): void {
    const ref = { layerId: TIMETABLE_TRAINS_LAYER, featureId: trainId(train, serviceDate) };
    this.follow.followFrom(ref, () => {
      this.clock.setEnabled(true);
      if (at !== undefined) {
        this.clock.pause();
        this.setClock(serviceDate, at);
      }
      const date = this.clock.date();
      const starts = train.stops[0]?.departure ?? 0;
      if (!date || daysBetween(serviceDate, date) * DAY_SECONDS + this.clock.seconds() < starts) {
        this.setClock(serviceDate, starts);
      }
    });
    // The row pressed goes with its card: the focus moves on to the train's.
    this.fromRow = true;
    this.focusNext('lx-gods-eye-vehicle-card button');
  }

  private setClock(date: string, seconds: number): void {
    this.clock.chosenDate.set(addDays(date, Math.floor(seconds / DAY_SECONDS)));
    this.clock.chosenSeconds.set(seconds % DAY_SECONDS);
  }

  /** Puts the focus on an element once the page has drawn it. */
  focusNext(selector: string): void {
    afterNextRender(
      () => this.document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }

  /** The station's part of the page's link; the clock the reader chose is in it too, also while the trains are off. */
  params(): Record<string, string | null> {
    const on = this.selected() && this.reachOn();
    const own = { reach: on ? '1' : null, way: on ? this.wayTo() : null };
    if (!this.selected()) {
      return own;
    }
    return { ...own, ...clockParams(this.clock, this.follow) };
  }
}

/**
 * The clock the reader chose, for the link of a card that shows trains while the trains themselves are off. A train
 * followed from the card moves the clock and switches the trains on for as long as it is looked at: the link keeps what
 * was asked for.
 */
export function clockParams(clock: TimetableClock, follow: GodsEyeFollow): ClockParams {
  const asked = follow.askedClock();
  if (asked) {
    return { ...clockText(asked), ...(follow.trainsLent() ? { trains: null } : {}) };
  }
  // While the clock plays the link keeps the time it had: it is written once, when the clock pauses.
  const read = () => ({ date: clock.chosenDate(), seconds: clock.chosenSeconds() });
  return clockText(clock.playing() ? untracked(read) : read());
}

type ClockParams = Record<'tdate' | 'ttime', string | null> & { readonly trains?: null };

function clockText({ date, seconds }: AskedClock): ClockParams {
  return { tdate: date, ttime: seconds !== null ? formatClockTime(seconds) : null };
}

/** Days from one `yyyy-MM-dd` date to another. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / (DAY_SECONDS * 1000));
}
