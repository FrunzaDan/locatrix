import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  BoundaryTiles,
  CatalogEntryDetails,
  CountryInfo,
  FeaturedIndicators,
  DatasetInfo,
  IndicatorDescriptions,
  IndicatorOption,
  IndicatorRef,
  OverlayInfo,
  SourceInfo,
  indicatorKey,
} from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { DashboardContent } from '../config/country-content.constants';
import { IconName } from '../config/icons.constants';
import { LocatrixDataSource } from '../data/data-source.service';
import { formatNumber } from '../i18n/format';
import { categoryOptions, categoryScope, resolveCategory } from './category-tree';
import { appLanguage, pluralCategory, SOURCE_LANGUAGE } from '../i18n/locale';
import { APP_CONFIG } from '../config/app-config.constants';
import { valueOf } from './resource-value';
import { ContentStore } from './content-store.service';
import { featuredOf } from './country-content';
import { lowerFirst } from '../i18n/text';
import { registerUnitForms } from '../i18n/unit-forms';
import { tap } from 'rxjs';

export type { IndicatorOption } from '../../interfaces/catalog';

/** Icon of a featured value by its dataset's category; a generic chart icon for the others. */
const CATEGORY_ICONS: Readonly<Record<string, IconName>> = {
  demographics: 'group',
  economy: 'euro',
  labour: 'work',
};

/** One dataset's descriptions as the store holds them (ADR-0044, wave 15 amendment). */
export type DescriptionsState =
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly descriptions: IndicatorDescriptions }
  | { readonly status: 'error' };

/** Catalog state as signals. Loaded once and shared app-wide. */
@Injectable({ providedIn: 'root' })
export class CatalogStore {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly config = inject(APP_CONFIG);
  private readonly content = inject(ContentStore);

  /** The catalog; its unit forms are registered for `formatValue` before anyone reads it (`unit-forms.ts`). */
  readonly resource = rxResource({
    stream: () =>
      this.dataSource.catalog().pipe(tap((catalog) => registerUnitForms(catalog.unitForms))),
  });

  private readonly loaded = computed(() => valueOf(this.resource));
  /**
   * The catalog, once the country content it names has arrived or failed (ADR-0065: the headline indicators are there,
   * so no page picks a default indicator, or loads its values, before them). A catalog without content (contract 3)
   * is given as soon as it is read.
   */
  readonly catalog = computed(() => {
    const catalog = this.loaded();
    const namesContent = !!catalog?.countries.find((c) => c.code === this.config.defaultCountry)
      ?.content;
    return catalog && (!namesContent || this.content.settled()) ? catalog : undefined;
  });
  /** Loading the catalog, or the content it names. */
  readonly isLoading = computed(
    () => this.resource.isLoading() || (!!this.loaded() && !this.catalog()),
  );
  readonly error = this.resource.error;

  private readonly detailsWanted = signal(false);
  /**
   * Each dataset's and overlay's source URLs and notes (`catalog-details.json`, ADR-0044): idle until a page asks for
   * them with {@link loadDetails}, then loaded once (notes in the build's language). Read with `valueOf`.
   */
  readonly detailsResource = rxResource({
    params: () => (this.detailsWanted() ? true : undefined),
    stream: () => this.dataSource.catalogDetails(),
  });
  private readonly detailsById = computed(() => {
    const details = valueOf(this.detailsResource);
    return {
      datasets: new Map((details?.datasets ?? []).map((d) => [d.id, d] as const)),
      overlays: new Map((details?.overlays ?? []).map((o) => [o.id, o] as const)),
    };
  });

  /** Asks for the details (ADR-0044): the first call loads them, later calls do nothing. */
  loadDetails(): void {
    this.detailsWanted.set(true);
  }

  /** Whether a page asked for the details ({@link loadDetails}): then they also give the descriptions. */
  readonly detailsRequested = this.detailsWanted.asReadonly();

  private readonly descriptionStates = signal<ReadonlyMap<string, DescriptionsState>>(new Map());

  /**
   * Asks for one dataset's indicator descriptions (`catalog-descriptions/`, ADR-0044 wave 15 amendment), for a page
   * that shows a description without the details: the first call per dataset loads them, later calls do nothing.
   */
  loadDescriptions(datasetId: string): void {
    if (this.descriptionStates().has(datasetId)) {
      return;
    }
    const set = (state: DescriptionsState) =>
      this.descriptionStates.update((all) => new Map(all).set(datasetId, state));
    set({ status: 'loading' });
    this.dataSource.descriptions(datasetId).subscribe({
      next: (descriptions) => set({ status: 'loaded', descriptions }),
      error: () => set({ status: 'error' }),
    });
  }

