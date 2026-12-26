import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { formatNumber, formatUtcDate, formatValue, unitLabel } from '../../../../core/i18n/format';
import { cachedFormatter, formatLocale } from '../../../../core/i18n/locale';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { valueOf } from '../../../../core/stores/resource-value';
import { GeoEntity } from '../../../../interfaces/geography';
import { ValueFlag, valueFlag } from '../../../../shared/analytics/flags';
import { ObservationStore } from '../../../../shared/analytics/observation-store.service';
import { joinPlaceNames, PlaceNames } from '../../../../shared/geography/place-names';
import { clockText, zonedNow } from '../../../../shared/timetable/timetable-days';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { ValueFlagComponent } from '../../../../shared/ui/value-flag/value-flag.component';
import { ViewStateComponent } from '../../../../shared/ui/view-state/view-state.component';
import { placeLink, trainTripLink } from '../../../../shared/url/app-links';
import {
  Direction,
  Ride,
  TrainPlan,
  trainPlan,
  TrainSettings,
  usualWorkday,
} from './train-to-work';

/** Trains shown in a cell before "Show all trains". */
const FIRST_TRAINS = 6;

/** "Wednesday, 23 December 2026". */
const longDays = cachedFormatter(
  (locale) =>
    new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
);

/** A cell of the table: its trains, with their stations once when all of them use the same two. */
interface Cell {
  readonly way: 'there' | 'back';
  readonly stations: string | null;
  readonly rides: readonly { departs: string; arrives: string; stations: string | null }[];
  readonly hidden: number;
}

/**
 * The trains of one day between the place and up to five places with clearly more jobs ("By train to work"). Loads the
 * country's timetable and the jobs figure's values; the reader can choose another day of the timetable.
 */
@Component({
  selector: 'lx-train-times',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    MatButton,
    RouterLink,
    SourceChipComponent,
    ValueFlagComponent,
    ViewStateComponent,
  ],
  templateUrl: './train-times.component.html',
  styleUrl: './train-times.component.scss',
})
export class TrainTimesComponent {
  readonly place = input.required<GeoEntity>();
  readonly settings = input.required<TrainSettings>();

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly observations = inject(ObservationStore);
  private readonly placeNames = inject(PlaceNames);

  private readonly now = new Date();
  /** The day the reader chose; null = the usual working day the view starts with. */
  private readonly chosen = signal<string | null>(null);
  /** Every train of the day; another place starts with the first few. The day stays: it is written in its field. */
  protected readonly showAll = linkedSignal({
    source: () => this.place().id,
    computation: () => false,
  });

  private readonly jobsDataset = computed(() =>
    this.catalog.dataset(this.settings().jobs.datasetId),
  );
  private readonly jobsIndicator = computed(() =>
    this.jobsDataset()?.indicators.find((i) => i.id === this.settings().jobs.indicatorId),
  );
  private readonly decimals = computed(() => this.jobsIndicator()?.decimals ?? 0);
  protected readonly unit = computed(() => unitLabel(this.jobsIndicator()?.unit ?? ''));
  protected readonly jobsPeriod = computed(() => this.jobsDataset()?.periods.at(-1) ?? '');

  protected readonly files = rxResource({
    params: () => {
      const country = this.catalog.country()?.code;
      const dataset = this.jobsDataset()?.id;
      return country && dataset ? { country, dataset, period: this.jobsPeriod() } : undefined;
    },
    stream: ({ params }) =>
      forkJoin({
        timetable: this.dataSource.timetable(params.country),
        jobs: this.observations.years(params.dataset, [params.period]),
      }),
  });
  protected readonly timetable = computed(() => valueOf(this.files)?.timetable);

  /** The published value and its flag; a coverage gap is no measurement, so it counts as missing. */
  private jobsAt(placeId: string): { value: number; flag: ValueFlag | null } | null {
    const index = valueOf(this.files)?.jobs;
    const { indicatorId } = this.settings().jobs;
    const value = index?.value(indicatorId, placeId, this.jobsPeriod());
    const flag = valueFlag(
      this.jobsDataset(),
      index?.flag(indicatorId, placeId, this.jobsPeriod()),
    );
    return value === undefined || flag?.coverageGap ? null : { value, flag };
  }

  private readonly today = computed(() => {
    const t = this.timetable();
    return t ? zonedNow(this.now, t.timeZone).date : '';
  });
  protected readonly todayOutside = computed(() => {
    const t = this.timetable();
    return !!t && (this.today() < t.validFrom || this.today() > t.validTo);
  });
  private readonly firstDay = computed(() => {
    const t = this.timetable();
    return t ? usualWorkday(t, this.today()) : '';
  });
  protected readonly day = computed(() => this.chosen() ?? this.firstDay());
  protected readonly dayText = computed(() =>
    this.day() ? longDays(formatLocale(), undefined).format(new Date(this.day())) : '',
  );

