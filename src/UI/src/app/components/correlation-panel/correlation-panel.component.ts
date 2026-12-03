import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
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
import { settledFor, valueOf } from '../../utils/resource-value';
import { sameYearsRequest, yearsRequest } from '../../utils/dataset-outline';
import {
  Choice,
  choiceNotice,
  CorrelationUrlState,
  PanelUrlReport,
  resolveChoice,
} from '../../utils/analytics-url-state';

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

/**
 * Pearson correlation between two indicators across counties, each at its own chosen period. The state comes from
 * the page's query parameters (`x`, `xperiod`, `y`, `yperiod`) and goes back through `stateChange`.
 */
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

  /** Query parameters: indicator keys (`<dataset>/<indicator>`) and periods of both axes. */
  readonly x = input<string>();
  readonly xperiod = input<string>();
  readonly y = input<string>();
  readonly yperiod = input<string>();
  /** The resolved state, emitted once both axes' observations are loaded and whenever it changes. */
  readonly stateChange = output<PanelUrlReport<CorrelationUrlState>>();

  protected readonly groups = computed(() =>
    groupIndicators(this.catalog.indicatorOptions(), LEVEL),
  );
  private readonly keys = computed(() => this.groups().flatMap((g) => g.items.map((i) => i.value)));

  private readonly xChoice = computed(() =>
    resolveChoice(this.x(), this.keys(), this.keys()[0] ?? null),
  );
  protected readonly xKey = linkedSignal<string | null>(() => this.xChoice().value);
  /** Defaults to an indicator from a different dataset than X, so the first view is a cross-dataset question. */
  private readonly yChoice = computed(() => {
    const xDataset = parseIndicatorKey(this.xKey() ?? '')?.datasetId;
    const fallback =
      this.keys().find((k) => parseIndicatorKey(k)?.datasetId !== xDataset) ??
      this.keys()[1] ??
      null;
    return resolveChoice(this.y(), this.keys(), fallback);
  });
  protected readonly yKey = linkedSignal<string | null>(() => this.yChoice().value);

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

  /** Which periods each axis has by county; for a dataset published per year, without loading its rows. */
  protected readonly xOutline = rxResource({
    params: () => this.xOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  protected readonly yOutline = rxResource({
    params: () => this.yOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /** Each axis's observations: only the chosen period's year of a dataset published per year (ADR-0009 amendment). */
  private readonly xRequest = computed(
    () => yearsRequest(valueOf(this.xOutline), this.xOption()?.dataset.id, [this.xPeriod()]),
    { equal: sameYearsRequest },
  );
  private readonly yRequest = computed(
    () => yearsRequest(valueOf(this.yOutline), this.yOption()?.dataset.id, [this.yPeriod()]),
    { equal: sameYearsRequest },
  );
  protected readonly xIndex = rxResource({
    params: () => this.xRequest(),
    stream: ({ params }) => this.observations.request(params),
  });
  protected readonly yIndex = rxResource({
    params: () => this.yRequest(),
    stream: ({ params }) => this.observations.request(params),
  });

  private readonly counties = computed(() => this.geography.atLevel(LEVEL));
  private readonly countyIds = computed(() => new Set(this.counties().map((c) => c.id)));

  private readonly xPeriodList = computed(() => {
    const outline = valueOf(this.xOutline);
    const o = this.xOption();
    return outline && o && outline.datasetId === o.dataset.id
      ? outline.periods(o.indicator.id, LEVEL, this.countyIds()).slice().reverse()
      : [];
  });
  private readonly yPeriodList = computed(() => {
    const outline = valueOf(this.yOutline);
    const o = this.yOption();
    return outline && o && outline.datasetId === o.dataset.id
      ? outline.periods(o.indicator.id, LEVEL, this.countyIds()).slice().reverse()
      : [];
  });
  protected readonly xPeriods = computed(() =>
    this.xPeriodList().map((p) => ({ label: formatPeriod(p), value: p })),
  );
  protected readonly yPeriods = computed(() =>
    this.yPeriodList().map((p) => ({ label: formatPeriod(p), value: p })),
  );

  /**
   * The requested period if the indicator has county values for it, else the latest. The URL echoes the chosen
   * period, so it is kept when the indicator changes if the new one has it.
   */
  private readonly xPeriodChoice = computed(() =>
    this.periodChoice(this.xperiod(), this.xPeriodList(), !!this.xOutline.error()),
  );
  private readonly yPeriodChoice = computed(() =>
    this.periodChoice(this.yperiod(), this.yPeriodList(), !!this.yOutline.error()),
  );
  protected readonly xPeriod = linkedSignal<string | undefined>(
    () => this.xPeriodChoice().value ?? undefined,
  );
  protected readonly yPeriod = linkedSignal<string | undefined>(
    () => this.yPeriodChoice().value ?? undefined,
  );

  /** Both axes' observations are loaded (or failed) for the chosen indicators. */
  private readonly ready = computed(() => {
    const x = this.xOption()?.dataset.id;
    const y = this.yOption()?.dataset.id;
    return (
      !!this.catalog.catalog() &&
      this.geography.entities().length > 0 &&
      (!x || settledFor(x, this.xOutline, this.xIndex)) &&
      (!y || settledFor(y, this.yOutline, this.yIndex))
    );
  });
  /** Last state sent to the page: parameters that merely echo it are not reported again (see notices). */
  private lastEmitted: CorrelationUrlState | null = null;

  protected readonly points = computed<ScatterPoint[]>(() => {
    const xi = valueOf(this.xIndex);
    const yi = valueOf(this.yIndex);
    const xo = this.xOption();
    const yo = this.yOption();
    const xp = this.xPeriod();
    const yp = this.yPeriod();
    if (!xi || !yi || !xo || !yo || !xp || !yp || !xi.holds(xp) || !yi.holds(yp)) {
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
      if (!this.ready()) {
        return;
      }
      const query = { x: this.x(), xperiod: this.xperiod(), y: this.y(), yperiod: this.yperiod() };
      const state: CorrelationUrlState = {
        x: this.xKey(),
        xPeriod: this.xPeriod() ?? null,
        y: this.yKey(),
        yPeriod: this.yPeriod() ?? null,
      };
      const notices = this.notices();
      untracked(() => {
        this.lastEmitted = state;
        this.stateChange.emit({ state, notices, query });
      });
    });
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

  private periodChoice(
    requested: string | undefined,
    periods: readonly string[],
    failed: boolean,
  ): Choice<string> {
    // Without observations nothing can be checked: keep the request so the link survives a failed load.
    return failed
      ? { value: requested ?? null, rejected: null }
      : resolveChoice(requested, periods, periods[0] ?? null);
  }

  /**
   * Why parts of the URL were not used. A parameter that equals what this panel last emitted is the echo of the
   * user's own choice (e.g. a period the newly chosen indicator lacks) and is not reported.
   */
  private notices(): string[] {
    const last = untracked(() => this.lastEmitted);
    const notices: string[] = [];
    const axis = (
      name: string,
      key: Choice<string>,
      lastKey: string | null | undefined,
      period: Choice<string>,
      lastPeriod: string | null | undefined,
      indicator: string | undefined,
    ) => {
      if (key.rejected && key.rejected !== lastKey) {
        notices.push(
          choiceNotice(`indicator for the ${name} axis`, key.rejected, this.label(key.value)),
        );
      }
      if (period.rejected && period.rejected !== lastPeriod) {
        notices.push(
          period.value
            ? `${indicator ?? 'The indicator'} has no county values for “${period.rejected}”; showing ${formatPeriod(period.value)} instead.`
            : `${indicator ?? 'The indicator'} has no county values for “${period.rejected}”.`,
        );
      }
    };
    axis(
      'X',
      this.xChoice(),
      last?.x,
      this.xPeriodChoice(),
      last?.xPeriod,
      this.xOption()?.indicator.name,
    );
    axis(
      'Y',
      this.yChoice(),
      last?.y,
      this.yPeriodChoice(),
      last?.yPeriod,
      this.yOption()?.indicator.name,
    );
    return notices;
  }

  private label(key: string | null): string | null {
    const o = this.catalog.indicatorOption(parseIndicatorKey(key ?? ''));
    return o ? `${o.indicator.name} (${o.dataset.title})` : null;
  }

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