  /** Where one dataset's descriptions are ({@link loadDescriptions}); undefined until asked for. */
  descriptionsState(datasetId: string): DescriptionsState | undefined {
    return this.descriptionStates().get(datasetId);
  }

  /** A dataset's source URLs and notes; undefined until the details are loaded ({@link loadDetails}). */
  datasetDetails(id: string | undefined): CatalogEntryDetails | undefined {
    return id === undefined ? undefined : this.detailsById().datasets.get(id);
  }

  /** An overlay's source URLs and notes; undefined until the details are loaded ({@link loadDetails}). */
  overlayDetails(id: string | undefined): CatalogEntryDetails | undefined {
    return id === undefined ? undefined : this.detailsById().overlays.get(id);
  }

  /**
   * An indicator's description in the build's language (ADR-0044: not in the core): from the details when loaded
   * ({@link loadDetails}), else from its dataset's descriptions ({@link loadDescriptions}); undefined until one of
   * them is loaded or when neither describes it.
   */
  indicatorDescription(datasetId: string, indicatorId: string): string | undefined {
    const fromDetails = this.datasetDetails(datasetId)?.indicators?.find(
      (i) => i.id === indicatorId,
    )?.description;
    if (fromDetails !== undefined) {
      return fromDetails;
    }
    const state = this.descriptionsState(datasetId);
    return state?.status === 'loaded' ? state.descriptions[indicatorId] : undefined;
  }

  readonly country = computed<CountryInfo | undefined>(() =>
    this.catalog()?.countries.find((c) => c.code === this.config.defaultCountry),
  );

  /** Datasets of the active country that have published data (stale = previous version still served). */
  readonly datasets = computed<readonly DatasetInfo[]>(() =>
    (this.catalog()?.datasets ?? []).filter(
      (d) => d.countryCode === this.config.defaultCountry && d.status !== 'failed',
    ),
  );

  /** Map overlays of the active country that have a published file (stale = previous version still served). */
  readonly overlays = computed<readonly OverlayInfo[]>(() =>
    (this.catalog()?.overlays ?? []).filter(
      (o) => o.countryCode === this.config.defaultCountry && o.status !== 'failed',
    ),
  );

  /** Levels whose boundaries the catalog publishes, in catalog order: coarse first. Never hard-coded. */
  readonly boundaryLevels = computed<readonly GeoLevel[]>(
    () =>
      this.country()
        ?.levels.filter((l) => l.hasBoundaries)
        .map((l) => l.id) ?? [],
  );

  /** A level's display name from the catalog ("County"); the level id when the catalog does not list it. */
  levelName(level: GeoLevel | null | undefined): string {
    return this.country()?.levels.find((l) => l.id === level)?.name ?? level ?? '';
  }

  /**
   * A level's plural display name ("Counties"): the country content's (ADR-0063) when it sets one, otherwise the
   * catalog's plural (ADR-0029), otherwise the catalog name.
   */
  levelPlural(level: GeoLevel | null | undefined): string {
    return (
      (level && this.content.levelPlurals()[level]) ||
      this.country()?.levels.find((l) => l.id === level)?.plural ||
      this.levelName(level)
    );
  }

  /**
   * A count of a level's places in the build's language ("1 county", "42 counties"; ro "1 județ", "3 județe", "42 de
   * județe"), from the catalog's count forms (ADR-0029). Without them: the number and the level's name for one ("1
   * region"), its plural otherwise, lower-cased in a sentence.
   */
  levelCount(level: GeoLevel | null | undefined, count: number): string {
    const counts = this.country()?.levels.find((l) => l.id === level)?.counts;
    const own = counts?.[appLanguage()];
    const forms = own ?? counts?.[SOURCE_LANGUAGE];
    // The plural category is the build language's; English forms only have "one" and "other".
    const form =
      forms &&
      ((own ? forms[pluralCategory(count)] : undefined) ?? (count === 1 ? forms.one : forms.other));
    const n = formatNumber(count);
    const noun = pluralCategory(count) === 'one' ? this.levelName(level) : this.levelPlural(level);
    return form ? form.replace('{n}', n) : `${n} ${lowerFirst(noun)}`;
  }

