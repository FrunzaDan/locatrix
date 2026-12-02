import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { CatalogStore } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { pearson } from '../../utils/stats';
import { parseIndicatorKey } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import {
  ScatterChartComponent,
  ScatterPoint,
} from '../charts/scatter-chart/scatter-chart.component';
import { IconComponent } from '../icon/icon.component';
import { IndicatorSelectComponent } from '../indicator-select/indicator-select.component';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { downloadCsv, slug } from '../../utils/export';
import { formatNumber, formatPeriod, formatValue } from '../../utils/format';
import { groupIndicators } from '../../utils/indicator-groups';
import { valueOf } from '../../utils/resource-value';

/** Level at which indicators are correlated (counties: the level shared by all Milestone 1 datasets). */
const LEVEL: GeoLevel = 'nuts3';

/** Conventional descriptive bands for |r| (Evans, 1996). Descriptive only, not a significance test. */
function strength(r: number): string {
  const a = Math.abs(r);
  const band =
    a < 0.2
      ? 'very weak'
      : a < 0.4
        ? 'weak'
        : a < 0.6
          ? 'moderate'
          : a < 0.8
            ? 'strong'
            : 'very strong';
  return `${band} ${r >= 0 ? 'positive' : 'negative'}`;
}

/** Pearson correlation between two indicators across counties, each at its own chosen period. */
@Component({
  selector: 'lx-correlation-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatFormFieldModule,
    MatSelectModule,
    MatSort,
    MatSortHeader,
    MatTableModule,
    IconComponent,
    IndicatorSelectComponent,
    ScatterChartComponent,
    SourceAttributionComponent,
    ViewStateComponent,
  ],
  templateUrl: './correlation-panel.component.html',
  styleUrl: './correlation-panel.component.scss',
})
export class CorrelationPanelComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);

  protected readonly groups = computed(() =>
    groupIndicators(this.catalog.indicatorOptions(), LEVEL),
  );
  private readonly keys = computed(() => this.groups().flatMap((g) => g.items.map((i) => i.value)));

  protected readonly xKey = linkedSignal<string | null>(() => this.keys()[0] ?? null);
  /** Defaults to an indicator from a different dataset than X, so the first view is a cross-dataset question. */
  protected readonly yKey = linkedSignal<string | null>(() => {
    const xDataset = parseIndicatorKey(this.xKey() ?? '')?.datasetId;
    return (
      this.keys().find((k) => parseIndicatorKey(k)?.datasetId !== xDataset) ??
      this.keys()[1] ??
      null
    );
  });

  protected readonly xOption = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.xKey() ?? '')),
  );
  protected readonly yOption = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.yKey() ?? '')),
  );
  protected readonly sources = computed(() =>
    this.catalog.sources([
      ...new Set([
        ...(this.xOption()?.dataset.sourceIds ?? []),
        ...(this.yOption()?.dataset.sourceIds ?? []),
      ]),
    ]),
  );

  protected readonly xIndex = rxResource({
    params: () => this.xOption()?.dataset.id,
    stream: ({ params }) => this.observations.index(params),
  });
  protected readonly yIndex = rxResource({
    params: () => this.yOption()?.dataset.id,
    stream: ({ params }) => this.observations.index(params),
  });

  private readonly counties = computed(() => this.geography.atLevel(LEVEL));
  private readonly countyIds = computed(() => new Set(this.counties().map((c) => c.id)));

  private readonly xPeriodList = computed(() => {
    const index = valueOf(this.xIndex);
    const o = this.xOption();
    return index && o && index.datasetId === o.dataset.id
      ? index.periods(o.indicator.id, this.countyIds()).slice().reverse()
      : [];
  });
  private readonly yPeriodList = computed(() => {
    const index = valueOf(this.yIndex);
    const o = this.yOption();
    return index && o && index.datasetId === o.dataset.id
      ? index.periods(o.indicator.id, this.countyIds()).slice().reverse()
      : [];
  });
  protected readonly xPeriods = computed(() =>
    this.xPeriodList().map((p) => ({ label: formatPeriod(p), value: p })),
  );
  protected readonly yPeriods = computed(() =>
    this.yPeriodList().map((p) => ({ label: formatPeriod(p), value: p })),
  );

  protected readonly xPeriod = linkedSignal<string[], string | undefined>({
    source: this.xPeriodList,
    computation: (periods, prev) =>
      prev?.value && periods.includes(prev.value) ? prev.value : periods[0],
  });
  protected readonly yPeriod = linkedSignal<string[], string | undefined>({
    source: this.yPeriodList,
    computation: (periods, prev) =>
      prev?.value && periods.includes(prev.value) ? prev.value : periods[0],
  });

  protected readonly points = computed<ScatterPoint[]>(() => {
    const xi = valueOf(this.xIndex);
    const yi = valueOf(this.yIndex);
    const xo = this.xOption();
    const yo = this.yOption();
    const xp = this.xPeriod();
    const yp = this.yPeriod();
    if (!xi || !yi || !xo || !yo || !xp || !yp) {
      return [];
    }
    const xs = xi.valuesAt(xo.indicator.id, xp, this.countyIds());
    const ys = yi.valuesAt(yo.indicator.id, yp, this.countyIds());
    return this.counties()
      .filter((c) => xs.has(c.id) && ys.has(c.id))
      .map((c) => ({ id: c.id, name: c.name, x: xs.get(c.id)!, y: ys.get(c.id)! }));
  });

  protected readonly tableColumns = ['name', 'x', 'y'];
  protected readonly tableSource = new MatTableDataSource<ScatterPoint>([]);
  private readonly sort = viewChild(MatSort);

  constructor() {
    effect(() => {
      this.tableSource.data = this.points();
    });
    effect(() => {
      this.tableSource.sort = this.sort() ?? null;
    });
  }

  protected readonly correlation = computed(() => {
    const points = this.points();
    return pearson(
      points.map((p) => p.x),
      points.map((p) => p.y),
    );
  });
  protected readonly strengthLabel = computed(() => {
    const c = this.correlation();
    return c ? strength(c.r) : '';
  });
  protected readonly bothTotals = computed(
    () =>
      this.xOption()?.indicator.aggregation === 'sum' &&
      this.yOption()?.indicator.aggregation === 'sum',
  );

  protected readonly xAxis = computed(() => {
    const o = this.xOption();
    return {
      label: `${o?.indicator.name ?? ''} (${formatPeriod(this.xPeriod())})`,
      unit: o?.indicator.unit ?? '',
      decimals: o?.indicator.decimals ?? 0,
    };
  });
  protected readonly yAxis = computed(() => {
    const o = this.yOption();
    return {
      label: `${o?.indicator.name ?? ''} (${formatPeriod(this.yPeriod())})`,
      unit: o?.indicator.unit ?? '',
      decimals: o?.indicator.decimals ?? 0,
    };
  });

  protected fixed(value: number, decimals: number): string {
    return formatNumber(value, decimals);
  }

  protected formatX(value: number): string {
    return formatValue(value, this.xAxis().unit, this.xAxis().decimals);
  }

  protected formatY(value: number): string {
    return formatValue(value, this.yAxis().unit, this.yAxis().decimals);
  }

  protected exportCsv(): void {
    const c = this.correlation();
    const rows: (string | number | null)[][] = this.points().map((p) => [p.id, p.name, p.x, p.y]);
    rows.push([`# Pearson r = ${c ? c.r.toFixed(4) : 'undefined'}; n = ${this.points().length}`]);
    rows.push([
      `# ${this.sources()
        .map((s) => s.attribution)
        .join(' | ')}`,
    ]);
    downloadCsv(
      `${slug(`${this.xOption()?.indicator.id}-vs-${this.yOption()?.indicator.id}`)}.csv`,
      [
        'geo_id',
        'county',
        `${this.xAxis().label} [${this.xAxis().unit}]`,
        `${this.yAxis().label} [${this.yAxis().unit}]`,
      ],
      rows,
    );
  }
}
