import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { CatalogStore } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { groupIndicators } from '../../utils/indicator-groups';
import { ObservationStore } from '../../services/observation-store.service';
import { rankAt, rankOrder } from '../../utils/insights';
import { parseIndicatorKey } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { ChoroplethMapComponent, MapOverlay } from '../choropleth-map/choropleth-map.component';
import { IconComponent } from '../icon/icon.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { indicatorScale, verdictOf, verdictText } from '../../utils/color-scale';
import { downloadText, slug } from '../../utils/export';
import { formatPeriod, formatValue } from '../../utils/format';
import { featureBounds } from '../../utils/geometry';
import { lowerFirst } from '../../utils/text';
import { CATEGORICAL, CHART_INK } from '../../utils/palette';
import { LineSeries } from '../charts/line-chart/line-chart.component';
import { EntityDetail, EntityPanelComponent } from '../entity-panel/entity-panel.component';
import { GeoValueRow, GeoValueTableComponent } from '../geo-value-table/geo-value-table.component';
import { valueOf } from '../../utils/resource-value';

/**
 * Map Explorer: pick an indicator and period, map it by county or, where the dataset and the boundaries exist,
 * by municipality (UAT); inspect an entity's trend and drill into the municipalities of a county. Boundary levels
 * come from the catalog. Query params `dataset` + `indicator` (+ `level`) preselect the view (deep links).
 */
