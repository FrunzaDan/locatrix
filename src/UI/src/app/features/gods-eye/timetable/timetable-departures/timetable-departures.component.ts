import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../../core/stores/geography-store.service';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { placeAndInside } from '../../../../shared/items/items-select';
import { TimetableClock } from '../timetable-clock.service';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { ViewStateComponent } from '../../../../shared/ui/view-state/view-state.component';
import { SourceAttributionComponent } from '../../../../shared/ui/source-attribution/source-attribution.component';
import { formatUtcDate } from '../../../../core/i18n/format';
import type { TimetableStation } from '../../../../interfaces/timetable';
import { nextDeparturesAcrossDays } from '../../../../shared/timetable/station-calls';
import { stationIndex } from '../../../../shared/timetable/timetable-days';
import { GodsEyeStation } from '../../station/gods-eye-station.service';
import { TrainCallsComponent } from '../../station/train-calls/train-calls.component';
import { stationsIn } from '../timetable-clock';
import { offersDepartures, TimetableStopsState } from '../timetable-stops';

/**
 * "Next scheduled departures (timetable)" in the place dossier (ADR-0051): the next three trains the published
 * timetable schedules to leave the place's stations, on the clock's date from its time (today and now unless the
 * scheduled trains clock is set), as rows of a station's board (`lx-train-calls`), so a row follows its train; after the
 * day's last train, the next days' first ones with their date. Behind a "Show departures" button (wave 17): the
 * timetable file is not fetched before it, unless the trains overlay already loaded it. Scheduled, never live: no delay,
 * no "on time". Offered only where the stop index (`timetable-stops/<CC>.json`) counts a rail station in the place or a
 * place inside it, so the button never opens an empty list (a region, which the app links to no county, gets none); a
 * county lists the departures of the stations of its places. Without the index (not published, or it failed to load) it
 * is offered everywhere, quietly, as before.
 */
@Component({
  selector: 'lx-timetable-departures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    MatButton,
    SourceAttributionComponent,
    TrainCallsComponent,
    ViewStateComponent,
  ],
  template: `
    @if (clock.available() && offered()) {
      <section class="departures" aria-labelledby="timetable-departures-title">
        <h3 id="timetable-departures-title" tabindex="-1" #heading>
          <lx-icon class="lx-head-icon" name="train" />
          <ng-container
            i18n="Heading of the next departures in the place details@@timetable.departures.heading"
            >Next scheduled departures (timetable)</ng-container
          >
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
            <lx-train-calls
              data-testid="timetable-departures"
              [calls]="departures()"
              [date]="clock.date() ?? ''"
              [stations]="stationsByCode()"
              [nameStation]="stations().size > 1"
              [choosable]="!!station"
              (chosen)="station?.followTrain($event.train, $event.serviceDate)"
            />
          } @else {
            <p
              class="lx-muted"
              i18n="No more scheduled departures in the timetable@@timetable.departures.none"
            >
              No more scheduled departures in the timetable.
            </p>
          }
          <lx-source-attribution class="lx-muted" [sources]="clock.sources()" />
        }
      </section>
    }
  `,
  styles: `
    /* Nothing to offer (no station): no flex item, no empty gap in the place dossier. */
    :host:empty {
      display: none;
    }
    .departures {
      margin: 8px 0;
    }
    h3 {
      margin: 0 0 4px;
      font-size: var(--lx-fs-base);
      outline-offset: 2px;
      border-radius: var(--lx-radius-sm);
    }
    p {
      margin: 0 0 4px;
      font-size: var(--lx-fs-sm);
    }
  `,
})
export class TimetableDeparturesComponent {
  /** The place shown in the dossier. */
  readonly placeId = input.required<string>();

  protected readonly clock = inject(TimetableClock);
  /** God's Eye follows the train of a row; elsewhere the rows are only read. */
  protected readonly station = inject(GodsEyeStation, { optional: true });
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly dataSource = inject(LocatrixDataSource);

  /** The stop index (a few kB), fetched once a country has a timetable; a failure is not an error the reader sees. */
  private readonly stopsResource = rxResource({
    params: () => (this.clock.available() ? this.catalog.country()?.code : undefined),
    stream: ({ params }) => this.dataSource.timetableStops(params),
  });
  private readonly stops = computed<TimetableStopsState>(() => {
    if (this.stopsResource.isLoading()) {
      return 'loading';
    }
    return this.stopsResource.hasValue() ? this.stopsResource.value() : 'unavailable';
  });
  /** The place and every place inside it (the app's parent links): where the list looks for stations. */
  private readonly placeIds = computed(() =>
    placeAndInside(this.placeId(), (id) => this.geography.children(id)),
  );
  /** "Show departures" only where the list can find a rail station (always without an index). */
  protected readonly offered = computed(() => offersDepartures(this.stops(), this.placeIds()));

  /** The button was pressed for this place (the next place starts closed). */
  private readonly asked = linkedSignal({ source: this.placeId, computation: () => false });
  /**
   * The list shows after the button, or at once when the file is already loaded (the scheduled trains overlay
   * fetched it): the file (2 MB, 0.3 MB gzipped) is never fetched for a place that nobody asks about.
   */
  protected readonly visible = computed(() => this.asked() || this.clock.timetable() !== null);

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  constructor() {
    // Each list opened starts from the current time, not from the one the page was opened at.
    effect(() => {
      this.placeId();
      if (this.visible()) {
        this.clock.refreshNow();
      }
    });
  }

  /** The button goes when the list comes: focus stays with the section, on its heading. */
  protected show(): void {
    this.asked.set(true);
    this.clock.want();
    this.heading()?.nativeElement.focus({ preventScroll: true });
  }

  protected readonly stations = computed(() => {
    const t = this.clock.timetable();
    // A county's departures are those of the stations of its places (the app's parent links).
    return t ? stationsIn(t, this.placeIds()) : new Set<string>();
  });

  protected readonly departures = computed(() => {
    const t = this.clock.timetable();
    const date = this.clock.date();
    const codes = this.stations();
    if (!t || !date || codes.size === 0) {
      return [];
    }
    return nextDeparturesAcrossDays(t, codes, date, this.clock.seconds());
  });

  protected readonly stationsByCode = computed(() => {
    const t = this.clock.timetable();
    return t ? stationIndex(t) : new Map<string, TimetableStation>();
  });

  protected readonly when = computed(
    () =>
      $localize`:Under the next departures; date and time they start from@@timetable.departures.when:Scheduled (timetable) on ${formatUtcDate(this.clock.date() ?? '')}:date: from ${this.clock.timeText()}:time:, not live.`,
  );
}
