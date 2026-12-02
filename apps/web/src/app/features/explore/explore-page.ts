import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { CatalogStore } from '../../data-access/catalog-store';
import { GeographyStore } from '../../data-access/geography-store';
import { groupIndicators } from '../../data-access/indicator-groups';
import { ObservationStore } from '../../data-access/observation-store';
import { rankAt } from '../../domain/analytics/insights';
import { parseIndicatorKey } from '../../domain/models/catalog';
import { ChoroplethMap } from '../../shared/ui/choropleth-map';
import { Icon } from '../../shared/ui/icon';
import { PageHeader } from '../../shared/ui/page-header';
import { SourceAttribution } from '../../shared/ui/source-attribution';
import { ViewState } from '../../shared/ui/view-state';
import { quantileScale } from '../../shared/util/color-scale';
import { downloadText, slug } from '../../shared/util/export';
import { formatPeriod, formatValue } from '../../shared/util/format';
import { CATEGORICAL, CHART_INK } from '../../shared/util/palette';
import { LineSeries } from '../../shared/ui/charts/line-chart';
import { EntityDetail, EntityPanel } from './entity-panel';
import { GeoValueRow, GeoValueTable } from './geo-value-table';
import { valueOf } from '../../data-access/resource-value';

/** Map level used for the choropleth in Milestone 1 (the only level with published boundaries). */
const MAP_LEVEL = 'nuts3' as const;

/**
 * Map Explorer: pick an indicator and period, see counties on a choropleth, inspect an entity's trend,
 * and drill into municipalities (UAT) where the dataset has them. State lives in signals; query params
 * `dataset` + `indicator` preselect an indicator (deep links from Dashboard/Datasets).
 */
