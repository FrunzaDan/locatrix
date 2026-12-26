import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { formatPeriod } from '../../../core/i18n/format';
import { listInWords } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { MyPlacesService } from '../../../core/stores/my-places.service';
import { valueOf } from '../../../core/stores/resource-value';
import { IndicatorOption } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { unrankedCodes } from '../../../shared/analytics/coverage-gaps';
import { rankAt } from '../../../shared/analytics/insights';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { PlaceNames } from '../../../shared/geography/place-names';
import { defaultMapLevel, mapLevels } from '../../../shared/map/map-levels';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { comparePlacesLink } from '../../../shared/url/app-links';
import { distinctPairs, pinnedPairs, PlacePair, suggesting, twoHighest } from './compare-start';

interface Suggestion {
  readonly pair: PlacePair;
  readonly option: IndicatorOption;
  readonly period: string;
}

/**
 * The Compare page before a place is chosen: pairs that open with one press. The reader's pinned places when two or
 * more share a level; otherwise the places with the two highest values of what the country features, each with the
 * figure, its period and its source. Only then is a featured dataset read, and only its latest period.
 */
@Component({
  selector: 'lx-compare-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, SourceChipComponent],
  template: `
    @if (pairs().length > 0) {
      <section class="lx-card" aria-labelledby="compare-start-title" data-testid="compare-start">
        <h2 id="compare-start-title">
          <lx-icon class="lx-head-icon" name="compare_arrows" /><ng-container
            i18n="
              Heading of the ready pairs of places on the Compare page before any is
              chosen@@comparePage.start.heading"
            >Or start with two places</ng-container
          >
        </h2>
        <p class="lx-card-subtitle">{{ intro() }}</p>
        <ul>
          @for (p of pairs(); track p.id) {
            <li>
              <a
                [routerLink]="p.link.commands"
                [queryParams]="p.link.queryParams"
                (click)="opened.emit()"
                >{{ p.names }}</a
              >
              @if (p.why) {
                <span class="lx-muted">{{ p.why }}</span>
              }
            </li>
          }
        </ul>
        @if (sources().length > 0) {
          <lx-source-chip [sources]="sources()" />
        }
      </section>
    }
  `,
  styles: `
    ul {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 0 0 8px;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 2px 12px;
      font-size: var(--lx-fs-md);
    }
    a {
      display: inline-flex;
      align-items: center;
      min-height: 32px;
      font-size: var(--lx-fs-base);
      font-weight: 600;
      color: var(--lx-accent);
    }
    @media (pointer: coarse) {
      a {
        min-height: 44px;
      }
    }
  `,
})
export class CompareStartComponent {
  /** The levels the page compares. */
  readonly levels = input.required<readonly GeoLevel[]>();
  /** A pair was pressed: this card goes, and the page moves the focus on. */
  readonly opened = output<void>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly myPlaces = inject(MyPlacesService);
  private readonly observations = inject(ObservationStore);
  private readonly placeNames = inject(PlaceNames);

  private readonly pinned = computed(() =>
    pinnedPairs(
      this.myPlaces.places().flatMap((p) => {
        const entity = this.geography.entity(this.geography.currentId(p.id));
        return entity && this.levels().includes(entity.level) ? [entity] : [];
      }),
    ),
  );

  private readonly featured = rxResource({
    params: () => {
      if (this.pinned().length > 0) {
        return undefined;
      }
      const wanted = suggesting(this.catalog.featured(), (ref) =>
        this.catalog.indicatorOption(ref),
      );
      return wanted.length > 0 ? wanted : undefined;
    },
    // A figure that cannot be read suggests nothing.
    stream: ({ params }) =>
      forkJoin(params.map((o) => this.suggestion(o).pipe(catchError(() => of(null))))).pipe(
        map((all) => distinctPairs(all.filter((s) => s !== null))),
      ),
  });
  private readonly suggested = computed(() =>
    this.pinned().length > 0 ? [] : (valueOf(this.featured) ?? []),
  );

  private suggestion(option: IndicatorOption): Observable<Suggestion | null> {
    const { dataset, indicator } = option;
    const level = defaultMapLevel(mapLevels(this.catalog.boundaryLevels()), dataset.geoLevels);
    if (!level || !this.levels().includes(level)) {
      return of(null);
    }
    const ids = new Set(this.geography.atLevel(level).map((p) => p.id));
    return this.observations.outline(dataset.id).pipe(
      switchMap((outline) => {
        const period = outline.periods(indicator.id, level, ids).at(-1);
        return period
          ? this.observations.years(dataset.id, [period]).pipe(
              map((index) => {
                const ranked = rankAt(
                  index,
                  indicator.id,
                  period,
                  ids,
                  undefined,
                  unrankedCodes(dataset),
                );
                const pair = twoHighest(ranked);
                return pair && { pair, option, period };
              }),
            )
          : of(null);
      }),
    );
  }

  protected readonly pairs = computed(() => [
    ...this.pinned().map((pair) => this.view(pair, '')),
    ...this.suggested().map(({ pair, option, period }) =>
      this.view(pair, `${option.indicator.name}, ${formatPeriod(period)}`),
    ),
  ]);
  private view(pair: PlacePair, why: string) {
    return {
      id: pair.join(','),
      names: listInWords(pair.map((id) => this.placeNames.name(id))),
      why,
      link: comparePlacesLink(pair),
    };
  }

  protected readonly intro = computed(() =>
    this.pinned().length > 0
      ? $localize`:Under the heading of the ready pairs of the Compare page when they are of the reader's own pinned places@@comparePage.start.pinned:From the places you pinned.`
      : $localize`:Under the heading of the ready pairs of the Compare page; each pair is followed by a figure and its period@@comparePage.start.featured:The two places with the highest values of the figure beside them.`,
  );
  protected readonly sources = computed(() =>
    this.catalog.sources([...new Set(this.suggested().flatMap((s) => s.option.dataset.sourceIds))]),
  );
}
