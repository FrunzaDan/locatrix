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
import { CatalogStore } from '../../data-access/catalog-store';
import { GeographyStore } from '../../data-access/geography-store';
import { ObservationStore } from '../../data-access/observation-store';
import { pearson } from '../../domain/analytics/stats';
import { parseIndicatorKey } from '../../domain/models/catalog';
import { GeoLevel } from '../../domain/models/geography';
import { ScatterChart, ScatterPoint } from '../../shared/ui/charts/scatter-chart';
import { Icon } from '../../shared/ui/icon';
import { IndicatorSelect } from '../../shared/ui/indicator-select';
import { SourceAttribution } from '../../shared/ui/source-attribution';
import { ViewState } from '../../shared/ui/view-state';
import { downloadCsv, slug } from '../../shared/util/export';
import { formatNumber, formatPeriod, formatValue } from '../../shared/util/format';
import { groupIndicators } from '../../data-access/indicator-groups';
import { valueOf } from '../../data-access/resource-value';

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
    Icon,
    IndicatorSelect,
    ScatterChart,
    SourceAttribution,
    ViewState,
  ],
  template: `
    <div class="controls">
      <fieldset>
        <legend>X axis</legend>
        <lx-indicator-select
          [groups]="groups()"
          [value]="xKey()"
          (valueChange)="xKey.set($event)"
        />
        <mat-form-field>
          <mat-label>Period</mat-label>
          <mat-select [value]="xPeriod()" (valueChange)="xPeriod.set($event)">
            @for (p of xPeriods(); track p.value) {
              <mat-option [value]="p.value">{{ p.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </fieldset>
      <fieldset>
        <legend>Y axis</legend>
        <lx-indicator-select
          [groups]="groups()"
          [value]="yKey()"
          (valueChange)="yKey.set($event)"
        />
        <mat-form-field>
          <mat-label>Period</mat-label>
          <mat-select [value]="yPeriod()" (valueChange)="yPeriod.set($event)">
            @for (p of yPeriods(); track p.value) {
              <mat-option [value]="p.value">{{ p.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </fieldset>
    </div>

    @if (xIndex.error() || yIndex.error()) {
      <lx-view-state kind="error" message="Observations could not be loaded." />
    } @else if (xIndex.isLoading() || yIndex.isLoading()) {
      <lx-view-state kind="loading" message="Loading observations…" />
    } @else if (points().length < 3) {
      <lx-view-state
        kind="empty"
        message="Fewer than three counties have values for both selections."
      />
    } @else {
      <div class="result">
        <div class="stats" aria-live="polite">
          @if (correlation(); as c) {
            <div class="stat">
              <span class="label">Pearson r</span
              ><span class="value lx-num">{{ fixed(c.r, 2) }}</span>
            </div>
            <div class="stat">
              <span class="label">R²</span
              ><span class="value lx-num">{{ fixed(c.rSquared, 2) }}</span>
            </div>
            <div class="stat">
              <span class="label">Counties (n)</span><span class="value lx-num">{{ c.n }}</span>
            </div>
            <p class="reading">
              A <strong>{{ strengthLabel() }}</strong> linear association across {{ c.n }} counties.
            </p>
          } @else {
            <p class="reading">
              Correlation is undefined because one of the indicators does not vary across counties.
            </p>
          }
          <ul class="caveats">
            <li>Correlation is not causation; both indicators may be driven by a third factor.</li>
            <li>
              County-level relationships do not necessarily hold for individuals or municipalities
              (ecological fallacy).
            </li>
            @if (bothTotals()) {
              <li class="warn">
                <lx-icon name="warning" [size]="14" /> Both indicators are totals, so the
                correlation mostly reflects county size. Prefer rates or per-capita indicators.
              </li>
            }
          </ul>
        </div>
        <lx-scatter-chart
          class="chart"
          [points]="points()"
          [x]="xAxis()"
          [y]="yAxis()"
          [height]="380"
        />
      </div>

      <div class="table-head">
        <h3>Table view</h3>
        <button matButton="outlined" type="button" (click)="exportCsv()">
          <lx-icon name="download" matButtonIcon /> CSV
        </button>
      </div>
      <div class="table-scroll">
        <table
          mat-table
          [dataSource]="tableSource"
          matSort
          matSortActive="name"
          matSortDirection="asc"
          class="lx-table"
        >
          <ng-container matColumnDef="name">
            <th mat-header-cell *matHeaderCellDef mat-sort-header>County</th>
            <td mat-cell *matCellDef="let p">{{ p.name }}</td>
          </ng-container>
          <ng-container matColumnDef="x">
            <th
              mat-header-cell
              *matHeaderCellDef
              mat-sort-header
              arrowPosition="before"
              class="num"
            >
              {{ xAxis().label }}
            </th>
            <td mat-cell *matCellDef="let p" class="num lx-num">{{ formatX(p.x) }}</td>
          </ng-container>
          <ng-container matColumnDef="y">
            <th
              mat-header-cell
              *matHeaderCellDef
              mat-sort-header
              arrowPosition="before"
              class="num"
            >
              {{ yAxis().label }}
            </th>
            <td mat-cell *matCellDef="let p" class="num lx-num">{{ formatY(p.y) }}</td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="tableColumns; sticky: true"></tr>
          <tr mat-row *matRowDef="let row; columns: tableColumns"></tr>
        </table>
      </div>
    }
    <lx-source-attribution class="attribution" [sources]="sources()" />
  `,
  styles: `
    :host {
      display: block;
    }
    .controls {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 16px;
    }
    fieldset {
      border: 1px solid var(--lx-border);
      border-radius: 10px;
      padding: 10px 14px 14px;
      margin: 0;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 160px;
      gap: 8px;
      align-items: center;
    }
    legend {
      font-size: 12px;
      font-weight: 600;
      color: var(--lx-text-secondary);
      padding: 0 4px;
    }
    fieldset mat-form-field {
      width: 100%;
    }
    .table-scroll {
      max-height: 420px;
      overflow: auto;
      border: 1px solid var(--lx-border);
      border-radius: 8px;
    }
    .result {
      display: grid;
      grid-template-columns: 280px minmax(0, 1fr);
      gap: 24px;
      align-items: start;
    }
    .stats {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .stat {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-bottom: 1px solid var(--lx-border);
      padding-bottom: 6px;
    }
    .stat .label {
      font-size: 13px;
      color: var(--lx-text-secondary);
    }
    .stat .value {
      font-size: 24px;
      font-weight: 650;
    }
    .reading {
      margin: 4px 0 0;
      font-size: 14px;
    }
    .caveats {
      margin: 0;
      padding-left: 18px;
      font-size: 12px;
      color: var(--lx-text-secondary);
      line-height: 1.5;
    }
    .caveats .warn {
      color: var(--lx-text);
    }
    .table-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin: 20px 0 8px;
    }
    h3 {
      margin: 0;
      font-size: 13px;
      color: var(--lx-text-secondary);
    }
    .num {
      text-align: right;
    }
    .attribution {
      margin-top: 12px;
    }
    @media (max-width: 1100px) {
      .result,
      .controls {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class CorrelationPanel {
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
