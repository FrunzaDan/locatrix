import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import {
  boundaryCredit,
  creditLines,
  credits,
  dataDisclaimer,
  datasetCredit,
} from '../../../core/data/download-credits';
import { formatNumber, formatPeriod, formatValue } from '../../../core/i18n/format';
import { formatLocale } from '../../../core/i18n/locale';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { GeoLevel } from '../../../interfaces/geography';
import { parseIndicatorKey } from '../../../interfaces/catalog';
import {
  ClusterCategory,
  PERMUTATIONS,
  SIGNIFICANCE_LEVELS,
  SignificanceLevel,
} from '../../../shared/analytics/morans';
import {
  AxisSpec,
  ScatterChartComponent,
  ScatterPoint,
} from '../../../shared/charts/scatter-chart/scatter-chart.component';
import { downloadCsv, slug } from '../../../shared/export/export';
import { ImageFooter } from '../../../shared/export/image-credits';
import { ImageExportComponent } from '../../../shared/export/image-export/image-export.component';
import { PlaceNames } from '../../../shared/geography/place-names';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import {
  hasBetterSide,
  hasNeutralColours,
  isSensitive,
  traitNotes,
} from '../../../shared/indicators/indicator-traits';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { AnalyticsQuery, choiceNotice, PanelUrlReport } from '../analytics-url-state';
import { CorrelationStatComponent } from '../correlation/correlation-stat.component';
import { STAT_ICONS } from '../correlation/correlation-icons';
import { ClustersUrlState } from '../clusters-url-state';
import { MoreRowsComponent, openedDetails, rowsShown } from '../more-rows.component';
import { ExampleGalleryComponent } from '../example-gallery/example-gallery.component';
import { ExampleNoteComponent } from '../example-gallery/example-note.component';
import { navigationDone, pText, ClustersListComponent } from './clusters-list.component';
import {
  ClusterClass,
  clusterClasses,
  ClusterRow,
  clusterRows,
  expectedByChance,
} from './clusters-model';
import { ClustersMapComponent } from './clusters-map.component';
import { clusterTableRows } from './clusters-table';
import { ClustersSelection } from './clusters-selection.service';
import {
  categoryLabel,
  classLabel,
  INDICATOR_NOUN,
  LEVEL_NOUN,
  moranText,
  NEIGHBOURS_NOTE,
  PERIOD_NOUN,
  PLACES_NOTE,
  QUEEN_NOTE,
  SIGNIFICANCE_NOUN,
} from './clusters-texts';
import { bringStartIntoView, SCROLL_GAP, TOP_BAR } from '../../../shared/ui/tab-bar/tab-start';
import { PointedPlace } from '../../../shared/pointed-place/pointed-place.service';
import { PointsAtDirective } from '../../../shared/pointed-place/points-at.directive';
import { OpenInComponent } from '../../../shared/ui/open-in/open-in.component';

/**
 * The Analytics "Clusters" tab (ADR-0086): are neighbouring places alike on one indicator? For one numeric indicator,
 * level and period: the global Moran's I with its chips (I, z, p, n, islands), the Moran scatter (each place's
 * standardised value against its neighbours' mean, quadrants named, the line's slope is I), the local clusters (Anselin
 * 1995, {@link PERMUTATIONS} conditional permutations seeded by the view) on a map and in a table behind a disclosure,
 * a CSV with the credits, and the build's list of the most alike neighbours (`clusters/<CC>/<level>.json`). Ask and
 * point: computed numbers and chips only, never a sentence that states a result. Sensitive indicators (ADR-0048) are
 * drawn in neutral colours, never better or worse, their places never named on the chart; categorical ones are never
 * offered. State in the URL (`clusters-url-state.ts`).
 */
