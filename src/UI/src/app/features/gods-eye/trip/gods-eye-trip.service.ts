import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import type { TimetableStation } from '../../../interfaces/timetable';
import type { FooterLayer } from '../../../shared/export/image-credits';
import type { MapFeatureLayer, MapPosition } from '../../../shared/map/choropleth-map/map-types';
import type { TrainRide } from '../../../shared/timetable/connection-scan';
import { DAY_SECONDS, stationIndex } from '../../../shared/timetable/timetable-days';
import {
  dateOf,
  TrainTrip,
  trainTrips,
  TRIP_HOURS,
  TripQuestion,
  TripTime,
} from '../../../shared/timetable/train-trips';
import { GodsEyeFollow } from '../follow/gods-eye-follow.service';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeCards } from '../gods-eye-cards.service';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyeLink } from '../gods-eye-link.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { parseView } from '../map-url-state';
import { clockParams, GodsEyeStation } from '../station/gods-eye-station.service';
import { formatClockTime } from '../timetable/timetable-clock';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { NearStation, nearStations } from './near-stations';
import { drawTrip, tripImageLegend, tripLayers, TRIP_STATIONS_LAYER } from './trip-map';

/** Trips listed at a time. */
const LISTED = 5;
/** Pixels between the card and a mark at the trip's end. */
const END_ROOM = 24;
/** The zoom a station of the trip is shown at (or closer) when it is pressed. */
const STATION_ZOOM = 12;
/** Days looked through for the nearest trip when the hours asked about have none. */
export const NEAREST_DAYS = 7;
const SEARCH_SECONDS = TRIP_HOURS * 3600;
/** `tby=` of the link: the time is when the trip arrives; without it, when it leaves. */
const BY_ARRIVAL = 'arrival';

interface TripPlan {
  /** Station codes. */
  readonly from: string | null;
  readonly to: string | null;
  readonly by: TripTime;
  readonly open: boolean;
}

/** The date and minute the trips are asked for. */
interface AskedTime {
  readonly date: string;
  readonly seconds: number;
}

type TripLink = Record<'tfrom' | 'tto' | 'tby', string | undefined>;

const minuteOf = (seconds: number): number => Math.floor(seconds / 60) * 60;

/**
 * A trip by train between two stations (ADR-0115) at the date and time of the page's one clock, by the published
 * timetable: `tfrom` and `tto` in the link are the stations' codes, `tby=arrival` says that the time is the arrival's.
 * Its card stands over the station's, which is back when it closes.
 */
@Injectable()
export class GodsEyeTrip {
  private readonly clock = inject(TimetableClock);
  private readonly station = inject(GodsEyeStation);
  private readonly follow = inject(GodsEyeFollow);
  private readonly cards = inject(GodsEyeCards);
  private readonly link = inject(GodsEyeLink);
  private readonly panels = inject(GodsEyePanels);
  private readonly camera = inject(GodsEyeCamera);
  private readonly levels = inject(GodsEyeLevels);

  /** What is asked: from the link, then the reader's. A closed card keeps its stations for the next time. */
  private readonly asked = linkedSignal({
    source: () => ({
      link: {
        tfrom: this.link.query.tfrom(),
        tto: this.link.query.tto(),
        tby: this.link.query.tby(),
      },
      deps: null,
    }),
    computation: this.link.writes.follow<TripLink, null, TripPlan>(({ tfrom, tto, tby }) => ({
      from: tfrom || null,
      to: tto || null,
      by: tby === BY_ARRIVAL ? 'arrival' : 'departure',
      open: !!(tfrom || tto),
    })),
  });

  /** Its card is open. */
  readonly open = computed(() => this.asked().open && this.clock.available());
  readonly by = computed(() => this.asked().by);
  /** What the link asked for and cannot be shown, once its file has loaded; said once by the page. */
  readonly linkNotice = signal<string | null>(null);

  readonly stations = computed(() => {
    const t = this.clock.timetable();
    return t ? stationIndex(t) : new Map<string, TimetableStation>();
  });
  readonly from = computed(() => this.stations().get(this.asked().from ?? '') ?? null);
  readonly to = computed(() => this.stations().get(this.asked().to ?? '') ?? null);

  /** The stations close to each end, which a trip does not walk to: the reader can start or end there instead. */
  readonly near = computed<Readonly<Record<'from' | 'to', readonly NearStation[]>>>(() => {
    const [from, to] = [this.from(), this.to()];
    const near = (station: TimetableStation | null, other: TimetableStation | null) =>
      station
        ? nearStations(this.stations().values(), station).filter((n) => n.station !== other)
        : [];
    return { from: near(from, to), to: near(to, from) };
  });

