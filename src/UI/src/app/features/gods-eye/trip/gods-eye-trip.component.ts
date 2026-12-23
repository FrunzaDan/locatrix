import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { formatNumber, formatUtcDate } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { PlaceNames } from '../../../shared/geography/place-names';
import { SearchEntry, searchEntry } from '../../../shared/indicators/search';
import { MapMarkerComponent } from '../../../shared/map/map-marker/map-marker.component';
import { MIN_CHANGE_SECONDS } from '../../../shared/timetable/connection-scan';
import { clockText } from '../../../shared/timetable/timetable-days';
import { TrainTrip, TRIP_HOURS } from '../../../shared/timetable/train-trips';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { ClockFieldsComponent } from '../station/clock-fields/clock-fields.component';
import { durationText, shownSeconds, trainLabel } from '../station/station-map';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeTrip, NEAREST_DAYS } from './gods-eye-trip.service';
import { NEAR_STATION_METRES } from './near-stations';
import { CHANGE_COLOR, CHANGE_ICON } from './trip-map';
import { TripRidesComponent } from './trip-rides/trip-rides.component';
import {
  StationChoice,
  TripStationFieldComponent,
} from './trip-station-field/trip-station-field.component';

/**
 * The card of a trip by train between two stations (ADR-0115): the two stations, the page's clock, the next trips by
 * the published timetable, the trains of the one opened, and what the list counts on.
 */
