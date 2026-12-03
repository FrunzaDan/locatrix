import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  BoundaryTiles,
  CountryInfo,
  DatasetInfo,
  IndicatorDefinition,
  IndicatorRef,
  OverlayInfo,
  SourceInfo,
} from '../interfaces/catalog';
import { GeoLevel } from '../interfaces/geography';
import { APP_CONFIG } from '../constants/app-config.constants';
import { LocatrixDataSource } from './data-source.service';
import { valueOf } from '../utils/resource-value';

/** An indicator together with its dataset, for pickers and labels. */
export interface IndicatorOption {
  readonly key: string;
  readonly ref: IndicatorRef;
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
}

/** Catalog state as signals. Loaded once and shared app-wide. */
@Injectable({ providedIn: 'root' })
export class CatalogStore {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly config = inject(APP_CONFIG);

  readonly resource = rxResource({ stream: () => this.dataSource.catalog() });

  readonly catalog = computed(() => valueOf(this.resource));
  readonly isLoading = this.resource.isLoading;
  readonly error = this.resource.error;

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
   * A level's plural display name ("Counties"), from the deployment's `countryContent` since the catalog publishes
   * only the singular; the catalog name when none is configured.
   */
  levelPlural(level: GeoLevel | null | undefined): string {
    return (level && this.config.countryContent.levelPlurals[level]) || this.levelName(level);
  }

  readonly categories = computed(() => [...new Set(this.datasets().map((d) => d.category))].sort());

  readonly indicatorOptions = computed<IndicatorOption[]>(() =>
    this.datasets().flatMap((dataset) =>
      dataset.indicators.map((indicator) => ({
        key: `${dataset.id}/${indicator.id}`,
        ref: { datasetId: dataset.id, indicatorId: indicator.id },
        dataset,
        indicator,
      })),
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
