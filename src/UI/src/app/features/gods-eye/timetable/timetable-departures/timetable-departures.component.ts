import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { TimetableClock } from '../timetable-clock.service';
import { ViewStateComponent } from '../../../../shared/ui/view-state/view-state.component';
import { SourceAttributionComponent } from '../../../../shared/ui/source-attribution/source-attribution.component';
import { formatUtcDate } from '../../../../core/i18n/format';
import { clockText, nextDeparturesAcrossDays, stationsOfPlace } from '../timetable-clock';

/**
 * "Next scheduled departures (timetable)" in the place dossier (ADR-0051): the next three trains the published
 * timetable schedules to leave the place's stations, on the clock's date from its time (today and now unless the
 * scheduled trains clock is set): train, destination and time; after the day's last train, the next days' first ones
 * with their date. Behind a "Show departures" button (wave 17): the timetable file is not fetched before it, unless the
 * trains overlay already loaded it. Scheduled, never live: no delay, no "on time".
 */
@Component({
  selector: 'lx-timetable-departures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, SourceAttributionComponent, ViewStateComponent],
  template: `
    @if (clock.available()) {
      <section class="departures" aria-labelledby="timetable-departures-title">
        <h3
          id="timetable-departures-title"
          i18n="Heading of the next departures in the place details@@timetable.departures.heading"
        >
          Next scheduled departures (timetable)
        </h3>
        @if (!visible()) {
          <p class="lx-muted" id="timetable-departures-hint">
            <ng-container
              i18n="
                Said before the departures button: it loads the timetable, and a place without a
                railway station has none@@placeFix.departures.hint"
              >Loads the timetable (about 0.3 MB). Only places with a railway station have
              departures.</ng-container
            >
          </p>
          <button
            aria-describedby="timetable-departures-hint"
            matButton
            type="button"
            data-testid="timetable-show-departures"
            (click)="show()"
          >
            <ng-container
              i18n="
                Button in the place details that loads the timetable and lists the next
                departures@@timetable.departures.show"
              >Show departures</ng-container
            >
          </button>
        } @else if (clock.loading()) {
          <lx-view-state
            kind="loading"
            message="Loading the timetable…"
            i18n-message="Shown while the timetable file loads@@timetable.panel.loading"
          />
        } @else if (clock.failed()) {
          <p class="lx-muted" role="alert">
            <ng-container i18n="The timetable file failed to load@@timetable.panel.failed"
              >The timetable could not be loaded.</ng-container
            >
          </p>
        } @else if (stations().size === 0) {
          <p
            class="lx-muted"
            data-testid="timetable-no-station"
            i18n="A place with no station in the timetable@@timetable.departures.noStation"
          >
            No station of this place is in the timetable.
          </p>
          <p
            class="lx-muted"
            i18n="
              Said after a place without a station in the
              timetable@@placeFix.departures.noStationWhy"
          >
            This place has no railway station with scheduled passenger trains, so no train leaves
            from here.
          </p>
        } @else {
          <p class="lx-muted">{{ when() }}</p>
          @if (departures().length > 0) {
            <ul data-testid="timetable-departures">
              @for (d of departures(); track $index) {
                <li>
                  <span class="time">{{ d.time }}</span> {{ d.train }} → {{ d.destination }}
                  @if (d.station) {
                    <span class="lx-muted">({{ d.station }})</span>
                  }
                  @if (d.day) {
                    <span class="lx-muted" data-testid="timetable-departure-date">{{
                      '· ' + d.day
                    }}</span>
                  }
                </li>
              }
            </ul>
          } @else {
            <p
              class="lx-muted"
              i18n="No more scheduled departures in the timetable@@timetable.departures.none"
            >
              No more scheduled departures in the timetable.
            </p>
          }
          <lx-source-attribution class="lx-muted" [sources]="sources()" />
        }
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

  protected readonly clock = inject(TimetableClock);
  private readonly catalog = inject(CatalogStore);

  /** The button was pressed for this place (the next place starts closed). */
  private readonly asked = linkedSignal({ source: this.placeId, computation: () => false });
  /**
   * The list shows after the button, or at once when the file is already loaded (the scheduled trains overlay
   * fetched it): the file (2 MB, 0.3 MB gzipped) is never fetched for a place that nobody asks about.
   */
  protected readonly visible = computed(() => this.asked() || this.clock.timetable() !== null);

  protected show(): void {
    this.asked.set(true);
    this.clock.want();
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
    return nextDeparturesAcrossDays(t, codes, date, this.clock.seconds()).map((d) => ({
      time: clockText(d.time),
      // A departure on another day than the clock's says its date.
      day: d.date === date ? null : formatUtcDate(d.date),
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
