import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  output,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { formatNumber, formatUtcDate } from '../../../../core/i18n/format';
import { listInWords } from '../../../../core/i18n/text';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { MAP_INK } from '../../../../core/theme/palette';
import { thingIcon } from '../../../../shared/indicators/thing-icons';
import { MapMarkerComponent } from '../../../../shared/map/map-marker/map-marker.component';
import { addDays, clockText, DAY_SECONDS } from '../../../../shared/timetable/timetable-days';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../../shared/ui/source-attribution/source-attribution.component';
import { ViewStateComponent } from '../../../../shared/ui/view-state/view-state.component';
import { GodsEyePanels } from '../../gods-eye-panels.service';
import { durationText } from '../../station/station-map';
import { parseClockDate, parseClockTime } from '../../timetable/timetable-clock';
import { TimetableClock } from '../../timetable/timetable-clock.service';
import { GodsEyeTransit } from '../gods-eye-transit.service';
import { aboutTimes, kindTimeText, whyDoubtful } from '../time-kinds';
import { modeName } from '../transit-map';
import { withinValidity } from '../transit-schedule';
import { GodsEyeStop } from './gods-eye-stop.service';
import {
  BOARD_DAYS,
  DAY_START_SECONDS,
  leftOutAt,
  lineDay,
  linesByStop,
  nearbyPoles,
  NEARBY_METRES,
  NIGHT_GAP_SECONDS,
  nextStopDepartures,
  StopDeparture,
  StopLine,
  stopRef,
} from './stop-board';
import { stopKind, stopTitle } from './stop-map';

/** Departures listed at first, and added by each "Show more departures". */
const STEP = 8;
/** The destinations named under another pole. */
const POLE_DESTINATIONS = 2;

/** "Bus 33". */
function lineName({ mode, name }: Pick<StopLine, 'mode' | 'name'>): string {
  return `${modeName(mode)} ${name}`.trim();
}

/** On a departure of a trip with a step no city vehicle takes (`hasLongGap`). */
const DOUBT = $localize`:On a departure from a city stop, and after a time in brackets; the trip's published times cannot all be right@@cityStop.time.doubtful:time may be wrong`;

/** "23:25", "about 23:25", "23:25 (time may be wrong)". */
function departureTime({ time, kind, doubtful }: StopDeparture): string {
  return kindTimeText(time, kind) + (doubtful ? ` (${DOUBT})` : '');
}

/**
 * The card of a city stop (ADR-0116): its lines, the next scheduled departures from the clock's date and time, and the
 * other poles of the same name. A time that the publisher did not give exactly, or that is probably wrong, is marked,
 * and the card says why. A row
 * follows its vehicle. Scheduled, never live.
 */
@Component({
  selector: 'lx-gods-eye-stop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    MapMarkerComponent,
    MatButton,
    MatIconButton,
    SourceAttributionComponent,
    ViewStateComponent,
  ],
  templateUrl: './gods-eye-stop.component.html',
  styleUrl: './gods-eye-stop.component.scss',
})
export class GodsEyeStopComponent {
  protected readonly stop = inject(GodsEyeStop);
  protected readonly transit = inject(GodsEyeTransit);
  protected readonly panels = inject(GodsEyePanels);
  private readonly clock = inject(TimetableClock);
  private readonly catalog = inject(CatalogStore);

  readonly closed = output();

