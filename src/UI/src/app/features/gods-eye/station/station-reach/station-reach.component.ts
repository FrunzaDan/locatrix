import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { formatNumber, formatUtcDate } from '../../../../core/i18n/format';
import { KindLegendComponent } from '../../../../shared/map/kind-legend/kind-legend.component';
import { MapMarkerComponent } from '../../../../shared/map/map-marker/map-marker.component';
import { clockText } from '../../../../shared/timetable/timetable-days';
import {
  MIN_CHANGE_SECONDS,
  REACH_HOURS,
  ReachRide,
} from '../../../../shared/timetable/train-reach';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { TimetableClock } from '../../timetable/timetable-clock.service';
import { GodsEyeStation } from '../gods-eye-station.service';
import { durationText, onMap, REACH_COLORS, trainLabel, trainsText } from '../station-map';

/** Stations listed before "Show all". */
const FIRST_STATIONS = 10;

/**
 * Where scheduled trains go from the selected station within three hours (ADR-0113): on request, the stations on the
 * map by the hours they take, the legend that filters them, the list, and the way to a station chosen in either.
 */
@Component({
  selector: 'lx-station-reach',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, KindLegendComponent, MapMarkerComponent, MatButton, MatIconButton],
  templateUrl: './station-reach.component.html',
  styleUrl: './station-reach.component.scss',
})
export class StationReachComponent {
  protected readonly state = inject(GodsEyeStation);
  protected readonly clock = inject(TimetableClock);

  protected readonly changeMinutes = MIN_CHANGE_SECONDS / 60;
  protected readonly maxHours = REACH_HOURS[REACH_HOURS.length - 1];
  protected readonly since = computed(() =>
    clockText(this.state.reach()?.seconds ?? this.state.minute()),
  );
  protected readonly hiddenHours = this.state.hiddenHours;

  protected readonly kinds = computed(() => {
    const reached = this.state.reach()?.reached ?? [];
    return REACH_HOURS.map((h) => ({
      value: String(h),
      label: `${hoursLabel(h)} (${formatNumber(reached.filter((r) => r.hours === h).length)})`,
      color: REACH_COLORS[String(h)],
      icon: 'train' as const,
    }));
  });

  /** The stations left by the legend, earliest first. */
  private readonly listed = computed(() =>
    (this.state.reach()?.reached ?? []).filter(
      (r) => !this.hiddenHours().includes(String(r.hours)),
    ),
  );
  /** Every station; the list starts short again with another start or time. */
  protected readonly showAll = linkedSignal({
    source: () => this.state.reach()?.from.code,
    computation: () => false,
  });
  protected readonly hiddenRows = computed(() =>
    this.showAll() ? 0 : Math.max(0, this.listed().length - FIRST_STATIONS),
  );
  protected readonly rows = computed(() =>
    this.listed()
      .slice(0, this.showAll() ? undefined : FIRST_STATIONS)
      .map((r) => ({
        code: r.station.code,
        name: r.station.name,
        color: REACH_COLORS[String(r.hours)],
        arrives: clockText(r.arrives),
        detail: [
          durationText(r.takes),
          trainsText(r.rides),
          ...(onMap(r)
            ? []
            : [
                $localize`:Beside a station reached by train whose position is not known@@station.reach.noPosition:not on the map`,
              ]),
        ].join(' · '),
      })),
  );
  protected readonly unplaced = computed(
    () => (this.state.reach()?.reached ?? []).filter((r) => !onMap(r)).length,
  );
  protected readonly suspect = computed(() =>
    (this.state.reach()?.reached ?? []).some((r) => r.station.positionSuspect),
  );

  /** The result in one line, read out when it changes. */
  protected readonly summary = computed(() => {
    const reach = this.state.reach();
    if (!reach) {
      return '';
    }
    const n = formatNumber(reach.reached.length);
    return reach.reached.length === 0
      ? $localize`:Result of the reach by train; hours is a number@@station.reach.none:No station can be reached within ${this.maxHours}:hours: hours from ${this.since()}:time: with the timetable's trains.`
      : $localize`:Result of the reach by train; hours and count are numbers@@station.reach.count:Stations reached within ${this.maxHours}:hours: hours from ${this.since()}:time: on ${formatUtcDate(reach.date)}:date:: ${n}:count:`;
  });

  protected readonly way = computed(() => {
    const way = this.state.way();
    return way
      ? way.rides.map((ride, i) => ({
          ride,
          departs: clockText(ride.departs),
          arrives: clockText(ride.arrives),
          train: trainLabel(ride.train),
          change: i > 0 ? this.changeText(way.rides[i - 1], ride) : null,
        }))
      : [];
  });
  /** What stands under the way's heading when there is none. */
  protected readonly wayAsked = computed(() => {
    const code = this.state.wayTo();
    return code !== null ? { code, name: this.state.wayStation()?.name ?? code } : null;
  });

  protected toggle(): void {
    this.state.reachOn.update((on) => !on);
  }

  protected setShown({ value, shown }: { readonly value: string; readonly shown: boolean }): void {
    this.hiddenHours.update((all) =>
      shown ? all.filter((v) => v !== value) : [...all.filter((v) => v !== value), value],
    );
  }

  protected showOnly(value: string): void {
    this.hiddenHours.set(REACH_HOURS.map(String).filter((v) => v !== value));
  }

  private changeText(before: ReachRide, next: ReachRide): string {
    return $localize`:Between two trains of a way; wait is a duration such as 12 min@@station.reach.change:Change at ${next.from.name}:station:, ${durationText(next.departs - before.arrives)}:wait: between trains`;
  }
}

/** "Within 1 hour", "1 to 2 hours", "2 to 3 hours". */
function hoursLabel(hours: number): string {
  return hours === 1
    ? $localize`:Legend of the reach by train, the nearest stations@@station.reach.firstHour:Within 1 hour`
    : $localize`:Legend of the reach by train; from and to are numbers of hours@@station.reach.hours:${hours - 1}:from: to ${hours}:to: hours`;
}
