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
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { CatalogStore } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { pearson } from '../../utils/stats';
import { mergeGaps, splitCoverageGaps } from '../../utils/coverage-gaps';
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
import { APP_CONFIG } from '../../constants/app-config.constants';
import { creditLines, credits, datasetCredit } from '../../utils/download-credits';
import { lowerFirst } from '../../utils/text';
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
 * Pearson correlation between two indicators across the places of one level, each at its own chosen period. The
 * levels come from the catalog: those with boundaries (as on the map), and of them the ones both indicators are
 * published at; the coarsest is the default. The state comes from the page's query parameters (`x`, `xperiod`, `y`,
 * `yperiod`, `level`) and goes back through `stateChange`.
 */
@Component({
  selector: 'lx-correlation-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatButtonToggleModule,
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
  private readonly appName = inject(APP_CONFIG).appName;

  /** Query parameters: indicator keys (`<dataset>/<indicator>`) and periods of both axes, and the level of places. */
  readonly x = input<string>();
  readonly xperiod = input<string>();
  readonly y = input<string>();
  readonly yperiod = input<string>();
  readonly level = input<string>();
  /** The resolved state, emitted once both axes' observations are loaded and whenever it changes. */
  readonly stateChange = output<PanelUrlReport<CorrelationUrlState>>();

  /** Levels whose places can be correlated: those with boundaries in the catalog, coarse first. */
  private readonly comparableLevels = this.catalog.boundaryLevels;
  /** Indicators of the datasets published at one of those levels. */
  protected readonly groups = computed(() =>
    groupIndicators(this.catalog.indicatorOptions(), this.comparableLevels()),
  );
  private readonly keys = computed(() => this.groups().flatMap((g) => g.items.map((i) => i.value)));

  private readonly xChoice = computed(() =>
    resolveChoice(this.x(), this.keys(), this.keys()[0] ?? null),
  );
  protected readonly xKey = linkedSignal<string | null>(() => this.xChoice().value);
  /**
   * Defaults to an indicator from a different dataset than X that shares a level with it, so the first view is a
   * cross-dataset question.
   */
  private readonly yChoice = computed(() => {
    const x = this.catalog.indicatorOption(parseIndicatorKey(this.xKey() ?? ''));
    const levels = this.comparableLevels().filter((l) => x?.dataset.geoLevels.includes(l));
    const dataset = (k: string) => this.catalog.indicatorOption(parseIndicatorKey(k))?.dataset;
    const shares = (k: string) => levels.some((l) => dataset(k)?.geoLevels.includes(l));
    const fallback =
      this.keys().find((k) => dataset(k)?.id !== x?.dataset.id && shares(k)) ??
      this.keys().find((k) => k !== this.xKey() && shares(k)) ??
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

  /** Comparable levels both indicators are published at, coarse first. */
  private readonly sharedLevels = computed(() => {
    const x = this.xOption()?.dataset.geoLevels ?? [];
    const y = this.yOption()?.dataset.geoLevels ?? [];
    return this.comparableLevels().filter((l) => x.includes(l) && y.includes(l));
  });
  /** The requested level if both indicators have it, else the coarsest they share. */
  private readonly levelChoice = computed(() =>
    resolveChoice(this.level(), this.sharedLevels(), this.sharedLevels()[0] ?? null),
  );
  protected readonly chosenLevel = linkedSignal<GeoLevel | null>(() => this.levelChoice().value);
  /** The level switch: every comparable level, those the indicators do not share disabled. */
  protected readonly levelOptions = computed(() =>
    this.comparableLevels().map((id) => ({
      id,
      label: this.levelName(id),
      disabled: !this.sharedLevels().includes(id),
    })),
  );
  /** Why levels are greyed out, in words next to them (a disabled option shows no tooltip and takes no focus). */
  protected readonly levelHint = computed(() => {
    const off = this.levelOptions().filter((l) => l.disabled);
    return off.length > 0
      ? `The two indicators are not both published by ${off.map((l) => lowerFirst(l.label)).join(' or ')}.`
      : null;
  });
  /** The catalog's level name inside a sentence ("county"), for sentences about the places correlated. */
  protected readonly levelNoun = computed(() => lowerFirst(this.levelName(this.chosenLevel())));

  /** Which periods each axis has at the level; for a dataset published per year, without loading its rows. */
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

  private readonly places = computed(() => {
    const level = this.chosenLevel();
    return level ? this.geography.atLevel(level) : [];
  });
  private readonly placeIds = computed(() => new Set(this.places().map((c) => c.id)));

  private readonly xPeriodList = computed(() => {
    const outline = valueOf(this.xOutline);
    const o = this.xOption();
    const level = this.chosenLevel();
    return outline && o && level && outline.datasetId === o.dataset.id
      ? outline.periods(o.indicator.id, level, this.placeIds()).slice().reverse()
      : [];
  });
  private readonly yPeriodList = computed(() => {
    const outline = valueOf(this.yOutline);
    const o = this.yOption();
    const level = this.chosenLevel();
    return outline && o && level && outline.datasetId === o.dataset.id
      ? outline.periods(o.indicator.id, level, this.placeIds()).slice().reverse()
      : [];
  });
  protected readonly xPeriods = computed(() =>
    this.xPeriodList().map((p) => ({ label: formatPeriod(p), value: p })),
  );
  protected readonly yPeriods = computed(() =>
    this.yPeriodList().map((p) => ({ label: formatPeriod(p), value: p })),
  );

  /**
   * The requested period if the indicator has values at the level for it, else the latest. The URL echoes the chosen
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
    // Coverage gaps ("none mapped", ADR-0027) are not measurements: left out of the correlation (see `gapsLeftOut`).
    const xs = this.xSplit().measured;
    const ys = this.ySplit().measured;
    return this.places()
      .filter((c) => xs.has(c.id) && ys.has(c.id))
      .map((c) => ({ id: c.id, name: c.name, x: xs.get(c.id)!, y: ys.get(c.id)! }));
  });

  private readonly xSplit = computed(() => {
    const index = valueOf(this.xIndex);
    const option = this.xOption();
    const period = this.xPeriod();
    return splitCoverageGaps(
      index && option && period && index.holds(period)
        ? index.valuesAt(option.indicator.id, period, this.placeIds())
        : new Map(),
      index,
      option?.dataset,
      option?.indicator.id,
      period,
    );
  });
  private readonly ySplit = computed(() => {
    const index = valueOf(this.yIndex);
    const option = this.yOption();
    const period = this.yPeriod();
    return splitCoverageGaps(
      index && option && period && index.holds(period)
        ? index.valuesAt(option.indicator.id, period, this.placeIds())
        : new Map(),
      index,
      option?.dataset,
      option?.indicator.id,
      period,
    );
  });
  /** How many places with both values were left out because one is a coverage gap, and the gap flags' labels. */
  protected readonly gapsLeftOut = computed(() => {
    const merged = mergeGaps(this.xSplit(), this.ySplit());
    const x = this.xSplit();
    const y = this.ySplit();
    const has = (s: typeof x, id: string) => s.measured.has(id) || s.gaps.has(id);
    const count = [...merged.gaps].filter((id) => has(x, id) && has(y, id)).length;
    return count > 0 ? { count, labels: merged.labels.map((l) => `“${l}”`).join(' or ') } : null;
  });

  protected readonly tableColumns = ['name', 'x', 'y'];
  protected readonly tableSource = new MatTableDataSource<ScatterPoint>([]);
  private readonly sort = viewChild(MatSort);

  constructor() {
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const query = {
        x: this.x(),
        xperiod: this.xperiod(),
        y: this.y(),
        yperiod: this.yperiod(),
        level: this.level(),
      };
      const state: CorrelationUrlState = {
        x: this.xKey(),
        xPeriod: this.xPeriod() ?? null,
        y: this.yKey(),
        yPeriod: this.yPeriod() ?? null,
        level: this.chosenLevel(),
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
            ? `${indicator ?? 'The indicator'} has no ${this.levelNoun()} values for “${period.rejected}”; showing ${formatPeriod(period.value)} instead.`
            : `${indicator ?? 'The indicator'} has no ${this.levelNoun()} values for “${period.rejected}”.`,
        );
      }
    };
    const level = this.levelChoice();
    if (level.rejected && level.rejected !== last?.level) {
      const known = this.comparableLevels().find((l) => l === level.rejected);
      const shown = level.value ? this.levelName(level.value) : null;
      notices.push(
        known
          ? `The two indicators are not both published by ${lowerFirst(this.levelName(known))}${shown ? `; showing ${lowerFirst(shown)} instead` : ''}.`
          : choiceNotice('level of places', level.rejected, shown && lowerFirst(shown)),
      );
    }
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

  protected levelName(level: GeoLevel | null): string {
    return this.catalog.levelName(level);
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
    const level = this.chosenLevel();
    const rows: (string | number | null)[][] = this.points().map((p) => [p.id, p.name, p.x, p.y]);
    // Both axes' sources and licences (a dataset's own one, e.g. ODbL, included) and computed values at the level.
    const parts = [this.xOption(), this.yOption()].map((o) =>
      o
        ? datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
            appName: this.appName,
            indicatorIds: [o.indicator.id],
            levels: level ? [level] : undefined,
            levelName: (l: GeoLevel) => this.levelName(l),
          })
        : null,
    );
    const notes = [
      `Pearson r = ${c ? c.r.toFixed(4) : 'undefined'}; n = ${this.points().length}; places: by ${this.levelNoun()}`,
      ...creditLines(credits(parts, this.appName)),
    ];
    downloadCsv(
      `${slug(`${this.xOption()?.indicator.id}-vs-${this.yOption()?.indicator.id}`)}.csv`,
      [
        'geo_id',
        this.levelNoun() || 'name',
        `${this.xAxis().label} [${this.xAxis().unit}]`,
        `${this.yAxis().label} [${this.yAxis().unit}]`,
      ],
      rows,
      notes,
    );
  }
}
