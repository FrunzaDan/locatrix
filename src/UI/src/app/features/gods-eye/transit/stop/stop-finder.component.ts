import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { formatNumber } from '../../../../core/i18n/format';
import { listInWords } from '../../../../core/i18n/text';
import type { TransitFeed } from '../../../../interfaces/transit';
import { GodsEyePanels } from '../../gods-eye-panels.service';
import { GodsEyeSelection } from '../../gods-eye-selection.service';
import { GodsEyeViewport } from '../../gods-eye-viewport.service';
import { GodsEyeTransit, TransitFeedState } from '../gods-eye-transit.service';
import { GodsEyeStop } from './gods-eye-stop.service';
import { findStops, linesByStop, stopRef } from './stop-board';
import { stopTitle, TRANSIT_STOPS_LAYER } from './stop-map';

/** The stops listed for a name. */
const SHOWN = 8;

const NONE = $localize`:No stop has the name typed@@cityStop.find.none:No stop of the cities in view has this name.`;

/** A file from before the stops had ids: they cannot be chosen. */
function isOlder(feed: TransitFeed): boolean {
  return feed.stops.every((s) => s.id === undefined);
}

let ids = 0;

/**
 * Finds a stop by its name in the timetables of the cities in view (ADR-0116): the way to a stop's departures without the
 * map.
 */
@Component({
  selector: 'lx-stop-finder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label [for]="id" i18n="Label of the field that finds a bus or tram stop@@cityStop.find.label"
      >Find a stop by name</label
    >
    <input
      #name
      [id]="id"
      type="search"
      autocomplete="off"
      data-testid="stop-finder"
      [value]="query()"
      (input)="query.set(name.value)"
    />
    <p class="lx-muted" role="status" data-testid="stop-finder-status">{{ status() }}</p>
    @if (rows().length > 0) {
      <ul data-testid="stop-finder-rows">
        @for (row of rows(); track row.id) {
          <li>
            <button type="button" (click)="choose(row.id)">
              <span>{{ row.title }}</span>&ngsp;
              <span class="lx-muted">{{ row.detail }}</span>
            </button>
          </li>
        }
      </ul>
    }
  `,
  styleUrl: './stop-finder.component.scss',
})
export class StopFinderComponent {
  private readonly transit = inject(GodsEyeTransit);
  private readonly selection = inject(GodsEyeSelection);
  private readonly stop = inject(GodsEyeStop);
  private readonly panels = inject(GodsEyePanels);
  private readonly viewport = inject(GodsEyeViewport);

  protected readonly id = `lx-stop-finder-${ids++}`;
  protected readonly query = signal('');
  private readonly found = computed(() =>
    findStops(this.transit.drawnFeeds(), this.query(), SHOWN),
  );
  protected readonly rows = computed(() => {
    const feeds = new Map(this.transit.drawnFeeds().map(({ feed }) => [feed.id, feed]));
    return this.found().stops.flatMap(({ feed: feedId, city, stop }) => {
      const feed = feeds.get(feedId);
      const id = feed?.stops[stop].id;
      if (!feed || id === undefined) {
        return [];
      }
      const lines = linesByStop(feed)[stop];
      return [
        {
          id: stopRef(feedId, id),
          title: stopTitle(feed.stops[stop]),
          detail: $localize`:Under a stop found by its name; CITY is its city and operator, LINES its lines@@cityStop.find.detail:${city}:city: · Lines: ${lines.map((l) => l.name).join(', ')}:lines:`,
        },
      ];
    });
  });
  protected readonly status = computed(() => {
    if (this.query().trim() === '') {
      return '';
    }
    const { total } = this.found();
    const { searched, notes } = this.scope();
    const answer = total > 0 ? [this.countText(total)] : searched ? [NONE] : [];
    return [...answer, ...notes].join(' · ');
  });

  /** Whether at least one city in view could be searched and none is still loading, and what could not be, with why. */
  private readonly scope = computed<{ searched: boolean; notes: readonly string[] }>(() => {
    if (this.transit.failed()) {
      return {
        searched: false,
        notes: [
          $localize`:Finding a stop by name, when the list of cities could not be read@@cityStop.find.indexFailed:The city timetables could not be loaded, so stops cannot be found.`,
        ],
      };
    }
    if (!this.transit.index() || !this.viewport.box()) {
      return {
        searched: false,
        notes: [
          $localize`:Finding a stop by name before the map and the list of cities have loaded@@cityStop.find.starting:The map is still loading. Stops can be found after that.`,
        ],
      };
    }
    const cities = this.transit.cities().filter((c) => c.inView);
    if (cities.length === 0) {
      return {
        searched: false,
        notes: [
          $localize`:Finding a stop by name with the map away from every city that has a timetable@@cityStop.find.noCity:No city with a timetable is in view. Move the map to one to find its stops.`,
        ],
      };
    }
    const names = (which: (state: TransitFeedState | undefined) => boolean) =>
      listInWords(cities.filter((c) => which(c.state)).map((c) => c.entry.name));
    const loading = names((state) => !state || state.status === 'loading');
    const failed = names((state) => state?.status === 'failed');
    const older = names((state) => state?.status === 'ready' && isOlder(state.prepared.feed));
    return {
      searched:
        !loading &&
        cities.some(({ state }) => state?.status === 'ready' && !isOlder(state.prepared.feed)),
      notes: [
        ...(loading
          ? [
              $localize`:Finding a stop by name while the timetables of some cities load; CITIES are their names@@cityStop.find.loading:Still loading: ${loading}:cities:.`,
            ]
          : []),
        ...(failed
          ? [
              $localize`:Finding a stop by name when the timetables of some cities could not be read; CITIES are their names@@cityStop.find.failed:Not searched, because the timetable could not be loaded: ${failed}:cities:.`,
            ]
          : []),
        ...(older
          ? [
              $localize`:Finding a stop by name when the files of some cities are too old to choose a stop in; CITIES are their names@@cityStop.find.older:Not searched, because the timetable file here is an older one: ${older}:cities:.`,
            ]
          : []),
      ],
    };
  });

  private countText(total: number): string {
    return total > SHOWN
      ? $localize`:How many stops have the name typed, more than are listed@@cityStop.find.first:Stops found: ${formatNumber(total)}:count:. Showing the first ${formatNumber(SHOWN)}:shown:.`
      : $localize`:How many stops have the name typed@@cityStop.find.count:Stops found: ${formatNumber(total)}:count:`;
  }

  protected choose(id: string): void {
    this.selection.selectFeature({ layerId: TRANSIT_STOPS_LAYER, featureId: id });
    this.stop.goTo(id);
    if (this.panels.narrow()) {
      // The panel covers the card on a phone.
      this.panels.setPanelOpen(false);
    }
  }
}
