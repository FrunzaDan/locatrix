import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { formatNumber, formatUtcDate } from '../../../../core/i18n/format';
import { DAY_START, DayDeparture, stationDay } from '../../../../shared/timetable/station-day';
import { clockText, DAY_SECONDS } from '../../../../shared/timetable/timetable-days';
import { TimetableClock } from '../../timetable/timetable-clock.service';
import { GodsEyeStation } from '../gods-eye-station.service';
import { durationText, shownSeconds, trainLabel } from '../station-map';

/**
 * The selected station's day at the clock's date and time (ADR-0115): its first and last train, which a press follows, how many
 * leave and the longest time without one.
 */
@Component({
  selector: 'lx-station-day',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (day(); as d) {
      @if (d.first && d.last) {
        <dl data-testid="station-day">
          @for (end of ends(); track end.label) {
            <div>
              <dt>{{ end.label }}</dt>
              &ngsp;
              <dd>
                <button type="button" (click)="follow(end.departure)">
                  <b class="lx-num">{{ end.time }}</b> {{ end.train }}
                </button>
              </dd>
            </div>
          }
          <div>
            <dt i18n="How many trains leave a station in a day@@stationDay.day.count">
              Departures
            </dt>
            <dd>
              <b class="lx-num">{{ count() }}</b>
            </dd>
          </div>
          <div>
            <dt
              i18n="
                The longest time between two departures of a station in a day@@stationDay.day.gap"
            >
              Longest time without a departure
            </dt>
            <dd>
              @if (gap(); as g) {
                <b>{{ g.takes }}</b>, {{ g.from }}–{{ g.to }}
              } @else {
                <ng-container
                  i18n="Instead of the longest gap when only one train leaves@@stationDay.day.noGap"
                  >only one train leaves</ng-container
                >
              }
            </dd>
          </div>
        </dl>
      } @else {
        <p data-testid="station-day-none">
          <ng-container i18n="No train leaves a station in the day@@stationDay.day.none"
            >No train leaves from here on this day.</ng-container
          >&ngsp;
          @if (d.nextDate; as next) {
            <button type="button" class="next" (click)="goTo(next)">
              {{ nextText(next) }}
            </button>
          } @else {
            <ng-container
              i18n="No train leaves a station until the timetable ends@@stationDay.day.noneLeft"
              >The timetable has none after it either.</ng-container
            >
          }
        </p>
      }
      <p class="lx-muted">
        <ng-container
          i18n="
            What a station's day counts; an hour such as 03:00, twice the same@@stationDay.day.rules"
          >Trains that leave from {{ dayStart }} to {{ dayStart }} the next day, by the timetable,
          not live. Buses that replace trains are not counted.</ng-container
        >
        @if (d.doubled) {
          &ngsp;<ng-container
            i18n="Some trains have two numbers in the timetable@@stationDay.day.doubled"
            >Some trains have two numbers (same times, same next stop): each number
            counts.</ng-container
          >
        }
        @if (d.outsideValidity) {
          &ngsp;<ng-container
            i18n="
              A station's day at the first or last day of the timetable@@stationDay.day.validity"
            >The timetable begins or ends on this day: some trains may be missing.</ng-container
          >
        }
      </p>
    }
  `,
  styleUrl: './station-day.component.scss',
})
export class StationDayComponent {
  protected readonly state = inject(GodsEyeStation);
  protected readonly clock = inject(TimetableClock);

  protected readonly dayStart = clockText(DAY_START);

  protected readonly day = computed(() => {
    const t = this.clock.timetable();
    const code = this.state.station()?.code;
    const date = this.state.dayDate();
    return t && code !== undefined && date ? stationDay(t, code, date) : null;
  });

  protected readonly count = computed(() => formatNumber(this.day()?.departures ?? null));

  protected readonly ends = computed(() => {
    const day = this.day();
    const FIRST = $localize`:The first train that leaves a station in a day@@stationDay.day.first:First train`;
    const LAST = $localize`:The last train that leaves a station in a day@@stationDay.day.last:Last train`;
    return [
      { label: FIRST, departure: day?.first },
      { label: LAST, departure: day?.last },
    ].flatMap(({ label, departure }) =>
      departure
        ? [
            {
              label,
              departure,
              time: dayTime(departure.time),
              train: `${trainLabel(departure.train)} → ${departure.destination.name}`,
            },
          ]
        : [],
    );
  });

  protected readonly gap = computed(() => {
    const gap = this.day()?.gap;
    return gap
      ? {
          takes: durationText(shownSeconds(gap.from, gap.to)),
          from: dayTime(gap.from),
          to: dayTime(gap.to),
        }
      : null;
  });

  protected nextText(date: string): string {
    return $localize`:Button that moves the clock to the next day a train leaves a station@@stationDay.day.next:Next day with a train: ${formatUtcDate(date)}:date:`;
  }

  /** The clock on a day with a train: from the hour it starts, as before that the day before would show. */
  protected goTo(date: string): void {
    this.clock.pause();
    if (this.clock.seconds() < DAY_START) {
      this.clock.chosenSeconds.set(DAY_START);
    }
    this.clock.chosenDate.set(date);
  }

  /** Follows the train from the moment it leaves this station. */
  protected follow({ train, serviceDate, time }: DayDeparture): void {
    const daysBefore = (Date.parse(this.day()!.date) - Date.parse(serviceDate)) / 1000;
    this.state.followTrain(train, serviceDate, time + daysBefore);
  }
}

/** "23:50", or "00:20 (next day)" after midnight. */
function dayTime(seconds: number): string {
  const time = clockText(seconds);
  return seconds < DAY_SECONDS
    ? time
    : $localize`:A time after midnight in a station's day@@stationDay.day.nextDay:${time}:time: (next day)`;
}
