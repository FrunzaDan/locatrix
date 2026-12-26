import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { WrittenView } from '../../../core/stores/country-content';
import { valueOf } from '../../../core/stores/resource-value';
import { GeoEntity } from '../../../interfaces/geography';
import { COUNT_LAYERS_VIEW } from '../../../shared/map/count-layers';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { cityTransitLink, trainsLink } from '../../../shared/url/app-links';
import { sectionRows } from '../overview/place-overview';
import type { SectionView } from '../place-page.views';

/** The figure of the view `count-layers` whose layer has the railway stations. */
const STATIONS = 'rail-stations';

/** The id of the section with the figures of the railway stations; null where the place has none. */
export function railwaySection(
  sections: readonly SectionView[],
  counts: WrittenView | undefined,
): string | null {
  const datasets = new Set(
    counts?.figures.find((f) => f.id === STATIONS)?.refs.map((r) => r.datasetId),
  );
  return (
    sections.find((s) => sectionRows(s).some((r) => datasets.has(r.row.dataset.id)))?.id ?? null
  );
}

/**
 * From a place's page to its trains and its city buses on the full-screen map: each link only where the published
 * timetables have a stop in the place (`timetable-stops/<CC>.json`, every level), so none opens an empty map. Nothing
 * while that file loads, or without one.
 */
@Component({
  selector: 'lx-place-transport',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  template: `
    @if (stops(); as s) {
      <nav [attr.aria-label]="label" data-testid="place-transport">
        @if (s.rail > 0) {
          <a [routerLink]="trains().commands" [queryParams]="trains().queryParams"
            ><lx-icon name="train" [size]="18" /><ng-container
              i18n="
                Link from a place's page to the full-screen map with the trains of the
                timetable@@placeHere.transport.trains"
              >See the trains on the map</ng-container
            ></a
          >
        }
        @if (s.rail > 0) {
          <a [routerLink]="everywhere.commands" [queryParams]="everywhere.queryParams"
            ><ng-container
              i18n="
                Link from a place's page to the full-screen map with every train of the country's
                timetable, where the whole day can be played@@placeHere.transport.everywhere"
              >Trains across the whole country</ng-container
            ></a
          >
        }
        @if (s.transit > 0) {
          <a [routerLink]="city().commands" [queryParams]="city().queryParams"
            ><lx-icon name="directions_bus" [size]="18" /><ng-container
              i18n="
                Link from a place's page to the full-screen map with the city buses and trams of the
                timetable@@placeHere.transport.city"
              >See the buses and trams on the map</ng-container
            ></a
          >
        }
        <span
          class="lx-muted"
          i18n="
            Beside the links to the trains and buses on the map: they move by the timetable, their
            real position is not known@@placeHere.transport.scheduled"
          >By the timetable, not live.</span
        >
      </nav>
    }
  `,
  styles: `
    :host {
      display: block;
      &:empty {
        display: none;
      }
    }
    nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 20px;
      font-size: var(--lx-fs-md);
    }
    a {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 44px;
    }
  `,
})
export class PlaceTransportComponent {
  readonly place = input.required<GeoEntity>();

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly dataSource = inject(LocatrixDataSource);

  private readonly index = rxResource({
    params: () => this.catalog.country()?.code,
    stream: ({ params }) => this.dataSource.timetableStops(params),
  });
  /** How many stations and city stops lie in the place; null when it has neither, or that is not known. */
  protected readonly stops = computed(() => {
    const { id, level } = this.place();
    const places = valueOf(this.index)?.levels.find((l) => l.level === level)?.places;
    return places?.find((p) => p.id === id) ?? null;
  });
  private readonly stationLayer = computed(() => {
    const figure = this.content.view(COUNT_LAYERS_VIEW)?.figures.find((f) => f.id === STATIONS);
    return figure?.layers?.find((id) => this.catalog.overlays().some((o) => o.id === id)) ?? null;
  });

  protected readonly trains = computed(() => trainsLink(this.place().id, this.stationLayer()));
  /** The whole country: there the trains of a day can be played (ADR-0137). */
  protected readonly everywhere = trainsLink(null);
  protected readonly city = computed(() => cityTransitLink(this.place().id));
  protected readonly label = $localize`:Accessible name of the links from a place's page to its trains and buses on the map@@placeHere.transport.label:Trains and buses on the map`;
}