@Component({
  selector: 'lx-explore-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    MatTabsModule,
    IconComponent,
    PageHeaderComponent,
    ChoroplethMapComponent,
    EntityPanelComponent,
    GeoValueTableComponent,
    SourceAttributionComponent,
    ViewStateComponent,
  ],
  templateUrl: './explore.component.html',
  styleUrl: './explore.component.scss',
})
export class ExploreComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);

  /** Query params (router input binding). */
  readonly dataset = input<string>();
  readonly indicator = input<string>();
  readonly level = input<string>();

  private readonly map = viewChild(ChoroplethMapComponent);

  /** Levels with published boundaries, coarse first (counties, then municipalities). */
  private readonly boundaryLevels = computed<GeoLevel[]>(
    () =>
      this.catalog
        .country()
        ?.levels.filter((l) => l.hasBoundaries)
        .map((l) => l.id) ?? [],
  );
  private readonly coarseLevel = computed<GeoLevel | null>(() => this.boundaryLevels()[0] ?? null);
  private readonly fineLevel = computed<GeoLevel | null>(() => this.boundaryLevels()[1] ?? null);

  protected readonly category = signal<string | null>(null);
  protected readonly categories = this.catalog.categories;

  /** Indicators that can be mapped at the map level, grouped by dataset for the picker. */
  protected readonly indicatorGroups = computed(() => {
    const category = this.category();
    const options = this.catalog
      .indicatorOptions()
      .filter((o) => !category || o.dataset.category === category);
    const coarse = this.coarseLevel();
    return coarse ? groupIndicators(options, coarse) : [];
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

  /** Whether the selected dataset has values at the fine level, so it can be mapped by municipality. */
  protected readonly fineAvailable = computed(() => {
    const fine = this.fineLevel();
    return !!fine && (this.option()?.dataset.geoLevels.includes(fine) ?? false);
  });

  /** Level chosen with the switch (or the `level` query param); used only when the dataset has it. */
  protected readonly requestedLevel = linkedSignal<GeoLevel | null>(() => {
    const requested = this.level();
    return this.boundaryLevels().find((l) => l === requested) ?? this.coarseLevel();
  });
  protected readonly mapLevel = computed<GeoLevel | null>(() =>
    this.requestedLevel() === this.fineLevel() && this.fineAvailable()
      ? this.fineLevel()
      : this.coarseLevel(),
  );
  protected readonly isFine = computed(
    () => !!this.fineLevel() && this.mapLevel() === this.fineLevel(),
  );
  protected readonly levelOptions = computed(() =>
    this.boundaryLevels().map((id) => ({
      id,
      label: this.levelName(id),
      disabled: id === this.fineLevel() && !this.fineAvailable(),
    })),
  );

  protected readonly boundaries = rxResource({
    params: () => this.mapLevel() ?? undefined,
    stream: ({ params }) => this.geography.boundaries(params),
  });
  /** County borders drawn over the municipality fill. */
  private readonly coarseBoundaries = rxResource({
    params: () => (this.isFine() ? (this.coarseLevel() ?? undefined) : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly overlay = computed<MapOverlay | null>(() => {
    const coarse = valueOf(this.coarseBoundaries);
    return this.isFine() && coarse
      ? {
          boundaries: coarse,
          color: '#3c4043',
          width: 1.2,
          attribution: this.attributionFor(this.coarseLevel()),
        }
      : null;
  });
  protected readonly index = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.index(params),
  });

  protected readonly boundaryCollection = computed(() => valueOf(this.boundaries));

  /** Places drawn on the map (counties or municipalities). */
  private readonly places = computed(() => {
    const level = this.mapLevel();
    return level ? this.geography.atLevel(level) : [];
  });
  private readonly placeIds = computed(() => new Set(this.places().map((c) => c.id)));

  protected readonly periods = computed(() => {
    const index = valueOf(this.index);
    const option = this.option();
    if (!index || !option || index.datasetId !== option.dataset.id) {
      return [];
    }
    return index.periods(option.indicator.id, this.placeIds()).slice().reverse();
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

  /** Selected place; cleared when the map level changes. */
  protected readonly selectedId = linkedSignal<GeoLevel | null, string | null>({
    source: this.mapLevel,
    computation: () => null,
  });

  protected readonly values = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    return index && option && period
      ? index.valuesAt(option.indicator.id, period, this.placeIds())
      : new Map();
  });

  /** Better/worse around the national value for indicators with a direction (ADR-0015), else neutral quantiles. */
  protected readonly scale = computed(() =>
    indicatorScale([...this.values().values()], this.option()?.indicator.direction, {
      value: this.nationalValue(),
      label: this.countryName(),
    }),
  );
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
    const ranked = rankAt(
      index,
      option.indicator.id,
      period,
      this.placeIds(),
      option.indicator.direction,
    );
    const rankById = new Map(ranked.map((r, i) => [r.geoId, i + 1]));
    const fine = this.isFine();
    return this.places().map((c) => ({
      id: c.id,
      name: c.name,
      detail: fine ? this.placeDetail(c.id) : undefined,
      value: this.values().get(c.id) ?? null,
      rank: rankById.get(c.id) ?? null,
    }));
  });

  /** Municipality values inside the selected county (county map), when the dataset has them. */
  protected readonly hasUatData = computed(() => this.fineAvailable() && !this.isFine());
  protected readonly uatRows = computed<GeoValueRow[]>(() => {
    const countyId = this.selectedId();
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    const fine = this.fineLevel();
    if (!countyId || !index || !option || !period || !this.hasUatData() || !fine) {
      return [];
    }
    const uats = this.geography.children(countyId).filter((e) => e.level === fine);
    const ranked = rankAt(
      index,
      option.indicator.id,
      period,
      uats.map((u) => u.id),
      option.indicator.direction,
    );
    const rankById = new Map(ranked.map((r, i) => [r.geoId, i + 1]));
    return uats.map((u) => ({
      id: u.id,
      name: u.name,
      detail: this.placeDetail(u.id, false),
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
    const value = this.values().get(entity.id);
    const nationalValue = this.nationalValue();
    const direction = option.indicator.direction;
    const comparison =
      direction && value !== undefined && nationalValue !== undefined && entity.id !== country?.id
        ? { verdict: verdictOf(value, nationalValue, direction), national: nationalValue }
        : undefined;
    return {
      id: entity.id,
      name: entity.name,
      levelLabel: this.levelName(entity.level),
      context: entity.level === this.fineLevel() ? this.placeDetail(entity.id) : undefined,
      value,
      comparison: comparison && {
        verdict: comparison.verdict,
        text: `${verdictText(comparison.verdict, this.countryName())} (${this.formatFn()(comparison.national)})`,
      },
      rank: row?.rank ?? undefined,
      of: this.values().size,
      series,
    };
  });

  protected readonly countryName = computed(
    () => this.geography.country()?.name ?? this.geography.countryCode,
  );
  protected readonly periodLabel = computed(() => formatPeriod(this.period()));
  /** What rank 1 means for the mapped indicator (ADR-0015). */
  protected readonly rankOrder = computed(() => rankOrder(this.option()?.indicator.direction));
  protected readonly legendTitle = computed(() => {
    const o = this.option();
    return o ? `${o.indicator.name}, ${this.periodLabel()}` : '';
  });
  protected readonly levelNoun = computed(() => lowerFirst(this.levelName(this.mapLevel())));
  protected readonly placesLabel = computed(() => (this.isFine() ? 'Municipalities' : 'Counties'));

  protected readonly selectedCountyName = computed(
    () => this.geography.entity(this.selectedId())?.name ?? '',
  );
  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  protected readonly boundaryAttribution = computed(() => this.attributionFor(this.mapLevel()));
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

  /** From the table: select the place and, for small areas, bring it into view. */
  protected selectFromTable(id: string): void {
    this.selectEntity(id);
    const feature = valueOf(this.boundaries)?.features.find((f) => f.id === id);
    const bounds =
      feature && this.isFine() && this.selectedId() === id ? featureBounds(feature) : null;
    if (bounds) {
      this.map()?.fitBox(bounds, 48, 11);
    }
  }

  protected setLevel(level: GeoLevel): void {
    this.requestedLevel.set(level);
  }

  protected levelName(level: GeoLevel | null | undefined): string {
    return this.catalog.country()?.levels.find((l) => l.id === level)?.name ?? level ?? '';
  }

  private attributionFor(level: GeoLevel | null): string {
    return (level && this.catalog.boundarySource(level)?.attribution) || '';
  }

  /** "Comună · rural · Cluj" for a municipality (its county when asked). */
  private placeDetail(id: string, withParent = true): string {
    const e = this.geography.entity(id);
    if (!e) {
      return '';
    }
    const parent = withParent ? this.geography.entity(e.parentId)?.name : undefined;
    const area = e.urban === undefined ? undefined : e.urban ? 'urban' : 'rural';
    return [e.kind, area, parent].filter(Boolean).join(' · ');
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
          this.overlay()?.attribution ?? '',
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