@Component({
  selector: 'lx-clusters-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OpenInComponent,
    PointsAtDirective,
    ClustersListComponent,
    ClustersMapComponent,
    CorrelationStatComponent,
    ExampleGalleryComponent,
    ExampleNoteComponent,
    IconComponent,
    ImageExportComponent,
    IndicatorSelectComponent,
    MatButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    MoreRowsComponent,
    RouterLink,
    ScatterChartComponent,
    ScrollHintDirective,
    SourceChipComponent,
    ViewStateComponent,
  ],
  providers: [PointedPlace, FORM_FIELD_DEFAULTS, ClustersSelection],
  templateUrl: './clusters-panel.component.html',
  styleUrl: './clusters-panel.component.scss',
})
export class ClustersPanelComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly config = inject(APP_CONFIG);
  private readonly selection = inject(ClustersSelection);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly controls = viewChild<ElementRef<HTMLElement>>('controls');

  readonly clind = input<string>();
  readonly cllevel = input<string>();
  readonly clperiod = input<string>();
  readonly clp = input<string>();

  readonly stateChange = output<PanelUrlReport<ClustersUrlState>>();

  protected readonly statIcons = STAT_ICONS;
  protected readonly significanceLevels = SIGNIFICANCE_LEVELS;
  protected readonly permutations = PERMUTATIONS;
  protected readonly indicatorGroups = this.selection.indicatorGroups;
  protected readonly indicatorKey = this.selection.indicatorKey;
  protected readonly option = this.selection.option;
  protected readonly level = this.selection.level;
  protected readonly levelNoun = this.selection.levelNoun;
  protected readonly levelHeading = this.selection.levelHeading;
  protected readonly period = this.selection.period;
  protected readonly periodOptions = this.selection.periodOptions;
  protected readonly significance = this.selection.significance;
  protected readonly artifact = this.selection.artifact;
  protected readonly moran = this.selection.moran;
  protected readonly fileEntry = this.selection.fileEntry;
  protected readonly split = this.selection.split;
  protected readonly state = this.selection.state;
  protected readonly cards = this.selection.cards;
  protected readonly shown = this.selection.shown;

  constructor() {
    this.selection.connect({
      clind: this.clind,
      cllevel: this.cllevel,
      clperiod: this.clperiod,
      clp: this.clp,
    });
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const query: AnalyticsQuery = {
        clind: this.clind(),
        cllevel: this.cllevel(),
        clperiod: this.clperiod(),
        clp: this.clp(),
      };
      const state = this.state();
      const notices = this.notices();
      untracked(() => {
        this.lastEmitted = state;
        this.stateChange.emit({ state, notices, query });
      });
    });
  }

  /**
   * A row of the list under the charts was opened: the page goes up to the controls, which name the indicator now, with
   * its figures and map under them. After the row's navigation, as the panel is shorter while the values load.
   */
  protected async showChosen(): Promise<void> {
    await navigationDone(this.router);
    const controls = this.controls()?.nativeElement;
    if (controls?.isConnected) {
      afterNextRender(() => bringStartIntoView(controls, TOP_BAR + SCROLL_GAP), {
        injector: this.injector,
      });
    }
  }

  // ---- State and the link ----

  private readonly ready = computed(() => {
    if (
      !this.catalog.catalog() ||
      this.geography.entities().length === 0 ||
      this.selection.choosing()
    ) {
      return false;
    }
    if (this.level() && !this.selection.fileSettled()) {
      return false;
    }
    return !this.option() || this.selection.valuesSettled() || this.noPeriods();
  });

  private lastEmitted: ClustersUrlState | null = null;

  /** Why parts of the link were not used; a value that echoes the panel's own last choice is not reported. */
  private notices(): string[] {
    const s = this.selection;
    const last = untracked(() => this.lastEmitted);
    const notices: string[] = [];
    const push = (
      choice: { readonly value: string | null; readonly rejected: string | null },
      echo: string | null | undefined,
      noun: string,
      shown: (value: string) => string | null,
    ) => {
      if (choice.rejected && choice.rejected !== echo) {
        notices.push(
          choiceNotice(noun, choice.rejected, choice.value ? shown(choice.value) : null),
        );
      }
    };
    push(s.levelChoice(), last?.level, LEVEL_NOUN, (v) =>
      lowerFirst(this.catalog.levelName(v as GeoLevel)),
    );
    push(s.indicatorChoice(), last?.indicator, INDICATOR_NOUN, (v) => {
      const o = this.catalog.indicatorOption(parseIndicatorKey(v));
      return o ? `${o.indicator.name} (${o.dataset.title})` : null;
    });
    push(s.periodChoice(), last?.period, PERIOD_NOUN, formatPeriod);
    push(s.significanceChoice(), last?.significance, SIGNIFICANCE_NOUN, (v) =>
      this.significanceLabel(v),
    );
    return notices;
  }

  // ---- Loading and empty states ----

  protected readonly levelOptions = computed(() => {
    const own = this.option()?.dataset.geoLevels;
    return this.selection
      .eligibleLevels()
      .filter((l) => !own || own.includes(l))
      .map((id) => ({ id, label: this.catalog.levelName(id) }));
  });
  protected readonly noLevel = computed(
    () =>
      !!this.catalog.catalog() &&
      this.geography.entities().length > 0 &&
      !this.selection.choosing() &&
      !this.level(),
  );
  protected readonly fileMissing = computed(() => !!this.selection.file.error());
  protected readonly fileLoading = computed(
    () => this.selection.choosing() || (!!this.level() && !this.selection.fileSettled()),
  );
  private readonly noPeriods = computed(
    () =>
      valueOf(this.selection.outline)?.datasetId === this.option()?.dataset.id &&
      this.selection.periods().length === 0,
  );
  protected readonly valuesFailed = computed(
    () => !!this.selection.outline.error() || !!this.selection.index.error(),
  );
  protected readonly valuesLoading = computed(
    () => !!this.option() && !this.selection.split() && !this.valuesFailed() && !this.noPeriods(),
  );
  protected readonly noValues = computed(
    () => this.noPeriods() || (this.selection.split()?.measured.size ?? 1) === 0,
  );

  // ---- The indicator ----

  protected readonly indicator = computed(() => this.option()?.indicator);
  protected readonly sensitive = computed(() => isSensitive(this.indicator()));
  protected readonly unit = computed(() => this.indicator()?.unit ?? '');
  protected readonly indicatorSources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );
  private readonly boundarySource = computed(() => {
    const level = this.level();
    return level ? this.catalog.boundarySource(level) : undefined;
  });
  /** The indicator's sources and the boundaries' (the neighbours come from them), each once. */
  protected readonly sources = computed(() => {
    const own = this.indicatorSources();
    const boundary = this.boundarySource();
    return boundary && !own.some((s) => s.id === boundary.id) ? [...own, boundary] : own;
  });
  protected readonly appName = this.config.appName;

  // ---- Global statistic ----

  protected readonly chips = computed(() => {
    const m = this.moran();
    if (!m) {
      return null;
    }
    return {
      moransI: moranText(m.moransI),
      moransIValue: m.moransI,
      expected: moranText(m.expectedI),
      z: formatNumber(m.zScore, 2),
      p: pText(m.pValue),
      n: formatNumber(m.n),
      islands: formatNumber(this.artifact()?.islands ?? 0),
    };
  });

  // ---- Local clusters ----

  protected readonly alpha = this.selection.alpha;
  protected readonly classes = computed(() =>
    clusterClasses({
      direction: hasBetterSide(this.indicator()) ? this.indicator()?.direction : undefined,
      neutral: hasNeutralColours(this.indicator()),
    }),
  );
  protected readonly rows = computed<readonly ClusterRow[]>(() => {
    const m = this.moran();
    if (!m) {
      return [];
    }
    return clusterRows(this.selection.local(), {
      mean: m.mean,
      m2: m.m2,
      alpha: this.alpha(),
      name: (id) => this.placeNames.name(id),
      locale: formatLocale(),
    });
  });
  private classOf(category: ClusterCategory): ClusterClass | undefined {
    return this.classes().find((c) => c.category === category);
  }
  protected readonly rowCount = computed(() => formatNumber(this.rows().length));

  // ---- Moran scatter ----

  protected readonly scatterPoints = computed<readonly ScatterPoint[]>(() =>
    this.rows().map((r) => {
      const c = this.classOf(r.category);
      return {
        id: r.id,
        name: r.name,
        x: r.x,
        y: r.y,
        color: c?.color,
        note: c ? classLabel(c.category, c.sense) : undefined,
        details: this.placeLines(r, undefined),
      };
    }),
  );
  /** The line through the origin whose slope is Moran's I (with row-standardised weights, I is that slope). */
  protected readonly moranLine = computed(() => {
    const m = this.moran();
    return m ? { slope: m.moransI, intercept: 0 } : null;
  });
  protected readonly scatterX = computed<AxisSpec>(() => ({
    label: $localize`:X axis of the Moran scatter; NAME is the indicator@@clusters.panel.scatterX:${this.indicator()?.name ?? ''}:name: (standardised)`,
    unit: '',
    decimals: 2,
  }));
  protected readonly scatterY = computed<AxisSpec>(() => ({
    label: $localize`:Y axis of the Moran scatter; the mean of the neighbours' values, standardised@@clusters.panel.scatterY:Neighbours' mean (standardised)`,
    unit: '',
    decimals: 2,
  }));
  /** Names the chart may write: significant places by |local I|, none for sensitive data (ADR-0048). */
  protected readonly labelOrder = computed(() =>
    this.sensitive()
      ? []
      : this.rows()
          .filter((r) => r.category !== 'not-significant')
          .sort((a, b) => Math.abs(b.localI) - Math.abs(a.localI))
          .slice(0, 40)
          .map((r) => r.id),
  );
  protected readonly quadrants = computed(() => ({
    topLeft: categoryLabel('low-high'),
    topRight: categoryLabel('high-high'),
    bottomLeft: categoryLabel('low-low'),
    bottomRight: categoryLabel('high-low'),
  }));

  // ---- Notes (computed, never a verdict) ----

  protected readonly notes = computed<readonly string[]>(() => {
    const m = this.moran();
    if (!m) {
      return [];
    }
    const level = this.level();
    const count = (n: number) => this.catalog.levelCount(level, n);
    const alpha = this.alpha();
    const split = this.selection.split();
    const notes = [
      $localize`:Note of the Clusters tab on many places tested at once; COUNT is like 42 counties@@clusters.panel.manyTests:${count(m.n)}:count: tested at once: if the values were shuffled at random, about ${formatNumber(expectedByChance(m.n, alpha))}:expected: of them would still come out at p ≤ ${formatNumber(alpha, 2)}:alpha:.`,
      NEIGHBOURS_NOTE,
      PLACES_NOTE,
    ];
    // Coverage gaps reach the test as places without a value; the next note counts them apart.
    const noValue = m.noValue - (split?.gaps.size ?? 0);
    if (noValue > 0 || m.noNeighbour > 0) {
      notes.push(
        $localize`:Note of the Clusters tab on places left out; counts of places@@clusters.panel.leftOut:Left out: ${count(noValue)}:noValue: without a value, ${count(m.noNeighbour)}:noNeighbour: without a neighbour with a value (including those touching no other).`,
      );
    }
    if (split && split.gaps.size > 0) {
      notes.push(
        $localize`:Note of the Clusters tab on coverage gaps; LABELS are the flags' labels@@clusters.panel.gaps:${count(split.gaps.size)}:count: with a coverage gap (${split.labels.join(', ')}:labels:) left out.`,
      );
    }
    notes.push(...traitNotes(this.indicator()));
    return notes;
  });
  /** How the local clusters are found, for the CSV and the image. */
  private readonly methodNotes = computed(() => [
    QUEEN_NOTE,
    $localize`:Note of the Clusters tab on the local test; SEED is the view's key@@clusters.panel.method:Local clusters: Anselin's local Moran's I; each place's neighbours drawn ${formatNumber(PERMUTATIONS)}:permutations: times at random from the other places (seed from “${this.selection.seedKey()}:seed:”, so the same view always draws the same); pseudo p = (k + 1) / ${formatNumber(PERMUTATIONS + 1)}:total:, k the draws at least as far out as the place on its side.`,
  ]);
  protected readonly quadrantNote = $localize`:Note under the Moran scatter on what its line is@@clusters.panel.lineNote:Each dot is a place: across, its value; up, the mean of its neighbours' values, both in standard deviations from the mean. The dashed line's slope is Moran's I.`;

  // ---- Controls ----

  protected setIndicator(key: string): void {
    this.indicatorKey.set(key);
  }

  protected setLevel(level: GeoLevel): void {
    this.level.set(level);
  }

  protected setPeriod(period: string): void {
    this.period.set(period);
  }

  protected setSignificance(value: SignificanceLevel): void {
    this.significance.set(value);
  }

  protected significanceLabel(value: string): string {
    return `p ≤ ${formatNumber(Number(value), 2)}`;
  }

  // ---- Table and formatting ----

  private formatValue(value: number): string {
    return formatValue(value, this.unit(), this.indicator()?.decimals ?? 0);
  }

  private readonly tableDetails = viewChild<ElementRef<HTMLDetailsElement>>('tableDetails');
  /** The table is drawn only once opened (thousands of rows); it starts closed each time the results come back. */
  protected readonly tableOpen = openedDetails(this.tableDetails);
  /** How many rows are drawn; back to one page when the rows change. */
  protected readonly rowsShown = rowsShown(this.rows);
  /** The rows drawn, as written. */
  protected readonly tableRows = computed(() =>
    clusterTableRows(this.rows().slice(0, this.rowsShown()), {
      ref: this.option()?.ref,
      classes: this.classes(),
      format: (value) => this.formatValue(value),
    }),
  );

  /** A place's tooltip lines on the map. */
  protected readonly placeLinesOf = (r: ClusterRow, c: ClusterClass | undefined): string[] =>
    this.placeLines(r, c);

  private placeLines(r: ClusterRow, c: ClusterClass | undefined): string[] {
    return [
      ...(c ? [classLabel(c.category, c.sense)] : []),
      $localize`:Tooltip line of the clusters map; the place's value@@clusters.panel.tooltipValue:Value: ${this.formatValue(r.value)}:value:`,
      $localize`:Tooltip line of the clusters map; the mean of the neighbours' values and how many neighbours@@clusters.panel.tooltipNeighbours:Neighbours' mean: ${this.formatValue(r.neighboursMean)}:value: (neighbours counted: ${formatNumber(r.neighbours)}:count:)`,
      $localize`:Tooltip line of the clusters map; the pseudo p-value of the local test@@clusters.panel.tooltipP:Pseudo p: ${formatNumber(r.pseudoP, 3)}:p:`,
    ];
  }

  // ---- Downloads ----

  protected readonly fileName = computed(() =>
    slug(
      `clusters-${this.indicator()?.id ?? 'indicator'}-${this.level() ?? ''}-${this.period() ?? ''}`,
    ),
  );

  private creditParts() {
    const level = this.level();
    const o = this.option();
    return [
      o
        ? datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
            appName: this.appName,
            indicatorIds: [o.indicator.id],
            levels: level ? [level] : undefined,
            levelName: (l: GeoLevel) => this.catalog.levelName(l),
          })
        : null,
      level ? boundaryCredit(level, this.catalog.levelName(level), this.boundarySource()) : null,
    ];
  }

  private summary(): string[] {
    const m = this.moran();
    const chips = this.chips();
    return m && chips
      ? [
          `Moran's I = ${m.moransI.toFixed(4)}; E[I] = ${m.expectedI.toFixed(4)}; z = ${m.zScore.toFixed(2)}; p = ${m.pValue.toPrecision(4)}; n = ${m.n}; islands = ${this.artifact()?.islands ?? 0}`,
        ]
      : [];
  }

  protected readonly scatterFooter = computed<ImageFooter | null>(() => {
    const o = this.option();
    const period = this.period();
    if (!o || !period || !this.moran()) {
      return null;
    }
    return {
      title: $localize`:Title of the Moran scatter image; NAME the indicator, PERIOD, PLACES the level in the plural@@clusters.panel.imageTitle:${o.indicator.name}:name:, ${formatPeriod(period)}:period:: each place against its neighbours, by ${lowerFirst(this.catalog.levelPlural(this.level()))}:places:`,
      computed: true,
      notes: [...this.summary(), this.quadrantNote, ...this.notes(), ...this.methodNotes()],
      attributions: [
        ...new Set(
          this.sources()
            .map((s) => s.attribution)
            .filter((a) => !!a),
        ),
      ],
      disclaimer: dataDisclaimer(this.appName),
    };
  });

  protected exportCsv(): void {
    const o = this.option();
    if (!o || !this.moran()) {
      return;
    }
    const unit = o.indicator.unit;
    const alpha = this.significance();
    const header = [
      'geo_id',
      lowerFirst(this.catalog.levelName(this.level())) || 'name',
      `${o.indicator.name} [${unit}]`,
      `neighbours_mean [${unit}]`,
      'neighbours_counted',
      'value_standardised',
      'neighbours_mean_standardised',
      'local_moran_i',
      'pseudo_p',
      `category_p_${alpha}`,
    ];
    const rows = this.rows().map((r) => [
      r.id,
      this.geography.name(r.id),
      r.value,
      Number(r.neighboursMean.toPrecision(10)),
      r.neighbours,
      Number(r.x.toFixed(4)),
      Number(r.y.toFixed(4)),
      Number(r.localI.toFixed(4)),
      r.pseudoP,
      r.category,
    ]);
    downloadCsv(`${this.fileName()}.csv`, header, rows, [
      ...this.summary(),
      ...this.notes(),
      ...this.methodNotes(),
      ...creditLines(credits(this.creditParts(), this.appName)),
    ]);
  }
}