  protected readonly plan = computed<TrainPlan | null>(() => {
    const t = this.timetable();
    return t
      ? trainPlan(t, this.place().id, this.day(), this.settings(), (id) => this.jobsAt(id)?.value)
      : null;
  });
  /** The first morning ride on the map: its stations, the day of the table, the minute it leaves. */
  private tripOf(ride: Ride | undefined) {
    return ride
      ? trainTripLink(
          ride.from.code,
          ride.to.code,
          this.day(),
          clockText(ride.departs).replace(':', ''),
        )
      : null;
  }

  protected readonly rows = computed(() =>
    (this.plan()?.destinations ?? []).map((d) => ({
      id: d.placeId,
      name: this.placeNames.name(d.placeId),
      link: placeLink(d.placeId).commands,
      trip: this.tripOf(d.there[0]),
      jobs: this.jobsText(d.jobs),
      flag: this.jobsAt(d.placeId)?.flag ?? null,
      cells: [this.cell('there', d.there), this.cell('back', d.back)],
    })),
  );
  protected readonly anyHidden = computed(() =>
    (this.plan()?.destinations ?? []).some(
      (d) => Math.max(d.there.length, d.back.length) > FIRST_TRAINS,
    ),
  );
  protected readonly noTrainBack = computed(() =>
    joinPlaceNames((this.plan()?.noTrainBack ?? []).map((id) => this.placeNames.name(id))),
  );

  protected readonly here = computed(() => {
    const own = this.jobsAt(this.place().id);
    return own ? { text: formatNumber(own.value, this.decimals()), flag: own.flag } : null;
  });
  private readonly stationsHere = computed(
    () => this.timetable()?.stations.filter((s) => s.placeId === this.place().id) ?? [],
  );
  protected readonly stationNames = computed(() =>
    this.stationsHere()
      .map((s) => s.name)
      .join(', '),
  );
  /** Stations here or in the table whose position, and so whose locality, may be wrong. */
  protected readonly unsure = computed(() => {
    const shown = (this.plan()?.destinations ?? []).flatMap((d) =>
      [...d.there, ...d.back].flatMap((r) => [r.from, r.to]),
    );
    const names = [...this.stationsHere(), ...shown]
      .filter((s) => s.positionSuspect)
      .map((s) => s.name);
    return [...new Set(names)].join(', ');
  });

  protected readonly thereHours = computed(() => hours(this.settings().there));
  protected readonly backHours = computed(() => hours(this.settings().back));
  protected readonly longestRide = computed(
    () => Math.max(this.settings().there.maxRide, this.settings().back.maxRide) / 60,
  );
  protected readonly enough = computed(() => formatNumber(this.settings().enough));
  protected readonly more = computed(() => formatNumber(this.settings().more, this.decimals()));

  private readonly view = computed(() => this.content.view('train-to-work'));
  protected readonly notes = computed(() =>
    (this.view()?.figures ?? []).map((f) => f.text('note')).filter((note) => !!note),
  );
  protected readonly validity = computed(() => {
    const t = this.timetable();
    return t ? { from: formatUtcDate(t.validFrom), to: formatUtcDate(t.validTo) } : null;
  });
  /** The dataset of the view's first figure is made from the same timetables. */
  protected readonly timetableDataset = computed(() =>
    this.catalog.dataset(this.view()?.figures[0]?.refs[0].datasetId ?? ''),
  );
  protected readonly readOn = computed(() =>
    formatUtcDate((this.timetableDataset()?.provenance.retrievedAt ?? '').slice(0, 10)),
  );
  protected readonly operators = computed(() =>
    (this.timetable()?.operators ?? []).map((o) => o.name).join(', '),
  );
  protected readonly timetableSources = computed(() =>
    this.catalog.sources(this.timetable()?.credits?.sources.map((s) => s.id) ?? []),
  );
  protected readonly jobsSources = computed(() =>
    this.catalog.sources(this.jobsDataset()?.sourceIds ?? []),
  );

  /** A day outside the timetable (also a year half typed) is not taken. */
  protected onDay(value: string): void {
    const t = this.timetable();
    if (t && (value === '' || (t.validFrom <= value && value <= t.validTo))) {
      this.chosen.set(value || null);
    }
  }

  private jobsText(value: number): string {
    return formatValue(value, this.jobsIndicator()?.unit ?? '', this.decimals());
  }

  private cell(way: 'there' | 'back', all: readonly Ride[]): Cell {
    const names = all.map((r) => `${r.from.name} → ${r.to.name}`);
    const same = names.every((n) => n === names[0]);
    const rides = this.showAll() ? all : all.slice(0, FIRST_TRAINS);
    return {
      way,
      stations: same ? names[0] : null,
      rides: rides.map((r, i) => ({
        departs: clockText(r.departs),
        arrives: clockText(r.arrives),
        stations: same ? null : names[i],
      })),
      hidden: all.length - rides.length,
    };
  }
}

function hours({ from, to }: Direction): { from: string; to: string } {
  return { from: clockText(from), to: clockText(to) };
}
