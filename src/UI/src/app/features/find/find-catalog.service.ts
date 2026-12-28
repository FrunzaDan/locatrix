import { computed, inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, startWith, switchMap, take } from 'rxjs';
import { isModelled } from '../../core/data/indicator-kind';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { sortByCategoryTree } from '../../core/stores/category-tree';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { IndicatorOption } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { splitCoverageGaps } from '../../shared/analytics/coverage-gaps';
import { yearsRequest } from '../../shared/analytics/dataset-outline';
import { valueFlag, ValueFlag } from '../../shared/analytics/flags';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import { groupIndicators, IndicatorGroup } from '../../shared/indicators/indicator-groups';
import { isRanked, mayCombine, offeredInPickers } from '../../shared/indicators/indicator-traits';
import { Centre, levelCentres } from '../../shared/map/place-centres';
import { IndicatorValues } from './find-conditions';
import { FindCondition, FindOp, usesCountry, usesParent } from './find-query';
import { LEAST_PLACES } from './near/find-near';

/** One indicator's values as loaded for the page: loading, failed, nothing at the level, or its values. */
export type IndicatorLoad =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'empty' }
  | {
      readonly status: 'loaded';
      readonly data: IndicatorValues;
      /** A place's source flag of the period (ADR-0009); null when it has none. */
      readonly flag: (placeId: string) => ValueFlag | null;
      /** How many places' values are coverage gaps (left out of the test, ADR-0027). */
      readonly gaps: number;
      /** Whether any of the places' parents has a value of the period (a test against the parent needs one). */
      readonly parents: boolean;
    };

/**
 * What the Find places page knows of the catalog and loads (UX wave 7, ADR-0080), provided by the page: the levels a
 * search may run on, the indicators offered at a level (ranked and observed: sensitive, categorical and modelled ones
 * are left out, so no forbidden pair can be built, and `mayCombine` guards it anyway), the country's and the parents'
 * levels, and each indicator's latest period at the level, loading only that year's file (ADR-0009 split).
 */