  constructor() {
    // Another stop is read from its name on: the card it is shown in may be scrolled to the last one's end.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect(() => {
      this.stop.chosen();
      const card = host.closest('aside');
      if (card) {
        card.scrollTop = 0;
      }
    });
  }

  protected readonly ink = MAP_INK.hatch;
  protected readonly nearbyMetres = formatNumber(NEARBY_METRES);

  protected readonly ready = computed(() => {
    const state = this.stop.state();
    return state?.status === 'ready' ? state : null;
  });
  protected readonly place = computed(() => {
    const state = this.ready();
    return state ? state.prepared.feed.stops[state.stop] : null;
  });
  protected readonly title = computed(() => {
    const place = this.place();
    return place
      ? stopTitle(place)
      : $localize`:Heading of a city stop's card before its name is known@@cityStop.card.untitled:City stop`;
  });
  protected readonly lines = computed(() => {
    const state = this.ready();
    return state
      ? linesByStop(state.prepared.feed)[state.stop].map((line) => ({
          ...line,
          label: lineName(line),
        }))
      : [];
  });
  protected readonly icon = computed(() =>
    thingIcon(stopKind([...new Set(this.lines().map((l) => l.mode))])),
  );
  protected readonly departing = computed(() =>
    this.lines().filter((l) => l.destinations.length > 0),
  );
  /** The other lines, in words: those that only end here, and those the file has no trips of from here. */
  protected readonly ending = computed(() =>
    listInWords(
      this.lines()
        .filter((l) => l.destinations.length === 0 && !l.withoutTimes)
        .map((l) => l.label),
    ),
  );
  protected readonly withoutTimes = computed(() =>
    listInWords(
      this.lines()
        .filter((l) => l.withoutTimes)
        .map((l) => l.label),
    ),
  );

  /** The line whose departures alone are listed; null: all of them. */
  protected readonly line = linkedSignal<string | null, string | null>({
    source: this.stop.chosen,
    computation: () => null,
  });
  protected readonly minute = computed(() => Math.floor(this.transit.seconds() / 60) * 60);
  private readonly count = linkedSignal({
    source: () => [this.stop.chosen(), this.line()],
    computation: () => STEP,
  });
  /** One more than shown, to know whether there are more. */
  private readonly found = computed(() => {
    const state = this.ready();
    const date = this.transit.date();
    return state && date
      ? nextStopDepartures(
          state.prepared,
          state.stop,
          date,
          this.minute(),
          this.count() + 1,
          this.line(),
        )
      : [];
  });
  protected readonly more = computed(() => this.found().length > this.count());
  protected readonly rows = computed(() => {
    const today = this.transit.date() ?? '';
    const names = new Map(this.lines().map((l) => [l.key, l.label]));
    return this.found()
      .slice(0, this.count())
      .map((departure) => {
        const { date, time, line, destination } = departure;
        const wait = daysBetween(today, date) * DAY_SECONDS + time - this.minute();
        return {
          departure,
          key: `${date}|${time}|${line}|${destination}`,
          time: kindTimeText(time, departure.kind),
          title: `${names.get(line)} → ${destination}`,
          detail: [
            ...(date === today ? [] : [formatUtcDate(date)]),
            this.runs(departure, wait),
          ].join(' · '),
          wait: waitText(wait),
          doubt: departure.doubtful ? DOUBT : null,
        };
      });
  });

  /** One line's day, when only one is listed. */
  protected readonly day = computed(() => {
    const state = this.ready();
    const date = this.transit.date();
    const departing = this.departing();
    const line =
      departing.length === 1 ? departing[0] : departing.find((l) => l.key === this.line());
    const day =
      state && date && line
        ? lineDay(state.prepared, state.stop, date, this.minute(), line.key)
        : null;
    if (!line || !day) {
      return null;
    }
    const start = clockText(DAY_START_SECONDS);
    const { nightBefore, nightAfter } = day;
    if (nightBefore || nightAfter) {
      const date = formatUtcDate(day.date);
      const next = formatUtcDate(addDays(day.date, 1));
      const count = formatNumber(day.count);
      const [first, last] = [departureTime(day.first), departureTime(day.last)];
      const text =
        nightBefore && nightAfter
          ? $localize`:Under a city stop's departures, the day of a line that runs all night; LINE is its name (Bus N1), START the hour the day starts and ends at (3 at night), COUNT how many departures@@cityStop.board.nightLine:${line.label}:line:: runs through the night here, so it has no first or last departure. Departures between ${start}:start: on ${date}:date: and ${start}:start: on ${next}:next:: ${count}:count:.`
          : nightAfter
            ? $localize`:Under a city stop's departures, a line that starts on this day and then runs all night; LINE is its name (Bus N1), START the hour the day starts and ends at (3 at night), COUNT how many departures@@cityStop.board.nightAfter:${line.label}:line:: from here between ${start}:start: on ${date}:date: and ${start}:start: on ${next}:next:. Departures: ${count}:count:, the first at ${first}:first:. It then runs through the night, so there is no last one.`
            : $localize`:Under a city stop's departures, a line that ran all the night before and stops on this day; LINE is its name (Bus N1), START the hour the day starts and ends at (3 at night), COUNT how many departures@@cityStop.board.nightBefore:${line.label}:line:: from here between ${start}:start: on ${date}:date: and ${start}:start: on ${next}:next:. It ran through the night before, so there is no first departure. Departures: ${count}:count:, the last at ${last}:last:.`;
      return {
        kinds: [...(nightBefore ? [] : [day.first.kind]), ...(nightAfter ? [] : [day.last.kind])],
        doubtful: (!nightBefore && day.first.doubtful) || (!nightAfter && day.last.doubtful),
        text,
        rule: $localize`:Under the day of a line that runs all night, when we say so; HOURS is a number of hours (2), START an hour (3 at night)@@cityStop.board.nightRule:We say that a line runs through the night when its departures around ${start}:start: are at most ${formatNumber(NIGHT_GAP_SECONDS / 3600)}:hours: hours apart.`,
      };
    }
    return {
      kinds: [day.first.kind, day.last.kind],
      doubtful: day.first.doubtful || day.last.doubtful,
      rule: null,
      text: $localize`:Under a city stop's departures, one line's day there; LINE is its name (Bus 33), START the hour the day starts and ends at (3 at night), COUNT how many departures@@cityStop.board.day:${line.label}:line:: from here between ${start}:start: on ${formatUtcDate(day.date)}:date: and ${start}:start: the next day. Departures: ${formatNumber(day.count)}:count:, the first at ${departureTime(day.first)}:first:, the last at ${departureTime(day.last)}:last:.`,
    };
  });

  protected readonly when = computed(
    () =>
      $localize`:Under a city stop's name; the date and time its departures are listed from@@cityStop.board.when:Scheduled from ${clockText(this.minute())}:time: on ${formatUtcDate(this.transit.date() ?? '')}:date:, not live.`,
  );

  /** Why times are marked, one sentence per reason, for the times shown. */
  protected readonly aboutTimes = computed(() =>
    aboutTimes([
      ...this.rows().flatMap(({ departure: d }) => [d.kind, d.startsKind]),
      ...(this.day()?.kinds ?? []),
    ]),
  );

  /** Why some of the times shown may be wrong. */
  protected readonly doubt = computed(() =>
    this.rows().some((r) => r.doubt) || this.day()?.doubtful ? whyDoubtful() : null,
  );

  /** The clock's date is outside the timetable, which has nothing for it. */
  protected readonly outside = computed(() => {
    const state = this.ready();
    const date = this.transit.date();
    return state &&
      date &&
      !withinValidity(state.entry, date) &&
      !this.rows().some((r) => r.departure.date === date)
      ? $localize`:A city stop's timetable does not cover the clock's date@@cityStop.board.outside:This timetable is valid from ${formatUtcDate(state.entry.validFrom)}:from: to ${formatUtcDate(state.entry.validTo)}:to:. It has nothing for ${formatUtcDate(date)}:date:.`
      : null;
  });

  /** The days the list was looked for in run past the timetable's last one, and it is shorter for that. */
  private readonly ends = computed(() => {
    const state = this.ready();
    const date = this.transit.date();
    return state &&
      date &&
      !this.outside() &&
      this.departing().length > 0 &&
      this.found().length <= this.count() &&
      addDays(date, BOARD_DAYS - 1) > state.entry.validTo
      ? formatUtcDate(state.entry.validTo)
      : null;
  });
  /** Under the departures listed: why there are no more. */
  protected readonly endsText = computed(() => {
    const date = this.ends();
    return date !== null && this.rows().length > 0
      ? $localize`:Under a city stop's departures, when its timetable ends within the days looked at@@cityStop.board.ends:This timetable ends on ${date}:date:. What runs after that is not in it.`
      : null;
  });
  /** Why no departure is listed. */
  protected readonly none = computed(() => {
    if (this.rows().length > 0) {
      return null;
    }
    if (this.departing().length === 0) {
      return this.withoutTimes()
        ? $localize`:No trip with times leaves a city stop@@cityStop.board.withoutTimes:We have no departure times for this stop.`
        : $localize`:Every trip that calls at a city stop ends there@@cityStop.board.endsHere:Every trip ends here, so nothing departs from this stop.`;
    }
    const ends = this.ends();
    if (ends !== null) {
      return $localize`:Nothing leaves a city stop between the chosen time and the timetable's last day@@cityStop.board.noneBeforeEnd:No more departures are listed from here: this timetable ends on ${ends}:date:. What runs after that is not in it.`;
    }
    return this.outside()
      ? null
      : $localize`:Nothing leaves a city stop in the days after the chosen time@@cityStop.board.noDepartures:The timetable has no departures from here in the next ${formatNumber(BOARD_DAYS)}:days: days.`;
  });

  /**
   * The days the card's date field takes: the clock is the trains' too and stays within their timetable, so those of
   * the city's timetable outside it cannot be shown.
   */
  protected readonly dates = computed(() => {
    const entry = this.ready()?.entry;
    if (!entry) {
      return null;
    }
    const trains = this.clock.timetable();
    const from = trains && trains.validFrom > entry.validFrom ? trains.validFrom : entry.validFrom;
    const to = trains && trains.validTo < entry.validTo ? trains.validTo : entry.validTo;
    return {
      from,
      to,
      note:
        from === entry.validFrom && to === entry.validTo
          ? null
          : $localize`:Under the date field of a city stop's card on a phone, why it takes fewer days than the city's timetable has@@cityStop.board.dates:You can choose a date from ${formatUtcDate(from)}:from: to ${formatUtcDate(to)}:to:, the days that are also in the railway timetable: city transit and trains share one clock.`,
    };
  });

  /** Lines with trips from here that the file does not have, in words. */
  protected readonly leftOut = computed(() => {
    const state = this.ready();
    const left = state ? leftOutAt(state.prepared.feed, state.stop) : [];
    const names = (reason: string): string =>
      listInWords(
        left
          .filter((l) => l.reason === reason)
          .map((l) => lineName({ mode: l.mode, name: l.line })),
      );
    const headway = names('headway');
    const times = names('times');
    return [
      ...(headway
        ? [
            $localize`:Under a city stop's departures; LINES are lines whose timetable has no departure times@@cityStop.leftOut.headway:Trips missing here: ${headway}:lines:. For some or all of them the publisher only says how often they run, not when.`,
          ]
        : []),
      ...(times
        ? [
            $localize`:Under a city stop's departures; LINES are lines with trips whose published times are wrong@@cityStop.leftOut.times:Trips missing here: ${times}:lines:. The published times of some of them cannot be right, so we leave those out.`,
          ]
        : []),
    ];
  });

  protected readonly poles = computed(() => {
    const state = this.ready();
    if (!state) {
      return [];
    }
    const { feed } = state.prepared;
    const lines = linesByStop(feed);
    return nearbyPoles(feed, state.stop).flatMap(({ stop, metres }) => {
      const pole = feed.stops[stop];
      if (pole.id === undefined) {
        return [];
      }
      const destinations = [...new Set(lines[stop].flatMap((l) => l.destinations.slice(0, 1)))];
      return [
        {
          id: stopRef(feed.id, pole.id),
          title: stopTitle(pole),
          metres: $localize`:How far another pole of the same stop is, in metres@@cityStop.poles.metres:${formatNumber(metres)}:metres: m`,
          lines: lines[stop].map((l) => l.name).join(', '),
          towards:
            destinations.slice(0, POLE_DESTINATIONS).join(', ') +
            (destinations.length > POLE_DESTINATIONS ? ', …' : ''),
        },
      ];
    });
  });

  protected readonly sources = computed(() => {
    const id = this.ready()?.entry.sourceId;
    return this.catalog.sources(id ? [id] : []);
  });

  protected showMore(): void {
    this.count.update((n) => n + STEP);
  }

  /** A half-typed date, or one outside {@link dates}, is not taken. */
  protected onDate(value: string): void {
    const date = parseClockDate(value);
    const dates = this.dates();
    if (date && dates && date >= dates.from && date <= dates.to) {
      this.clock.pause();
      this.clock.chosenDate.set(date);
    }
  }

  protected onTime(value: string): void {
    const seconds = parseClockTime(value.replace(':', ''));
    if (seconds !== null) {
      this.clock.pause();
      this.clock.chosenSeconds.set(seconds);
    }
  }

  /** Whether the vehicle is on its way at the clock's time, else when it starts. */
  private runs({ time, starts, startsKind }: StopDeparture, wait: number): string {
    if (starts === time) {
      return $localize`:Under a departure from a city stop, the line's first stop@@cityStop.row.startsHere:starts here`;
    }
    return time - starts >= wait
      ? $localize`:Under a departure from a city stop, the vehicle has left its first stop by the timetable@@cityStop.row.underWay:under way`
      : $localize`:Under a departure from a city stop, when the vehicle leaves its first stop@@cityStop.row.starts:starts at ${kindTimeText(starts, startsKind)}:time:`;
  }
}

/** "now", "in 5 min", "in 1 h 20 min"; nothing for another day's, whose date is given. */
function waitText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 24 * 60) {
    return '';
  }
  return minutes === 0
    ? $localize`:How long until a departure, when it is this minute@@cityStop.row.now:now`
    : $localize`:How long until a departure; DURATION is "5 min" or "1 h 20 min"@@cityStop.row.in:in ${durationText(minutes * 60)}:duration:`;
}

function daysBetween(from: string, to: string): number {
  let days = 0;
  for (let date = from; date < to && days < BOARD_DAYS; date = addDays(date, 1)) {
    days++;
  }
  return days;
}
