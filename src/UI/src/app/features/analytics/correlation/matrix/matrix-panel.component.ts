import { FORM_FIELD_DEFAULTS } from '../../../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../../../core/config/app-config.constants';
import { creditLines, credits, datasetCredit } from '../../../../core/data/download-credits';
import { formatNumber, formatPeriod } from '../../../../core/i18n/format';
import { lowerFirst } from '../../../../core/i18n/text';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { COLOR_THEME } from '../../../../core/theme/theme.service';
import { GeoLevel } from '../../../../interfaces/geography';
import {
  MAX_MATRIX,
  cellFill,
  colourKey,
  matrixRows,
  pairKey,
} from '../../../../shared/analytics/rank-matrix';
import { downloadCsv, slug } from '../../../../shared/export/export';
import { categoryIcon } from '../../../../shared/indicators/data-icons';
import { groupIndicators } from '../../../../shared/indicators/indicator-groups';
import { traitNotes } from '../../../../shared/indicators/indicator-traits';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../../shared/ui/view-state/view-state.component';
import { PanelUrlReport } from '../../analytics-url-state';
import { MatrixModel } from './matrix-model.service';
import { cellWords, matrixNotes } from './matrix-texts';
import { MatrixUrlState } from './matrix-url-state';
import { ScrollHintDirective } from '../../../../shared/ui/scroll-hint/scroll-hint.directive';

/** The value of the year option "Latest of each indicator": a select shows no label for a null value. */
const LATEST = 'latest';

/** One cell as the template draws it. */
interface CellView {
  readonly kind: 'self' | 'forbidden' | 'few' | 'flat' | 'rho';
  readonly text: string;
  readonly n: string;
  readonly words: string;
  readonly background: string | null;
  readonly ink: string | null;
  readonly found: boolean;
  readonly link: { readonly queryParams: Record<string, string | null> } | null;
}

/**
 * The correlation matrix (wave 20b, agent A3; owner question 8): a sub-view of the Correlation (2D) tab. Pick catalog
 * categories (or indicators among them, at most 12), a level and a year: Spearman's ρ of every pair over the places,
 * with n, computed in the browser from the observations of exactly those indicators (a dataset published per year
 * loads only the years used). Cells the build also found (`links.json`, ADR-0058) are marked; a justice indicator with a
 * civic or identity one is left empty (ADR-0048); a click opens that pair in the 2D chart. Drawn as an HTML table in two
 * hues by sign (never the better/worse scale), every value in text. Ask and point: no sentence says what a value means.
 */