@Injectable()
export class FindCatalog {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);

  /** The country's own level (its entity's), never a hard-coded id. */
  readonly countryLevel = computed<GeoLevel | null>(() => this.geography.country()?.level ?? null);

  /** The levels with boundaries where at least one indicator is offered, coarse first. */
  readonly levels = computed<readonly GeoLevel[]>(() =>
    this.catalog
      .boundaryLevels()
      .filter((level) => this.catalog.indicatorOptions().some((o) => this.isOffered(o, level))),
  );
  /** The finest of {@link levels}: the default of a search. */
  readonly defaultLevel = computed<GeoLevel | null>(() => this.levels().at(-1) ?? null);

  /** The level of the places a search can be made around: the finest with boundaries. */
  readonly centreLevel = computed<GeoLevel | null>(
    () => this.catalog.boundaryLevels().at(-1) ?? null,
  );

  /** Whether the level has a distance condition: not one of a few large places (regions). */
  nearOffered(level: GeoLevel | null): boolean {
    return !!this.centreLevel() && this.places(level).length >= LEAST_PLACES;
  }

  /** The current id of a place a search can be made around (a former id's too); null for any other. */
  centreId(id: string): string | null {
    const current = this.geography.currentId(id);
    return this.geography.entity(current)?.level === this.centreLevel() ? current : null;
  }

  /** The points a distance is measured between: the place searched around and each place of the level. */
  centres(
    level: GeoLevel,
    centreId: string,
  ): Observable<{ readonly centre: Centre; readonly places: ReadonlyMap<string, Centre> }> {
    const at = (l: GeoLevel) => levelCentres(this.geography, this.catalog, l).pipe(take(1));
    const finest = this.centreLevel() ?? level;
    const places$ = at(level);
    return (
      finest === level
        ? places$.pipe(map((places) => ({ centres: places, places })))
        : forkJoin({ centres: at(finest), places: places$ })
    ).pipe(
      map(({ centres, places }) => {
        const centre = centres.get(centreId);
        if (!centre) {
          throw new Error(`No centre of ${centreId}`);
        }
        return { centre, places };
      }),
    );
  }

  /** The places of each level, by name, and the level of their parents. */
  places(level: GeoLevel | null): readonly { id: string; name: string; parentId?: string }[] {
    return level ? this.geography.atLevel(level) : [];
  }

  /** The level of a level's places' parents (a municipality's county); null when they have none. */
  parentLevel(level: GeoLevel | null): GeoLevel | null {
    const withParent = level ? this.places(level).find((p) => p.parentId) : undefined;
    return (withParent?.parentId && this.geography.entity(withParent.parentId)?.level) || null;
  }

  option(datasetId: string, indicatorId: string): IndicatorOption | undefined {
    return this.catalog.indicatorOption({ datasetId, indicatorId });
  }

  /** Whether the page offers the indicator at the level: published there, ranked (ADR-0048), observed (ADR-0041). */
  isOffered(option: IndicatorOption, level: GeoLevel): boolean {
    return (
      option.dataset.geoLevels.includes(level) &&
      isRanked(option.indicator) &&
      !isModelled(option.indicator) &&
      offeredInPickers(option)
    );
  }

  /** The tests offered for the indicator: the country's and parents' only where the dataset publishes those levels. */
  opOffered(option: IndicatorOption, op: FindOp, level: GeoLevel): boolean {
    if (usesCountry(op)) {
      const country = this.countryLevel();
      return !!country && option.dataset.geoLevels.includes(country);
    }
    if (usesParent(op)) {
      // A parent that is the country would repeat the country's test under another name.
      const parent = this.parentLevel(level);
      return (
        !!parent && parent !== this.countryLevel() && option.dataset.geoLevels.includes(parent)
      );
    }
    return true;
  }

  /** Whether the indicator may join the others (ADR-0048: never justice with identity or civic values). */
  mayJoin(
    kept: readonly Pick<FindCondition, 'datasetId' | 'indicatorId'>[],
    option: IndicatorOption,
  ): boolean {
    return mayCombine([
      ...kept.map((c) => this.option(c.datasetId, c.indicatorId)?.indicator),
      option.indicator,
    ]);
  }

  /** The picker's groups at the level, in the category tree's order, as Explore's. */
  groups(level: GeoLevel | null, others: readonly FindCondition[]): IndicatorGroup[] {
    if (!level) {
      return [];
    }
    const options = this.catalog
      .indicatorOptions()
      .filter((o) => this.isOffered(o, level) && this.mayJoin(others, o));
    const groups = groupIndicators(options, level);
    const infos = this.catalog.categoryInfos();
    if (infos.length === 0) {
      return groups;
    }
    const categoryOf = new Map(options.map((o) => [o.dataset.title, o.dataset.category] as const));
    // The picker names each group's category itself, after the dataset's title.
    return sortByCategoryTree(groups, (g) => categoryOf.get(g.label) ?? '', infos);
  }

  /**
   * The indicator's latest period at the level (its outline: no rows loaded for a dataset published per year), then
   * that year's file only: the places' measured values, the country's and every place's value of the period.
   */
  load(option: IndicatorOption, level: GeoLevel): Observable<IndicatorLoad> {
    const { dataset, indicator } = option;
    const places = this.places(level);
    const placeIds = new Set(places.map((p) => p.id));
    const parentIds = new Set(places.flatMap((p) => p.parentId ?? []));
    const countryCode = this.geography.countryCode;
    return this.observations.outline(dataset.id).pipe(
      switchMap((outline) => {
        const period = outline.periods(indicator.id, level, placeIds).at(-1);
        const request = period ? yearsRequest(outline, dataset.id, [period]) : undefined;
        if (!period || !request) {
          return of<IndicatorLoad>({ status: 'empty' });
        }
        return this.observations.request(request).pipe(
          map((index): IndicatorLoad => {
            const all = index.valuesAt(indicator.id, period, placeIds);
            const split = splitCoverageGaps(all, index, dataset, indicator.id, period);
            if (split.measured.size === 0) {
              return { status: 'empty' };
            }
            return {
              status: 'loaded',
              data: {
                period,
                values: split.measured,
                countryValue: index.value(indicator.id, countryCode, period),
                valueOf: (id) => index.value(indicator.id, id, period),
              },
              flag: (id) => valueFlag(dataset, index.flag(indicator.id, id, period)),
              gaps: split.gaps.size,
              parents: [...parentIds].some(
                (id) => index.value(indicator.id, id, period) !== undefined,
              ),
            };
          }),
        );
      }),
      startWith<IndicatorLoad>({ status: 'loading' }),
      catchError(() => of<IndicatorLoad>({ status: 'error' })),
    );
  }
}
