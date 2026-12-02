import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { catchError, forkJoin, map, of } from 'rxjs';
import { CatalogStore } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { headline, laggedPeriod, rankAt, rankChange } from '../../utils/insights';
import { ObservationIndex } from '../../utils/observation-index';
import { BarListComponent, BarListItem } from '../bar-list/bar-list.component';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../../constants/icons.constants';
import { KpiCardComponent } from '../kpi-card/kpi-card.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import {
  formatCompact,
  formatDate,
  formatDelta,
  formatNumber,
  formatPeriod,
  formatValue,
} from '../../utils/format';
import { DASHBOARD_KPIS, DASHBOARD_RANKINGS } from './dashboard-config';
import { valueOf } from '../../utils/resource-value';

interface KpiView {
  readonly label: string;
  readonly icon: IconName;
  readonly value: string;
  readonly delta: string;
  readonly caption: string;
}

interface RankingView {
  readonly title: string;
  readonly subtitle: string;
  readonly items: BarListItem[];
  readonly link: { readonly dataset: string; readonly indicator: string };
}

@Component({
  selector: 'lx-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeaderComponent,
    KpiCardComponent,
    BarListComponent,
    StatusTagComponent,
    ViewStateComponent,
    RouterLink,
    MatButton,
    IconComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);

  protected readonly datasets = this.catalog.datasets;
  protected readonly country = this.catalog.country;
  protected readonly catalogLoading = this.catalog.isLoading;
  protected readonly catalogError = this.catalog.error;

  private readonly featuredDatasetIds = computed(() =>
    [...new Set([...DASHBOARD_KPIS, ...DASHBOARD_RANKINGS].map((s) => s.ref.datasetId))].filter(
      (id) => !!this.catalog.dataset(id),
    ),
  );

  /** Observation indexes of featured datasets; a dataset that fails to load maps to null (shown as missing). */
  private readonly indexes = rxResource({
    params: () => (this.featuredDatasetIds().length > 0 ? this.featuredDatasetIds() : undefined),
    stream: ({ params: ids }) =>
      forkJoin(ids.map((id) => this.observations.index(id).pipe(catchError(() => of(null))))).pipe(
        map((list) => new Map<string, ObservationIndex | null>(ids.map((id, i) => [id, list[i]]))),
      ),
  });

  protected readonly loadingData = this.indexes.isLoading;

  private readonly countyIds = computed(
    () => new Set(this.geography.atLevel('nuts3').map((e) => e.id)),
  );

  protected readonly kpis = computed<KpiView[]>(() => {
    const indexes = valueOf(this.indexes);
    const countryId = this.geography.countryCode;
    if (!indexes) {
      return [];
    }
    return DASHBOARD_KPIS.flatMap((spec) => {
      const option = this.catalog.indicatorOption(spec.ref);
      const index = indexes.get(spec.ref.datasetId);
      const h =
        option && index
          ? headline(index, spec.ref.indicatorId, countryId, spec.lag, option.indicator.unit)
          : undefined;
      if (!option || !h) {
        return [];
      }
      const unit = option.indicator.unit;
      const value =
        unit === 'percent'
          ? `${formatNumber(h.value, 1)} %`
          : unit === 'persons'
            ? formatCompact(h.value)
            : formatValue(
                h.value,
                unit === 'EUR per inhabitant' ? 'EUR' : unit,
                option.indicator.decimals,
              );
      const sources = this.catalog
        .sources(option.dataset.sourceIds)
        .map((s) => s.name)
        .join(', ');
      return [
        {
          label: spec.label,
          icon: spec.icon,
          value,
          delta:
            h.delta === undefined
              ? ''
              : `${formatDelta(h.delta, h.deltaKind)} vs ${formatPeriod(h.comparePeriod)}`,
          caption: `${this.country()?.name ?? countryId} · ${formatPeriod(h.period)} · ${sources}`,
        },
      ];
    });
  });

  protected readonly coverage = computed(() => {
    const datasets = this.datasets();
    return {
      datasets: datasets.length,
      indicators: datasets.reduce((n, d) => n + d.indicators.length, 0),
      counties: this.geography.atLevel('nuts3').length,
      uats: this.geography.atLevel('lau').length,
    };
  });

  protected readonly rankings = computed<RankingView[]>(() => {
    const indexes = valueOf(this.indexes);
    if (!indexes) {
      return [];
    }
    const counties = this.countyIds();
    return DASHBOARD_RANKINGS.flatMap((spec) => {
      const option = this.catalog.indicatorOption(spec.ref);
      const index = indexes.get(spec.ref.datasetId);
      const period = index?.latestPeriod(spec.ref.indicatorId, counties);
      if (!option || !index || !period) {
        return [];
      }
      const link = { dataset: spec.ref.datasetId, indicator: spec.ref.indicatorId };
      if (spec.mode === 'value') {
        const ranked = rankAt(index, spec.ref.indicatorId, period, counties).slice(0, 5);
        return [
          {
            title: spec.title,
            subtitle: `${option.indicator.name}, ${formatPeriod(period)}`,
            link,
            items: ranked.map((r) => ({
              id: r.geoId,
              label: this.geography.name(r.geoId),
              value: r.value,
              display: formatValue(r.value, option.indicator.unit, option.indicator.decimals),
            })),
          },
        ];
      }
      const from = laggedPeriod(index, spec.ref.indicatorId, period, spec.lag ?? 1);
      if (!from) {
        return [];
      }
      const ranked = rankChange(index, spec.ref.indicatorId, from, period, counties);
      const selected = spec.mode === 'growth' ? ranked.slice(0, 5) : ranked.slice(-5).reverse();
      return [
        {
          title: spec.title,
          subtitle: `${option.indicator.name}, change ${formatPeriod(from)}–${formatPeriod(period)}`,
          link,
          items: selected.map((r) => ({
            id: r.geoId,
            label: this.geography.name(r.geoId),
            value: Math.abs(r.value),
            display: formatDelta(r.value, '%'),
          })),
        },
      ];
    });
  });

  protected readonly freshness = computed(() =>
    this.datasets().map((d) => ({
      id: d.id,
      title: d.title,
      status: d.status,
      latest: formatPeriod(d.periods.at(-1)),
      retrieved: formatDate(d.provenance.retrievedAt),
    })),
  );
}