@Component({
  selector: 'lx-matrix-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollHintDirective,
    IconComponent,
    MatButton,
    MatFormFieldModule,
    MatSelectModule,
    RouterLink,
    SourceAttributionComponent,
    SourceChipComponent,
    ViewStateComponent,
  ],
  providers: [FORM_FIELD_DEFAULTS, MatrixModel],
  templateUrl: './matrix-panel.component.html',
  styleUrl: './matrix-panel.component.scss',
})
export class MatrixPanelComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly config = inject(APP_CONFIG);
  private readonly theme = inject(COLOR_THEME);
  private readonly model = inject(MatrixModel);

  readonly cview = input<string>();
  readonly mcat = input<string>();
  readonly mind = input<string>();
  readonly mlevel = input<string>();
  readonly mperiod = input<string>();

  readonly stateChange = output<PanelUrlReport<MatrixUrlState>>();

  protected readonly max = MAX_MATRIX;
  protected readonly categoryOptions = this.model.categoryOptions;
  protected readonly categories = this.model.categories;
  protected readonly levelOptions = this.model.levelOptions;
  protected readonly level = this.model.level;
  protected readonly yearOptions = this.model.yearOptions;
  protected readonly year = this.model.year;
  protected readonly latest = LATEST;
  protected readonly failed = this.model.failed;
  protected readonly loading = computed(() => this.model.loading() || !this.model.ready());
  protected readonly indicators = this.model.shown;
  protected readonly categoryIcon = categoryIcon;
  protected readonly foundCount = computed(() => this.model.found().size);

  /** The candidates grouped by dataset, for the picker. */
  protected readonly candidateGroups = computed(() => groupIndicators(this.model.candidates()));
  protected readonly chosenKeys = this.model.chosenKeys;
  protected readonly candidateCount = computed(() => this.model.candidates().length);
  protected readonly levelNoun = computed(() => lowerFirst(this.catalog.levelName(this.level())));
  protected readonly placeCount = computed(() => formatNumber(this.model.places().length));

  /** Short labels: "1" … "12", the full names in the table of indicators and in the cell words. */
  protected readonly labels = computed(() => this.indicators().map((i) => i.option.indicator.name));

  protected readonly rows = computed<CellView[][]>(() => {
    const theme = this.theme();
    const indicators = this.indicators();
    const cells = this.model.cells();
    const found = this.model.found();
    const level = this.level();
    return cells.map((row, i) =>
      row.map((cell, j): CellView => {
        const x = indicators[j];
        const y = indicators[i];
        const isFound = cell.kind === 'rho' && found.has(pairKey(x.option.key, y.option.key));
        const fill = cell.kind === 'rho' ? cellFill(cell.rho, theme) : null;
        return {
          kind: cell.kind,
          text: cell.kind === 'rho' ? formatNumber(cell.rho, 2) : '',
          n: 'n' in cell ? formatNumber(cell.n) : '',
          words: cellWords(this.labels()[j], this.labels()[i], cell, isFound),
          background: fill?.background ?? null,
          ink: fill?.ink ?? null,
          found: isFound,
          link:
            cell.kind === 'rho' && x.period && y.period && level
              ? { queryParams: this.openParams(j, i, level) }
              : null,
        };
      }),
    );
  });
  protected readonly hasForbidden = computed(() =>
    this.model.cells().some((row) => row.some((c) => c.kind === 'forbidden')),
  );
  protected readonly notes = computed(() => {
    const own = matrixNotes(this.hasForbidden(), this.model.gapLabels());
    const traits = [...new Set(this.indicators().flatMap((i) => traitNotes(i.option.indicator)))];
    return [...own, ...traits];
  });
  protected readonly key = computed(() => colourKey(this.theme()));
  protected readonly sources = computed(() =>
    this.catalog.sources([
      ...new Set(this.indicators().flatMap((i) => i.option.dataset.sourceIds)),
    ]),
  );
  /** The sources of each indicator's own dataset, in the order of the table of indicators. */
  protected readonly rowSources = computed(() =>
    this.indicators().map((i) => this.catalog.sources(i.option.dataset.sourceIds)),
  );
  protected readonly foundCredit = this.model.linksCredit;
  protected readonly foundMarked = computed(() => this.rows().some((r) => r.some((c) => c.found)));

  constructor() {
    this.model.connect({
      mcat: this.mcat,
      mind: this.mind,
      mlevel: this.mlevel,
      mperiod: this.mperiod,
    });
    effect(() => {
      if (!this.catalog.catalog() || this.categoryOptions().length === 0 || !this.level()) {
        return;
      }
      const query = {
        cview: this.cview(),
        mcat: this.mcat(),
        mind: this.mind(),
        mlevel: this.mlevel(),
        mperiod: this.mperiod(),
      };
      const state = this.model.state();
      const notices = this.model.notices();
      untracked(() => this.stateChange.emit({ state, notices, query }));
    });
  }

  // ---- Choices ----

  protected setCategories(ids: string[]): void {
    this.categories.set(ids);
    this.model.picked.set(null);
  }

  protected setIndicators(keys: string[]): void {
    this.model.picked.set(keys.slice(0, MAX_MATRIX));
  }

  protected setLevel(level: GeoLevel): void {
    this.level.set(level);
    this.model.picked.set(null);
  }

  protected setYear(year: string): void {
    this.year.set(year === LATEST ? null : year);
  }

  protected yearLabel(year: string): string {
    return formatPeriod(year);
  }

  protected periodText(period: string | undefined): string {
    return period ? formatPeriod(period) : '–';
  }

  /** A bound of |ρ| in the colour key: "0.2" (ro: "0,2"). */
  protected bound(value: number): string {
    return formatNumber(value, 1);
  }

  protected whole(value: number): string {
    return formatNumber(value);
  }

  /** The 2D chart of the pair in the cell (row i is Y, column j is X). */
  private openParams(j: number, i: number, level: GeoLevel): Record<string, string | null> {
    const x = this.indicators()[j];
    const y = this.indicators()[i];
    return {
      tab: 'correlation',
      cview: null,
      x: x.option.key,
      xperiod: x.period ?? null,
      y: y.option.key,
      yperiod: y.period ?? null,
      level,
      z: null,
      zperiod: null,
      xfrom: null,
      yfrom: null,
      zfrom: null,
      lag: null,
      logx: null,
      logy: null,
      logz: null,
      size: null,
      // A computed axis (ADR-0092) of the chart before is not the cell's pair.
      xop: null,
      xwith: null,
      xwithperiod: null,
      yop: null,
      ywith: null,
      ywithperiod: null,
      zop: null,
      zwith: null,
      zwithperiod: null,
    };
  }

  protected exportCsv(): void {
    const level = this.level();
    const indicators = this.indicators();
    if (!level || indicators.length < 2) {
      return;
    }
    const found = this.model.found();
    const pairs = matrixRows(
      indicators.map((_, at) => String(at)),
      this.model.cells(),
      (i, j) => found.has(pairKey(indicators[i].option.key, indicators[j].option.key)),
    );
    const header = [
      'x_indicator',
      'x_period',
      'y_indicator',
      'y_period',
      'spearman_rho',
      'n',
      'status',
      'found_by_build',
    ];
    const rows = pairs.map((p) => {
      const x = indicators[Number(p.x)];
      const y = indicators[Number(p.y)];
      return [
        x.option.key,
        x.period ?? '',
        y.option.key,
        y.period ?? '',
        p.cell.kind === 'rho' ? p.cell.rho : '',
        'n' in p.cell ? p.cell.n : '',
        p.cell.kind === 'rho' ? 'rho' : p.cell.kind,
        p.found ? 'yes' : 'no',
      ];
    });
    const parts = [...new Set(indicators.map((i) => i.option.dataset.id))].map((id) => {
      const dataset = indicators.find((i) => i.option.dataset.id === id)!.option.dataset;
      return datasetCredit(dataset, this.catalog.sources(dataset.sourceIds), {
        appName: this.config.appName,
        indicatorIds: indicators
          .filter((i) => i.option.dataset.id === id)
          .map((i) => i.option.indicator.id),
        levels: [level],
        levelName: (l: GeoLevel) => this.catalog.levelName(l),
      });
    });
    downloadCsv(`${slug(`correlation-matrix-${level}`)}.csv`, header, rows, [
      ...this.notes(),
      ...(this.foundCredit() ? [this.foundCredit()] : []),
      ...creditLines(credits(parts, this.config.appName)),
    ]);
  }
}