  readonly categories = computed(() => [...new Set(this.datasets().map((d) => d.category))].sort());

  /** The catalog's category info (names, parents, aliases; ADR-0047); empty in older catalogs. */
  readonly categoryInfos = computed(() => this.catalog()?.categories ?? []);

  /** The filter entries: top-level categories, each followed by its children, only where datasets exist. */
  readonly categoryOptions = computed(() =>
    categoryOptions(this.categoryInfos(), this.categories()),
  );

  /** The published category a `?category=` value opens (an alias opens its category); null when unknown. */
  resolveCategory(id: string | null | undefined): string | null {
    const resolved =
      resolveCategory(id, this.categoryInfos()) ??
      (id && this.categories().includes(id) ? id : null);
    return resolved && this.categoryOptions().some((o) => o.id === resolved) ? resolved : null;
  }

  /** The category and its children: what a filter on it covers. */
  categoryScope(id: string): string[] {
    return categoryScope(id, this.categoryInfos());
  }

  /** A category's display name from the catalog ("Demographics"); the id when the catalog does not name it. */
  categoryName(id: string): string {
    return this.catalog()?.categories?.find((c) => c.id === id)?.name ?? id;
  }

  /**
   * The active country's headline indicators (KPIs, then rankings): the one reader seam for them (ADR-0065; dashboard,
   * the place page's link to Explore, the Compare, Correlation and Groups default pickers). The country content's tiles and
   * rankings (`content/<CC>.json`); a catalog of contract 3 has no content and carries its own (`countries[].featured`,
   * ADR-0029); undefined when neither is published.
   */
  readonly featured = computed<FeaturedIndicators | undefined>(() => {
    const dashboard = this.content.dashboard();
    return dashboard ? featuredOf(dashboard) : this.country()?.featured;
  });

  /**
   * What the dashboard features: the country content's tiles, rankings and coverage words (ADR-0063); for data without
   * it (contract 3), the catalog's headline indicators (ADR-0029) with an icon by category; nothing for a catalog
   * without either.
   */
  readonly dashboard = computed<DashboardContent>(() => {
    const published = this.content.dashboard();
    if (published) {
      return published;
    }
    const featured = this.country()?.featured;
    if (!featured) {
      return { kpis: [], rankings: [] };
    }
    const icon = (datasetId: string): IconName =>
      CATEGORY_ICONS[this.dataset(datasetId)?.category ?? ''] ?? 'show_chart';
    return {
      kpis: featured.kpis.map(({ datasetId, indicatorId, label, lag }) => ({
        ref: { datasetId, indicatorId },
        label,
        icon: icon(datasetId),
        lag,
      })),
      rankings: featured.rankings.map(({ datasetId, indicatorId, title, mode, lag }) => ({
        ref: { datasetId, indicatorId },
        title,
        mode,
        ...(lag === undefined ? {} : { lag }),
      })),
    };
  });

  readonly indicatorOptions = computed<IndicatorOption[]>(() =>
    this.datasets().flatMap((dataset) =>
      dataset.indicators.map((indicator) => {
        const ref = { datasetId: dataset.id, indicatorId: indicator.id };
        return { key: indicatorKey(ref), ref, dataset, indicator };
      }),
    ),
  );

  private readonly sourcesById = computed(
    () => new Map((this.catalog()?.sources ?? []).map((s) => [s.id, s] as const)),
  );

  dataset(id: string): DatasetInfo | undefined {
    return this.datasets().find((d) => d.id === id);
  }

  indicatorOption(ref: IndicatorRef | null | undefined): IndicatorOption | undefined {
    return ref
      ? this.indicatorOptions().find(
          (o) => o.ref.datasetId === ref.datasetId && o.ref.indicatorId === ref.indicatorId,
        )
      : undefined;
  }

  /** Source of the boundary polygons published for a level, when the catalog names one. */
  boundarySource(level: GeoLevel): SourceInfo | undefined {
    const id = this.country()?.boundarySources?.[level];
    return id ? this.sourcesById().get(id) : undefined;
  }

  /** Vector tiles of a level's boundaries (ADR-0016 amendment), when the catalog publishes them. */
  boundaryTiles(level: GeoLevel | null | undefined): BoundaryTiles | undefined {
    return level ? this.country()?.boundaryTiles?.[level] : undefined;
  }

  sources(ids: readonly string[]): SourceInfo[] {
    return ids.map((id) => this.sourcesById().get(id)).filter((s): s is SourceInfo => !!s);
  }
}
