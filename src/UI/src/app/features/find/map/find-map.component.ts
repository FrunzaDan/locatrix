import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { catchError, map, Observable, of } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { formatLocale } from '../../../core/i18n/locale';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { NO_DATA, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { GeoLevel } from '../../../interfaces/geography';
import { byteSizeText } from '../../../shared/map/overlay-size';
import { SmallMapComponent } from '../../../shared/map/small-multiples/small-map.component';
import { AppLink, placeLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import {
  featuresNear,
  FindCircle,
  mapValues,
  MATCH_COLOR,
  matchScale,
  OTHER_COLOR,
} from './find-map';

/**
 * The map of a search's results (UX wave 7, ADR-0080): the level's boundaries drawn by `lx-small-map` (SVG, no second
 * MapLibre map), the places meeting every condition filled, the others light, those that cannot be told grey. A level
 * whose boundaries the catalog publishes as one light GeoJSON loads at once; a level it also tiles (a heavy file) only
 * after "Show map", with the file's size when the server says it (as the place page's inside maps). A place opens its
 * page. A search around a place shows only the area its circle reaches. The boundaries' source is credited under the map.
 */
@Component({
  selector: 'lx-find-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    MatButtonModule,
    SmallMapComponent,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './find-map.component.html',
  styleUrl: './find-map.component.scss',
})
export class FindMapComponent {
  readonly level = input.required<GeoLevel>();
  readonly outcomes = input.required<ReadonlyMap<string, boolean | null>>();
  /** The accessible name of the map's list of places. */
  readonly label = input.required<string>();
  /** The circle of a search around a place: drawn, and only the places it reaches; null: the whole country. */
  readonly circle = input<FindCircle | null>(null);

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly http = inject(HttpClient, { optional: true });
  private readonly dataBaseUrl = inject(APP_CONFIG).dataBaseUrl.replace(/\/$/, '');

  /** True when the catalog publishes the level's boundaries as tiles: its GeoJSON is too big to load unasked. */
  protected readonly heavy = computed(() => !!this.catalog.boundaryTiles(this.level()));
  /** Whether the reader asked for the heavy file of the level shown (reset when the level changes). */
  private readonly asked = linkedSignal({ source: this.level, computation: () => false });
  protected readonly wanted = computed(() => !this.heavy() || this.asked());

  private readonly boundaries = rxResource({
    params: () => (this.wanted() ? this.level() : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly features = computed(() => {
    const all = valueOf(this.boundaries)?.features ?? [];
    const circle = this.circle();
    return circle ? featuresNear(all, circle) : all;
  });
  protected readonly loading = computed(() => this.boundaries.isLoading());
  protected readonly failed = computed(() => !!this.boundaries.error());

  private readonly size = rxResource({
    params: () => (this.heavy() && !this.asked() ? this.level() : undefined),
    stream: ({ params }) => this.fileSize(params),
  });
  protected readonly showLabel = computed(() => {
    const size = byteSizeText(valueOf(this.size), formatLocale());
    return size
      ? $localize`:Button that loads the map of a search's results on a level with a heavy boundary file; size e.g. 7.3 MB@@placeFinder.map.showSized:Show map (${size}:size:)`
      : $localize`:Button that loads the map of a search's results on a level with a heavy boundary file of unknown size@@placeFinder.map.show:Show map`;
  });

  protected readonly values = computed(() => mapValues(this.outcomes(), this.circle()?.placeId));
  protected readonly scale = matchScale(NO_DATA);
  private readonly theme = inject(COLOR_THEME);
  /** The key's swatches in the current theme. */
  protected readonly swatches = computed(() => ({
    match: themedColor(MATCH_COLOR, this.theme()),
    other: themedColor(OTHER_COLOR, this.theme()),
    none: themedColor(NO_DATA, this.theme()),
  }));
  protected readonly format = (value: number): string =>
    value > 0
      ? $localize`:Tooltip of a place on the results map that meets every condition@@placeFinder.map.meets:Meets every condition`
      : value < 0
        ? $localize`:Tooltip of the place a search is made around, on the results map@@findNear.map.centre:The search is made around it`
        : $localize`:Tooltip of a place on the results map that fails a condition@@placeFinder.map.fails:Does not meet every condition`;
  protected readonly linkOf = (id: string): AppLink => placeLink(id);
  protected readonly sources = computed(() => {
    const source = this.catalog.boundarySource(this.level());
    return source ? [source] : [];
  });

  protected show(): void {
    this.asked.set(true);
  }

  private fileSize(level: GeoLevel): Observable<number | null> {
    const path = this.catalog.country()?.boundaries[level];
    if (!path || !this.http) {
      return of(null);
    }
    return this.http.head(`${this.dataBaseUrl}/${path}`, { observe: 'response' }).pipe(
      map((r) => Number(r.headers.get('content-length')) || null),
      catchError(() => of(null)),
    );
  }
}