  /** While the clock plays or a train of the trip is followed, the trips stay those of the time they were asked for. */
  readonly time = linkedSignal<{ now: AskedTime | null; held: boolean }, AskedTime | null>({
    source: () => {
      const date = this.open() ? this.clock.date() : null;
      return {
        now: date ? { date, seconds: this.station.minute() } : null,
        held: this.clock.playing() || !!this.follow.askedClock(),
      };
    },
    computation: ({ now, held }, previous) =>
      held && now && previous?.value ? previous.value : now,
    equal: (a, b) => a === b || (a?.date === b?.date && a?.seconds === b?.seconds),
  });

  private readonly question = computed<TripQuestion | null>(() => {
    const [from, to, time, by] = [this.from(), this.to(), this.time(), this.by()];
    if (!from || !to || from === to || !time) {
      return null;
    }
    // "By 10:00" takes in a train of 10:00:30: the seconds are not shown.
    const start = by === 'departure' ? time.seconds : time.seconds + 60 - SEARCH_SECONDS;
    return {
      from: from.code,
      to: to.code,
      date: time.date,
      by,
      start,
      end: start + SEARCH_SECONDS,
    };
  });
  /** Every trip of the hours looked at; null while there is nothing to look for. */
  readonly search = computed(() => {
    const t = this.clock.timetable();
    const question = this.question();
    return t && question ? trainTrips(t, question) : null;
  });
  /** The trips listed: the first to leave, or the last to arrive in time. */
  readonly trips = computed<readonly TrainTrip[]>(() => {
    const trips = this.search()?.trips ?? [];
    return this.by() === 'departure' ? trips.slice(0, LISTED) : trips.slice(-LISTED);
  });

  /** When there is none: the nearest one after (arriving by: before) the hours looked at; null when there is none. */
  readonly nearest = computed<TrainTrip | null>(() => {
    const t = this.clock.timetable();
    const question = this.question();
    if (!t || !question || this.search()?.trips.length !== 0) {
      return null;
    }
    const step = question.by === 'departure' ? SEARCH_SECONDS : -SEARCH_SECONDS;
    for (let day = 1; day <= NEAREST_DAYS; day++) {
      const [start, end] = [question.start + day * step, question.end + day * step];
      const { trips } = trainTrips(t, { ...question, start, end });
      if (trips.length > 0) {
        return question.by === 'departure' ? trips[0] : trips[trips.length - 1];
      }
    }
    return null;
  });

  /** The trip opened in the list and drawn: the first to leave (the last in time) until the reader chooses. */
  readonly chosen = linkedSignal<readonly TrainTrip[], TrainTrip | null>({
    source: this.trips,
    computation: (trips, previous) => {
      const key = previous?.value ? this.keyOf(previous.value) : null;
      return (
        trips.find((trip) => this.keyOf(trip) === key) ??
        (this.by() === 'departure' ? trips[0] : trips[trips.length - 1]) ??
        null
      );
    },
  });

  /** The reader asked for earlier or later trips and the 24 hours there have none. */
  readonly noMore = linkedSignal<unknown, 'earlier' | 'later' | null>({
    source: this.question,
    computation: () => null,
  });

  /** The trip chosen on the map, or the stations asked about while there is none. */
  readonly drawing = computed(() => {
    const ends = [this.from(), this.to()].filter((s) => s !== null);
    return this.open() ? drawTrip(this.chosen(), ends, this.stations(), this.clock.tracks()) : null;
  });
  readonly layers = computed<MapFeatureLayer[]>(() => {
    const drawing = this.drawing();
    return drawing ? tripLayers(drawing, this.clock.trackAttribution()) : [];
  });

  /** What the trip's layers say in a downloaded image. */
  readonly imageLegend = computed<readonly FooterLayer[]>(() => {
    const drawing = this.drawing();
    const [from, to, trip] = [this.from(), this.to(), this.chosen()];
    return drawing && from && to
      ? [tripImageLegend(from.name, to.name, trip && this.dateOf(trip.departs), drawing)]
      : [];
  });

  /** The camera is to frame what is drawn: the reader chose it, or a link without a view asked for it. */
  private readonly frameWanted = signal(false);
  private linkRead = false;
  /** The `tby` the reader has been told about. */
  private saidBy: string | null = null;