@Component({
  selector: 'lx-explore-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatButton,
    MatFormFieldModule,
    MatSelectModule,
    MatTabsModule,
    Icon,
    PageHeader,
    ChoroplethMap,
    EntityPanel,
    GeoValueTable,
    SourceAttribution,
    ViewState,
  ],
  templateUrl: './explore-page.html',
  styleUrl: './explore-page.scss',
})
export class ExplorePage {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);

  /** Query params (router input binding). */
  readonly dataset = input<string>();
  readonly indicator = input<string>();

  protected readonly category = signal<string | null>(null);
  protected readonly categories = this.catalog.categories;

  /** Indicators that can be mapped at the map level, grouped by dataset for the picker. */
  protected readonly indicatorGroups = computed(() => {
    const category = this.category();
    const options = this.catalog
      .indicatorOptions()
      .filter((o) => !category || o.dataset.category === category);
    return groupIndicators(options, MAP_LEVEL);
  });

  protected readonly indicatorKey = linkedSignal<string | null>(() => {
    const fromQuery =
      this.dataset() && this.indicator() ? `${this.dataset()}/${this.indicator()}` : null;
    const available = this.indicatorGroups().flatMap((g) => g.items.map((i) => i.value));
    return fromQuery && available.includes(fromQuery) ? fromQuery : (available[0] ?? null);
  });

  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  protected readonly sources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );

  protected readonly boundaries = rxResource({
    stream: () => this.geography.boundaries(MAP_LEVEL),
  });
  protected readonly index = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.index(params),
  });

  protected readonly boundaryCollection = computed(() => valueOf(this.boundaries));

  private readonly counties = computed(() => this.geography.atLevel(MAP_LEVEL));
  private readonly countyIds = computed(() => new Set(this.counties().map((c) => c.id)));

  protected readonly periods = computed(() => {
    const index = valueOf(this.index);
    const option = this.option();
    if (!index || !option || index.datasetId !== option.dataset.id) {
      return [];
    }
    return index.periods(option.indicator.id, this.countyIds()).slice().reverse();
  });
  protected readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ label: formatPeriod(p), value: p })),
  );

  /** Keeps the chosen period when switching indicators if it exists there, otherwise jumps to the latest. */
  protected readonly period = linkedSignal<string[], string | undefined>({
    source: this.periods,
    computation: (periods, previous) =>
      previous && periods.includes(previous.value ?? '') ? previous.value : periods[0],
  });

  protected readonly selectedId = signal<string | null>(null);

  protected readonly values = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    return index && option && period
      ? index.valuesAt(option.indicator.id, period, this.countyIds())
      : new Map();
  });

  protected readonly scale = computed(() => quantileScale([...this.values().values()]));
  protected readonly formatFn = computed(() => {
    const option = this.option();
    return (v: number) =>
      formatValue(v, option?.indicator.unit ?? '', option?.indicator.decimals ?? 0);
  });

  protected readonly rankingRows = computed<GeoValueRow[]>(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    if (!index || !option || !period) {
      return [];
    }
    const ranked = rankAt(index, option.indicator.id, period, this.countyIds());
    const rankById = new Map(ranked.map((r, i) => [r.geoId, i + 1]));
    return this.counties().map((c) => ({
      id: c.id,
      name: c.name,
      value: this.values().get(c.id) ?? null,
      rank: rankById.get(c.id) ?? null,
    }));
  });

  /** Municipality values inside the selected county, when the dataset is published at LAU level. */
  protected readonly hasUatData = computed(
    () => this.option()?.dataset.geoLevels.includes('lau') ?? false,
  );
  protected readonly uatRows = computed<GeoValueRow[]>(() => {
    const countyId = this.selectedId();
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    if (!countyId || !index || !option || !period || !this.hasUatData()) {
      return [];
    }
    const uats = this.geography.children(countyId).filter((e) => e.level === 'lau');
    const ranked = rankAt(
      index,
      option.indicator.id,
      period,
      uats.map((u) => u.id),
    );
    const rankById = new Map(ranked.map((r, i) => [r.geoId, i + 1]));
    return uats.map((u) => ({
      id: u.id,
      name: u.name,
      detail: [u.kind, u.urban ? 'urban' : 'rural'].filter(Boolean).join(' · '),
      value: index.value(option.indicator.id, u.id, period) ?? null,
      rank: rankById.get(u.id) ?? null,
    }));
  });

  protected readonly tab = linkedSignal<string | null, string>({
    source: this.selectedId,
    // Clearing the selection returns to the county ranking; otherwise the user's tab choice is kept.
    computation: (id, previous) => (id ? (previous?.value ?? 'ranking') : 'ranking'),
  });

  protected readonly nationalValue = computed(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    return index && option && period
      ? index.value(option.indicator.id, this.geography.countryCode, period)
      : undefined;
  });

  protected readonly selectedDetail = computed<EntityDetail | null>(() => {
    const id = this.selectedId();
    const entity = this.geography.entity(id);
    const index = valueOf(this.index);
    const option = this.option();
    if (!entity || !index || !option) {
      return null;
    }
    const series: LineSeries[] = [
      {
        id: entity.id,
        name: entity.name,
        color: CATEGORICAL[0],
        points: index.series(option.indicator.id, entity.id),
      },
    ];
    // For non-additive measures (rates, per-capita) the national value is a meaningful reference line.
    const country = this.geography.country();
    const national = index.series(option.indicator.id, this.geography.countryCode);
    if (option.indicator.aggregation === 'none' && national.length > 0 && country) {
      series.push({
        id: country.id,
        name: country.name,
        color: CHART_INK.secondary,
        points: national,
      });
    }
    const row = this.rankingRows().find((r) => r.id === entity.id);
    return {
      id: entity.id,
      name: entity.name,
      levelLabel:
        this.catalog.country()?.levels.find((l) => l.id === entity.level)?.name ?? entity.level,
      value: this.values().get(entity.id),
      rank: row?.rank ?? undefined,
      of: this.values().size,
      series,
    };
  });

  protected readonly countryName = computed(
    () => this.geography.country()?.name ?? this.geography.countryCode,
  );
  protected readonly periodLabel = computed(() => formatPeriod(this.period()));
  protected readonly legendTitle = computed(() => {
    const o = this.option();
    return o ? `${o.indicator.name}, ${this.periodLabel()}` : '';
  });

  protected readonly selectedCountyName = computed(
    () => this.geography.entity(this.selectedId())?.name ?? '',
  );
  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  protected readonly boundaryAttribution = computed(
    () => this.catalog.boundarySource(MAP_LEVEL)?.attribution ?? '',
  );
  protected readonly exportContext = computed(() => {
    const o = this.option();
    return o
      ? `${o.dataset.title}; ${o.indicator.name}; ${formatPeriod(this.period())}; ${this.sources()
          .map((s) => s.attribution)
          .join(' | ')}`
      : '';
  });
  protected readonly exportName = computed(
    () => `${this.option()?.indicator.id ?? 'indicator'}-${this.period() ?? ''}`,
  );

  protected selectEntity(id: string): void {
    this.selectedId.update((current) => (current === id ? null : id));
  }

  protected setCategory(category: string | null): void {
    this.category.set(category);
  }

  /** Exports the current choropleth as GeoJSON (boundaries + value), with attribution in the collection metadata. */
  protected exportGeoJson(): void {
    const boundaries = valueOf(this.boundaries);
    const option = this.option();
    if (!boundaries || !option) {
      return;
    }
    const collection = {
      type: 'FeatureCollection',
      metadata: {
        dataset: option.dataset.id,
        indicator: option.indicator.id,
        unit: option.indicator.unit,
        period: this.period(),
        attribution: [
          ...this.sources().map((s) => s.attribution),
          this.boundaryAttribution(),
        ].filter(Boolean),
      },
      features: boundaries.features.map((f) => ({
        ...f,
        properties: { ...f.properties, value: this.values().get(f.id) ?? null },
      })),
    };
    downloadText(
      `${slug(this.exportName())}.geojson`,
      JSON.stringify(collection),
      'application/geo+json',
    );
  }
}
