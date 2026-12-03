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
import { APP_CONFIG } from '../../constants/app-config.constants';
import { lowerFirst } from '../../utils/text';
import { valueOf } from '../../utils/resource-value';
import { changeFlags, valueFlag, ValueFlag, withFlag } from '../../utils/flags';
import { coverageGapCodes } from '../../utils/coverage-gaps';

interface KpiView {
  readonly label: string;
  readonly icon: IconName;
  readonly value: string;
  /** The source's flag on the shown value. */
  readonly flag: ValueFlag | null;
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
  /** Featured indicators of this deployment (`APP_CONFIG.countryContent`), never named here. */
  private readonly featured = inject(APP_CONFIG).countryContent.dashboard;

  protected readonly datasets = this.catalog.datasets;
  protected readonly country = this.catalog.country;
  protected readonly catalogLoading = this.catalog.isLoading;
  protected readonly catalogError = this.catalog.error;
  /** Numbers in the template follow the build's locale (utils/format.ts). */
  protected readonly formatNumber = formatNumber;

  private readonly featuredDatasetIds = computed(() =>
    [
      ...new Set([...this.featured.kpis, ...this.featured.rankings].map((s) => s.ref.datasetId)),
    ].filter((id) => !!this.catalog.dataset(id)),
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

  /** Places the rankings compare: the coarsest level whose boundaries the catalog publishes. */
  private readonly rankedIds = computed(() => {
    const level = this.catalog.boundaryLevels()[0];
    return new Set(level ? this.geography.atLevel(level).map((e) => e.id) : []);
  });

  /** "counties and municipalities": the published boundary levels, coarse first, for the page subtitle. */
  private readonly levelPlurals = computed(() =>
    this.catalog.boundaryLevels().map((l) => lowerFirst(this.catalog.levelPlural(l))),
  );
  protected readonly subtitle = computed(
    () =>
      `Official statistics harmonised to a single geographic reference: explore ${
        listInWords(this.levelPlurals()) || 'places'
      }, compare trends, and combine indicators.`,
  );

  protected readonly kpis = computed<KpiView[]>(() => {
    const indexes = valueOf(this.indexes);
    const countryId = this.geography.countryCode;
    if (!indexes) {
      return [];
    }
    return this.featured.kpis.flatMap((spec) => {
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
      const flagAt = (period: string | undefined) =>
        period && index
          ? valueFlag(option.dataset, index.flag(spec.ref.indicatorId, countryId, period))
          : null;
      return [
        {
          label: spec.label,
          icon: spec.icon,
          value,
          flag: flagAt(h.period),
          // The compared value's flag follows its period: "+3.2 % vs 2015 (estimated)".
          delta:
            h.delta === undefined
              ? ''
              : withFlag(
                  `${formatDelta(h.delta, h.deltaKind)} vs ${formatPeriod(h.comparePeriod)}`,
                  flagAt(h.comparePeriod),
                ),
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
      /** "42 counties · 3,181 municipalities (UAT)": places per published boundary level, coarse first. */
      places: this.catalog
        .boundaryLevels()
        .map(
          (l) =>
            `${formatNumber(this.geography.atLevel(l).length)} ${
              this.featured.coverageLabels?.[l] ?? lowerFirst(this.catalog.levelPlural(l))
            }`,
        )
        .join(' · '),
    };
  });

  protected readonly rankings = computed<RankingView[]>(() => {
    const indexes = valueOf(this.indexes);
    if (!indexes) {
      return [];
    }
    const places = this.rankedIds();
    return this.featured.rankings.flatMap((spec) => {
      const option = this.catalog.indicatorOption(spec.ref);
      const index = indexes.get(spec.ref.datasetId);
      const period = index?.latestPeriod(spec.ref.indicatorId, places);
      if (!option || !index || !period) {
        return [];
      }
      const link = { dataset: spec.ref.datasetId, indicator: spec.ref.indicatorId };
      const flagOf = (geoId: string, at: string) =>
        valueFlag(option.dataset, index.flag(spec.ref.indicatorId, geoId, at));
      if (spec.mode === 'value') {
        // Coverage gaps ("none mapped", ADR-0027) are not measured values: never listed as a real low or high.
        const ranked = rankAt(
          index,
          spec.ref.indicatorId,
          period,
          places,
          undefined,
          coverageGapCodes(option.dataset),
        ).slice(0, 5);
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
              flags: [flagOf(r.geoId, period)].filter((f): f is ValueFlag => f !== null),
            })),
          },
        ];
      }
      const from = laggedPeriod(index, spec.ref.indicatorId, period, spec.lag ?? 1);
      if (!from) {
        return [];
      }
      const ranked = rankChange(index, spec.ref.indicatorId, from, period, places);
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
            flags: changeFlags(
              { period: formatPeriod(from), flag: flagOf(r.geoId, from) },
              { period: formatPeriod(period), flag: flagOf(r.geoId, period) },
            ),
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

/** "a", "a and b", "a, b and c". */
function listInWords(items: readonly string[]): string {
  return items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