@Component({
  selector: 'lx-gods-eye-trip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ClockFieldsComponent,
    IconComponent,
    MapMarkerComponent,
    MatButton,
    MatButtonToggleModule,
    MatIconButton,
    SourceAttributionComponent,
    TripRidesComponent,
    TripStationFieldComponent,
    ViewStateComponent,
  ],
  templateUrl: './gods-eye-trip.component.html',
  styleUrl: './gods-eye-trip.component.scss',
})
export class GodsEyeTripComponent {
  protected readonly trip = inject(GodsEyeTrip);
  protected readonly clock = inject(TimetableClock);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);

  readonly closed = output();

  protected readonly changeMinutes = MIN_CHANGE_SECONDS / 60;
  protected readonly hours = TRIP_HOURS;
  protected readonly changeColor = CHANGE_COLOR;
  protected readonly changeIcon = CHANGE_ICON;

  /** Every station by name and by its place's; of two that match as well, the one with more trains comes first. */
  protected readonly entries = computed<readonly SearchEntry<StationChoice>[]>(() => {
    const t = this.clock.timetable();
    const calls = new Map<string, number>();
    for (const { station } of t?.trains.flatMap((train) => train.stops) ?? []) {
      calls.set(station, (calls.get(station) ?? 0) + 1);
    }
    return (t?.stations ?? []).map(({ code, name, placeId }) => {
      const parent = this.geography.entity(placeId ?? '')?.parentId;
      const county = parent && this.geography.name(parent);
      const place = placeId ? (this.placeNames.known(placeId) ?? '') : '';
      return searchEntry(
        { code, name, place: county && !place.endsWith(county) ? `${place}, ${county}` : place },
        name,
        [name.replace(/[^\p{L}\p{N}]+/gu, ' '), ...(place ? [place] : [])],
        county ? [county] : [],
        -(calls.get(code) ?? 0),
      );
    });
  });

  protected readonly time = computed(() => clockText(this.trip.time()?.seconds ?? 0));

  protected readonly rows = computed(() => {
    const asked = this.trip.time()?.date;
    return this.trip.trips().map((trip) => {
      const [leavesOn, arrivesOn] = [trip.departs, trip.arrives].map((s) => this.trip.dateOf(s));
      return {
        key: `${leavesOn}|${trip.departs}|${trip.arrives}|${trip.rides.length}`,
        trip,
        open: trip === this.trip.chosen(),
        departs: clockText(trip.departs),
        arrives: clockText(trip.arrives),
        summary: `${durationText(shownSeconds(trip.departs, trip.arrives))} · ${changesText(trip.rides.length - 1)}`,
        detail: [
          ...(leavesOn === asked
            ? []
            : [
                $localize`:Beside a trip that leaves on another day than the one asked about@@trainTrip.list.leavesOn:leaves on ${formatUtcDate(leavesOn)}:date:`,
              ]),
          ...(arrivesOn === leavesOn
            ? []
            : [
                $localize`:Beside a trip that arrives on another day than it leaves@@trainTrip.list.arrivesOn:arrives on ${formatUtcDate(arrivesOn)}:date:`,
              ]),
          // A train's category and number stay on one line.
          trip.rides.map((r) => trainLabel(r.train).replaceAll(' ', '\u00a0')).join(', '),
        ].join(' · '),
      };
    });
  });

  protected readonly nearMetres = formatNumber(NEAR_STATION_METRES);
  /** The stations close to the two chosen, each with a button that takes its place. */
  protected readonly near = computed(() =>
    (['from', 'to'] as const).flatMap((end) => {
      const own = this.trip[end]();
      return own
        ? this.trip.near()[end].map(({ station, metres }) => ({
            key: `${end}|${station.code}`,
            end,
            code: station.code,
            text: $localize`:Another station close to the one chosen for a trip; the distance is rounded to 10 m@@trainTrip.near.text:${station.name}:near: is about ${formatNumber(Math.max(10, Math.round(metres / 10) * 10))}:metres: m from ${own.name}:station:, in a straight line.`,
            action:
              end === 'from'
                ? $localize`:Button that makes a trip leave from the station close by@@trainTrip.near.from:Leave from ${station.name}:near:`
                : $localize`:Button that makes a trip go to the station close by@@trainTrip.near.to:Go to ${station.name}:near:`,
          }))
        : [];
    }),
  );

  protected readonly hasChange = computed(() => (this.trip.chosen()?.rides.length ?? 0) > 1);

  /** The result in one line, read out when it changes. */
  protected readonly status = computed(() => {
    const [from, to, time] = [this.trip.from(), this.trip.to(), this.trip.time()];
    if (!from || !to) {
      return $localize`:The trip planner before both stations are chosen@@trainTrip.status.choose:Choose the station you leave from and the one you go to.`;
    }
    const search = this.trip.search();
    if (!search || !time) {
      return from === to
        ? $localize`:The trip planner when a link has the same station twice@@trainTrip.status.same:Choose two different stations.`
        : '';
    }
    const noMore = this.trip.noMore();
    if (noMore) {
      return noMore === 'earlier'
        ? $localize`:The reader asked for earlier trips and there are none; a number of hours@@trainTrip.status.noEarlier:The timetable has no trip in the ${TRIP_HOURS}:hours: hours before these.`
        : $localize`:The reader asked for later trips and there are none; a number of hours@@trainTrip.status.noLater:The timetable has no trip in the ${TRIP_HOURS}:hours: hours after these.`;
    }
    const [at, on] = [this.time(), formatUtcDate(time.date)];
    if (search.trips.length > 0) {
      return this.trip.by() === 'departure'
        ? $localize`:Over the list of trips by train; a time and a date@@trainTrip.status.leaving:Next trips that leave from ${at}:time: on ${on}:date:.`
        : $localize`:Over the list of trips by train; a time and a date@@trainTrip.status.arriving:Last trips that arrive by ${at}:time: on ${on}:date:.`;
    }
    return this.trip.by() === 'departure'
      ? $localize`:No trip by train; a number of hours, a time and a date@@trainTrip.status.noneAfter:The timetable has no trip that leaves in the ${TRIP_HOURS}:hours: hours after ${at}:time: on ${on}:date:.`
      : $localize`:No trip by train; a number of hours, a time and a date@@trainTrip.status.noneBefore:The timetable has no trip that arrives in the ${TRIP_HOURS}:hours: hours before ${at}:time: on ${on}:date:.`;
  });

  /** Which parts of the line on the map are the railway, and the stations that are not on the map. */
  protected readonly lineText = computed(() => {
    const drawing = this.trip.drawing();
    if (!drawing) {
      return '';
    }
    const tracks = drawing.tracks.features.length > 0;
    const straight = drawing.straight.features.length > 0;
    const line = tracks
      ? straight
        ? $localize`:Under an opened trip, how its line is drawn on the map@@trainTrip.map.someTrack:On the map the trip runs along the railway line, as mapped in OpenStreetMap. The dashed parts are straight lines between stops, where the track is not known.`
        : $localize`:Under an opened trip, how its line is drawn on the map@@trainTrip.map.allTrack:On the map the trip runs along the railway line, as mapped in OpenStreetMap.`
      : straight
        ? $localize`:Under an opened trip, how its line is drawn on the map@@trainTrip.map.noTrack:On the map the dashed lines are straight, from stop to stop: they are not the track.`
        : $localize`:Under an opened trip whose stations have no known position@@trainTrip.map.nothing:The trip cannot be drawn: the positions of its stations are not known.`;
    return drawing.unplaced.length > 0 && (tracks || straight)
      ? `${line} ${$localize`:Under an opened trip; names of stations, separated by commas@@trainTrip.map.unplaced:Not on the map, because their position is not known: ${drawing.unplaced.join(', ')}:stations:.`}`
      : line;
  });

  protected readonly validity = computed(() => {
    const t = this.clock.timetable();
    return t
      ? $localize`:Note near the first and last days of the timetable; the days it is valid@@trainTrip.list.validity:The timetable covers ${formatUtcDate(t.validFrom)}:from: – ${formatUtcDate(t.validTo)}:to:. Trains that start before or after are missing here.`
      : '';
  });

  /** Neither the hours asked about nor the days looked at after (arriving by: before) them have a trip. */
  protected noneNearText(): string {
    return this.trip.by() === 'departure'
      ? $localize`:No trip by train in the hours asked about nor later; a number of days@@trainTrip.list.noneNext:There is none in the ${NEAREST_DAYS}:days: days after that either.`
      : $localize`:No trip by train in the hours asked about nor earlier; a number of days@@trainTrip.list.nonePrevious:There is none in the ${NEAREST_DAYS}:days: days before that either.`;
  }

  protected nearestText(trip: TrainTrip): string {
    return this.trip.by() === 'departure'
      ? $localize`:Button that goes to the next trip when the hours asked about have none; a date and a time@@trainTrip.list.next:Next trip: ${formatUtcDate(this.trip.dateOf(trip.departs))}:date:, ${clockText(trip.departs)}:time:`
      : $localize`:Button that goes to the trip before when the hours asked about have none; a date and a time of arrival@@trainTrip.list.previous:Trip before: arrives on ${formatUtcDate(this.trip.dateOf(trip.arrives))}:date:, ${clockText(trip.arrives)}:time:`;
  }

  protected close(): void {
    this.trip.leave();
    this.closed.emit();
  }
}

/** "Direct", "1 change", "2 changes". */
function changesText(changes: number): string {
  if (changes === 0) {
    return $localize`:A trip with one train@@trainTrip.changes.none:direct`;
  }
  const n = formatNumber(changes);
  switch (pluralCategory(changes)) {
    case 'one':
      return $localize`:How many times the trains of a trip change, plural form "one"@@trainTrip.changes.one:${n}:count: change`;
    case 'few':
      return $localize`:How many times the trains of a trip change, plural form "few" (Romanian 2–19; unused in English)@@trainTrip.changes.few:${n}:count: changes`;
    default:
      return $localize`:How many times the trains of a trip change, plural form "other" (Romanian 20+, with "de")@@trainTrip.changes.other:${n}:count: changes`;
  }
}
