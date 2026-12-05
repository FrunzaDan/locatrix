import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { CatalogStore } from '../../services/catalog-store.service';
import { TimetableClock } from '../../services/timetable-clock.service';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { formatUtcDate } from '../../utils/format';
import { clockText, nextDepartures, stationsOfPlace } from '../../utils/timetable-clock';

/**
 * "Next scheduled departures (timetable)" in the place dossier (ADR-0051): the next three trains the published
 * timetable schedules to leave the place's stations, on the clock's date from its time (today and now unless the
 * scheduled trains clock is set): train, destination and time. Nothing for a place without a station. Scheduled,
 * never live: no delay, no "on time".
 */
@Component({
  selector: 'lx-timetable-departures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SourceAttributionComponent],
  template: `
    @if (stations().size > 0) {
      <section class="departures" aria-labelledby="timetable-departures-title">
        <h3
          id="timetable-departures-title"
          i18n="Heading of the next departures in the place details@@timetable.departures.heading"
        >
          Next scheduled departures (timetable)
        </h3>
        <p class="lx-muted">{{ when() }}</p>
        @if (departures().length > 0) {
          <ul data-testid="timetable-departures">
            @for (d of departures(); track $index) {
              <li>
                <span class="time">{{ d.time }}</span> {{ d.train }} → {{ d.destination }}
                @if (d.station) {
                  <span class="lx-muted">({{ d.station }})</span>
                }
              </li>
            }
          </ul>
        } @else {
          <p
            class="lx-muted"
            i18n="No more scheduled departures on the date@@timetable.departures.none"
          >
            No more scheduled departures on this date.
          </p>
        }
        <lx-source-attribution class="lx-muted" [sources]="sources()" />
      </section>
    }
  `,
  styles: `
    .departures {
      margin: 8px 0;
    }
    h3 {
      margin: 0 0 4px;
      font-size: 14px;
    }
    p {
      margin: 0 0 4px;
      font-size: 12px;
    }
    ul {
      list-style: none;
      margin: 0 0 4px;
      padding: 0;
    }
    li {
      font-size: 13px;
    }
    .time {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }
  `,
})
export class TimetableDeparturesComponent {
  /** The place shown in the dossier. */
  readonly placeId = input.required<string>();

  private readonly clock = inject(TimetableClock);
  private readonly catalog = inject(CatalogStore);

  constructor() {
    // The file loads on the first dossier of a country that publishes one; places without a station show nothing.
    effect(() => {
      if (this.clock.available()) {
        this.clock.want();
      }
    });
  }

  protected readonly stations = computed(() => {
    const t = this.clock.timetable();
    return t ? stationsOfPlace(t, this.placeId()) : new Set<string>();
  });

  protected readonly departures = computed(() => {
    const t = this.clock.timetable();
    const date = this.clock.date();
    const codes = this.stations();
    if (!t || !date || codes.size === 0) {
      return [];
    }
    return nextDepartures(t, codes, date, this.clock.seconds()).map((d) => ({
      time: clockText(d.time),
      train: `${d.train.category} ${d.train.number}`,
      destination: d.destination.name,
      station: codes.size > 1 ? d.station.name : null,
    }));
  });

  protected readonly when = computed(
    () =>
      $localize`:Under the next departures; date and time they start from@@timetable.departures.when:Scheduled (timetable) on ${formatUtcDate(this.clock.date() ?? '')}:date: from ${this.clock.timeText()}:time:, not live.`,
  );

  protected readonly sources = computed(() =>
    this.catalog.sources(this.clock.timetable()?.credits?.sources.map((s) => s.id) ?? []),
  );
}