  constructor() {
    effect(() => {
      if (this.open()) {
        this.clock.want();
        untracked(() => {
          if (!this.clock.playing() && this.clock.chosenSeconds() === null) {
            this.clock.now.set(new Date());
          }
        });
      }
    });
    effect(() => {
      if (this.open() && this.chosen()) {
        this.clock.wantTracks();
      }
    });
    effect(() => this.checkLink());
    effect(() => this.frame());
    this.cards.register('trip', () => this.close(), inject(DestroyRef));
    // Opened by a link while the page stays (a story's step, Back).
    effect(() => {
      if (this.open()) {
        untracked(() => this.cards.opening('trip'));
      }
    });
  }

  /** Whether a map layer's points are the trip's stations (the page sends their clicks here). */
  owns(layerId: string): boolean {
    return layerId === TRIP_STATIONS_LAYER;
  }

  /** A station of the trip pressed on the map: a closer look, with the card kept. */
  pick(featureId: string): void {
    const station = this.drawing()?.stations.features.find((f) => f.id === featureId);
    if (station?.geometry.type === 'Point') {
      const [lng, lat] = station.geometry.coordinates as MapPosition;
      const zoom = Math.max(this.levels.currentView()?.zoom ?? 0, STATION_ZOOM);
      this.camera.map()?.fitBox([lng, lat, lng, lat], this.panels.fitPadding(true), zoom, zoom);
    }
  }

  /** Opens the planner, with a station filled in; the other one stays as it was chosen before. */
  plan(ends: { readonly from?: string | null; readonly to?: string | null } = {}): void {
    this.cards.opening('trip');
    if (this.panels.narrow()) {
      this.panels.panelOpen.set(false);
    }
    if (ends.from) {
      this.choose('from', ends.from);
    }
    if (ends.to) {
      this.choose('to', ends.to);
    }
    this.asked.update((asked) => ({ ...asked, open: true }));
    this.station.focusNext('#train-trip-title');
  }

  /** Sets one of the two stations; choosing the other one's swaps them. */
  choose(end: 'from' | 'to', code: string): void {
    this.asked.update((asked) => {
      const other = end === 'from' ? 'to' : 'from';
      const swapped = asked[other] === code ? { [other]: asked[end] } : {};
      return { ...asked, ...swapped, [end]: code };
    });
    this.frameWanted.set(true);
  }

  swap(): void {
    this.asked.update((asked) => ({ ...asked, from: asked.to, to: asked.from }));
  }

  setBy(by: TripTime): void {
    this.asked.update((asked) => ({ ...asked, by }));
  }

  /** Opens a trip in the list and on the map, or closes it. */
  toggle(trip: TrainTrip): void {
    this.chosen.update((current) => (current === trip ? null : trip));
    this.frameWanted.set(this.chosen() !== null);
  }

  /** Moves the clock so that the list goes on after its last trip, or ends before its first. */
  move(direction: 'earlier' | 'later'): void {
    const t = this.clock.timetable();
    const question = this.question();
    const trips = this.search()?.trips;
    if (!t || !question || !trips) {
      return;
    }
    const by = question.by;
    const timeOf = (trip: TrainTrip): number =>
      minuteOf(by === 'departure' ? trip.departs : trip.arrives);
    let time: number;
    if ((direction === 'later') === (by === 'departure')) {
      // Ahead in the hours already looked at: from the first trip not listed, else just past the last one listed.
      const next = by === 'departure' ? trips.at(LISTED) : trips.at(-1 - LISTED);
      const edge = by === 'departure' ? trips.at(-1) : trips.at(0);
      if (!edge) {
        return;
      }
      time = next ? timeOf(next) : timeOf(edge) + (by === 'departure' ? 60 : -60);
    } else {
      const step = by === 'departure' ? -SEARCH_SECONDS : SEARCH_SECONDS;
      const other = trainTrips(t, {
        ...question,
        start: question.start + step,
        end: question.end + step,
      }).trips;
      const trip =
        by === 'departure'
          ? other[Math.max(0, other.length - LISTED)]
          : other[Math.min(other.length, LISTED) - 1];
      if (!trip) {
        this.noMore.set(direction);
        return;
      }
      time = timeOf(trip);
    }
    if (!this.setTime(question.date, time)) {
      this.noMore.set(direction);
    }
  }

  /** Lists the trips from the nearest one on (arriving by: up to it). */
  goToNearest(): void {
    const trip = this.nearest();
    const time = this.time();
    if (trip && time) {
      this.setTime(time.date, minuteOf(this.by() === 'departure' ? trip.departs : trip.arrives));
    }
  }

