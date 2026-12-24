import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, map, Observable, of } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { formatLocale } from '../../../core/i18n/locale';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { byteSizeText } from '../../../shared/map/overlay-size';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { whenVisible } from '../when-visible';
import { CategoryHighlight } from '../overview/place-overview';
import { InsideMapCardComponent } from './inside-map-card.component';
import { childFeatures, InsideLevel, insideLevels, insideValues } from './inside-maps';

/** The places of a level inside the place, as the place page's tables hold them. */
export interface InsideGroup {
  readonly level: GeoLevel;
  readonly places: readonly { readonly id: string }[];
}

/**
 * The Around tab's small maps of the places inside (UX wave 4, ADR-0079): for the level of the place's children (a
 * county's municipalities, a region's counties; several levels: a button each) up to six key values from the
 * Overview's picks, one small map each, so the reader sees where inside the place values are high or low.
 *
 * Boundaries: a level whose boundaries the catalog publishes as one GeoJSON file loads when the section nears the
 * viewport (the Around tab shown); a level published as tiles (a heavy file) loads only after "Show maps", with the
 * file's size on the button when the server says it (owner question 8). Only the children's features are drawn.
 */
@Component({
  selector: 'lx-place-inside-maps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, InsideMapCardComponent, MatButtonModule, ViewStateComponent],
  templateUrl: './place-inside-maps.component.html',
  styleUrl: './place-inside-maps.component.scss',
})
export class PlaceInsideMapsComponent {
  readonly place = input.required<GeoEntity>();
  /** The places inside it, one group per level (the page's `children()`). */
  readonly groups = input.required<readonly InsideGroup[]>();
  /** The Overview's key values per category (the page's `highlights()`). */
  readonly highlights = input.required<readonly CategoryHighlight[]>();

  protected readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly http = inject(HttpClient, { optional: true });
  private readonly dataBaseUrl = inject(APP_CONFIG).dataBaseUrl.replace(/\/$/, '');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  /** Set when the section nears the viewport: only then is a light level's file loaded. */
  private readonly near = signal(false);
  /** The heavy levels the reader asked for. */
  private readonly asked = signal<ReadonlySet<GeoLevel>>(new Set());

  protected readonly levels = computed<InsideLevel[]>(() =>
    insideLevels(
      this.groups(),
      this.catalog.boundaryLevels(),
      (l) => !!this.catalog.boundaryTiles(l),
    ),
  );
  /** The level shown: the first (coarsest) until the reader picks another; follows the place. */
  protected readonly chosen = linkedSignal<InsideLevel[], GeoLevel | null>({
    source: this.levels,
    computation: (levels, previous) =>
      levels.find((l) => l.id === previous?.value)?.id ?? levels[0]?.id ?? null,
  });
  protected readonly level = computed(() => this.levels().find((l) => l.id === this.chosen()));
  protected readonly values = computed(() => {
    const level = this.level();
    return level ? insideValues(this.highlights(), level.id) : [];
  });
  protected readonly heading = computed(() => {
    const places = this.noun();
    const name = this.place().name;
    return $localize`:Heading of the small maps of the places of one level inside a place; places is the level's plural in lower case, place the place's name@@placeInside.heading:Where values are high or low among the ${places}:places: of ${name}:place:`;
  });

  /** Whether the chosen level's boundaries are wanted now: a light level once near, a heavy one once asked for. */
  protected readonly wanted = computed(() => {
    const level = this.level();
    return !!level && (level.heavy ? this.asked().has(level.id) : this.near());
  });
  private readonly boundaries = rxResource({
    params: () => (this.wanted() && this.values().length > 0 ? this.level()?.id : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly features = computed(() => {
    const level = this.level();
    const collection = valueOf(this.boundaries);
    return level && collection ? childFeatures(collection.features, new Set(level.places)) : [];
  });
  protected readonly loading = computed(() => this.boundaries.isLoading());
  protected readonly failed = computed(() => !!this.boundaries.error());
  /** The button of a heavy level that has not been asked for yet. */
  protected readonly askable = computed(() => {
    const level = this.level();
    return !!level?.heavy && !this.asked().has(level.id) && this.values().length > 0;
  });

  /** The heavy level's file size, from the server's `Content-Length` of a HEAD request; null when it does not say. */
  private readonly size = rxResource({
    params: () => (this.askable() ? this.level()?.id : undefined),
    stream: ({ params }) => this.fileSize(params),
  });
  protected readonly sizeText = computed(() => byteSizeText(valueOf(this.size), formatLocale()));

  protected readonly noun = computed(() => {
    const level = this.level();
    return level ? lowerFirst(this.catalog.levelPlural(level.id)) : '';
  });
  protected readonly showLabel = computed(() => {
    const size = this.sizeText();
    return size
      ? $localize`:Button that loads the small maps of a heavy level; size is the file's size such as 1.9 MB@@placeInside.show.sized:Show maps (${size}:size:)`
      : $localize`:Button that loads the small maps of a heavy level whose file size is not known@@placeInside.show:Show maps`;
  });

  protected pick(id: GeoLevel): void {
    this.chosen.set(id);
  }

  protected show(): void {
    const level = this.level();
    if (level) {
      this.asked.update((asked) => new Set(asked).add(level.id));
    }
  }

  protected levelName(level: InsideLevel): string {
    return this.catalog.levelPlural(level.id);
  }

  constructor() {
    afterNextRender(() => {
      this.destroyRef.onDestroy(whenVisible(this.host.nativeElement, () => this.near.set(true)));
    });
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