  /** Follows a train of the trip from the moment the traveller gets on. */
  followRide(ride: TrainRide): void {
    this.station.followTrain(
      ride.train,
      ride.serviceDate,
      ride.train.stops[ride.fromStop].departure,
    );
  }

  /** The calendar date of one of the trip's times. */
  dateOf(seconds: number): string {
    return dateOf(this.time()?.date ?? '', seconds);
  }

  close(): void {
    if (this.asked().open) {
      this.asked.update((asked) => ({ ...asked, open: false }));
      this.frameWanted.set(false);
    }
  }

  /** Its own close button: the reader goes on from the station's card when that is under it. */
  leave(): void {
    this.close();
    if (this.station.selected()) {
      this.station.focusNext('#station-board-title');
    }
  }

  /** The trip's part of the page's link; the clock the reader chose is in it too. */
  params(): Record<string, string | null> {
    if (!this.open()) {
      return { tfrom: null, tto: null, tby: null };
    }
    const { from, to, by } = this.asked();
    return {
      tfrom: from,
      tto: to,
      tby: by === 'arrival' && (from || to) ? BY_ARRIVAL : null,
      ...this.clockParams(),
    };
  }

  /** The time the trips are those of: the clock has moved on while it plays. */
  private clockParams(): Record<string, string | null> {
    const time = this.time();
    return this.clock.playing() && !this.follow.askedClock() && time
      ? { tdate: time.date, ttime: formatClockTime(time.seconds) }
      : clockParams(this.clock, this.follow);
  }

  /** The same trip found again for another time of the clock. */
  private keyOf(trip: TrainTrip): string {
    const first = trip.rides[0];
    const last = trip.rides[trip.rides.length - 1];
    return [first, last]
      .map((r) => `${r.train.operator}|${r.train.number}|${r.serviceDate}`)
      .concat(String(trip.rides.length), last.to.code, first.from.code)
      .join(';');
  }

  /** The clock at a time counted from midnight of `date`; false, and unmoved, outside the timetable's days. */
  private setTime(date: string, seconds: number): boolean {
    const t = this.clock.timetable();
    const day = dateOf(date, seconds);
    if (!t || day < t.validFrom || day > t.validTo) {
      return false;
    }
    this.clock.pause();
    this.clock.chosenDate.set(day);
    this.clock.chosenSeconds.set(((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS);
    return true;
  }

  /** Station codes the timetable does not have, and an unknown `tby`, are dropped and said (run in an effect). */
  private checkLink(): void {
    const { from, to } = this.asked();
    const stations = this.stations();
    const by = this.link.query.tby();
    if (!this.open() || stations.size === 0) {
      return;
    }
    const unknown = [from, to].filter((code) => code !== null && !stations.has(code));
    const notices = unknown.map(
      (code) =>
        $localize`:Link notice; a station code from the link is not in the timetable@@trainTrip.link.badStation:“${code}:code:” is not the code of a station in the timetable; choose the station of the trip by name.`,
    );
    if (by && by !== BY_ARRIVAL && by !== this.saidBy) {
      this.saidBy = by;
      notices.push(
        $localize`:Link notice; the tby parameter of the link is not "arrival"@@trainTrip.link.badBy:“${by}:value:” is not a setting of the trip by train (arrival); the time is when the trip leaves.`,
      );
    }
    if (notices.length > 0) {
      this.linkNotice.set(notices.join(' '));
    }
    if (unknown.length > 0) {
      this.asked.update((asked) => ({
        ...asked,
        from: unknown.includes(asked.from) ? null : asked.from,
        to: unknown.includes(asked.to) ? null : asked.to,
      }));
    }
  }

  /** Frames the trip once it is drawn, clear of the panels (run in an effect, again once the map can move). */
  private frame(): void {
    if (!this.linkRead) {
      this.linkRead = true;
      if (untracked(() => this.open() && !parseView(this.link.query.view()))) {
        this.frameWanted.set(true);
      }
    }
    this.levels.currentView();
    const box = this.frameWanted() ? this.drawing()?.box : null;
    const both = this.from() !== null && this.to() !== null;
    const room = this.panels.fitPadding(true);
    // The page's room ends where the card begins; the marks at the trip's ends need some of their own.
    const padding = { ...room, right: room.right + END_ROOM };
    if (box && both && this.camera.map()?.fitBox(box, padding)) {
      this.frameWanted.set(false);
    }
  }
}
