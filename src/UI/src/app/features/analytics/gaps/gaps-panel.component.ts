import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  input,
  output,
  untracked,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { CatalogStore, IndicatorOption } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { settledFor } from '../../../core/stores/resource-value';
import {
  creditLines,
  credits,
  dataDisclaimer,
  datasetCredit,
} from '../../../core/data/download-credits';
import { formatNumber, formatPeriod, formatValue, unitLabel } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CATEGORICAL } from '../../../core/theme/palette';
import { GeoLevel } from '../../../interfaces/geography';
import { lorenzCurve, spreadOf } from '../../../shared/analytics/inequality';
import {
  LineChartComponent,
  LineSeries,
} from '../../../shared/charts/line-chart/line-chart.component';
import { ScatterChartComponent } from '../../../shared/charts/scatter-chart/scatter-chart.component';
import { downloadCsv, slug } from '../../../shared/export/export';
import { ImageExportComponent } from '../../../shared/export/image-export/image-export.component';
import { ImageFooter } from '../../../shared/export/image-credits';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { AnalyticsQuery, PanelUrlReport } from '../analytics-url-state';
import { GapsUrlState } from '../gaps-url-state';
import { GapsCatchUp } from './gaps-catch-up.service';
import { GapsGalleryComponent } from './gaps-gallery.component';
import { cardTheme } from './gaps-templates';
import { gapsLinkNotices } from './gaps-link-notices';
import { gapUnitText, measureDecimals, measureUnit, measureValue } from './gaps-measures';
import { gapsNotes, spreadCsv } from './gaps-report';
import { sinceMethodText } from '../../../shared/analytics/series-breaks';
import { GapsSelection } from './gaps-selection.service';
import { availableGapsTemplates, gapsCards, matchingGapsTemplate } from './gaps-templates';
import {
  CATCH_TITLE,
  catchTitleImage,
  GapMeasure,
  lorenzTitle,
  MEASURE_HINTS,
  MEASURE_LABELS,
  noRatioReason,
  overTimeTitle,
  RANKED_ONLY_NOTE,
  weightedLabel,
} from './gaps-texts';
import { GapsWeighting } from './gaps-weighting.service';
import { applyWeighting } from './gaps-weights';
import { LorenzChartComponent } from './lorenz-chart.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { OpenInComponent } from '../../../shared/ui/open-in/open-in.component';

/**
 * Analytics "Gaps" tab (wave 20b, agent A1; plan question 6): one ranked indicator at one level, every period. Per
 * period the coefficient of variation, Gini and the top fifth against the bottom fifth (fifths by value at each period),
 * a line over time of the measure picked, the Lorenz curve of a picked period, and on one click "Did the places behind
 * catch up?": each place's start value against its change to the latest period, with Spearman's ρ, n and ρ with size
 * held fixed (the links' size control, population density) as chips. Gini, the Lorenz curve, the coefficient of
 * variation and the ratio only for totals and rates with every value ≥ 0 (`ratioBasis`), else the reason is said.
 * Sensitive and categorical indicators are never offered (ADR-0048). Ask and point: no verdict sentence, results only
 * as numbers. State in the URL (`features/analytics/gaps-url-state.ts`). Wave 21: the country's example questions
 * (`content/<CC>.examples.<language>.json` `gaps`, ADR-0070) as a gallery above the controls, and "What to look for"
 * while the view is one of them. Wave 22: "Weight by population" (`gapw=1`, rates only): Gini, the coefficient of
 * variation, the mean and the Lorenz curve with each place counted by its population of the same year
 * (`gaps-weights.ts`); the fifths, their ratio and gap still count places.
 */
@Component({
  selector: 'lx-gaps-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OpenInComponent,
    ScrollHintDirective,
    GapsGalleryComponent,
    IconComponent,
    ImageExportComponent,
    IndicatorSelectComponent,
    LineChartComponent,
    LorenzChartComponent,
    MatButton,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatSelectModule,
    ScatterChartComponent,
    SourceAttributionComponent,
    SourceChipComponent,
    ViewStateComponent,
  ],
  providers: [FORM_FIELD_DEFAULTS, GapsSelection, GapsCatchUp, GapsWeighting],
  templateUrl: './gaps-panel.component.html',
  styleUrl: './gaps-panel.component.scss',
})
export class GapsPanelComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly config = inject(APP_CONFIG);
  private readonly selection = inject(GapsSelection);
  private readonly catchUp = inject(GapsCatchUp);
  private readonly weighting = inject(GapsWeighting);
  private readonly content = inject(ContentStore);

  readonly gapind = input<string>();
  readonly gaplevel = input<string>();
  readonly gapmeasure = input<string>();
  readonly gapperiod = input<string>();
  readonly gapcatch = input<string>();
  readonly gapfrom = input<string>();
  readonly gapchange = input<string>();
  readonly gapw = input<string>();
  readonly gtheme = input<string>();

  readonly stateChange = output<PanelUrlReport<GapsUrlState>>();

  protected readonly rankedOnly = RANKED_ONLY_NOTE;
  protected readonly catchTitle = CATCH_TITLE;
  protected readonly indicatorGroups = this.selection.indicatorGroups;
  protected readonly indicatorKey = this.selection.indicatorKey;
  protected readonly option = this.selection.option;
  protected readonly level = this.selection.level;
  protected readonly levelOptions = this.selection.levelOptions;
  protected readonly levelNoun = this.selection.levelNoun;
  protected readonly basis = this.selection.basis;
  protected readonly measure = this.selection.measure;
  protected readonly period = this.selection.period;
  protected readonly periodOptions = this.selection.periodOptions;
  protected readonly catchOn = this.selection.catchOn;
  protected readonly catchActive = this.selection.catchActive;
  protected readonly catchReason = this.selection.catchReason;
  protected readonly from = this.selection.from;
  protected readonly fromOptions = this.selection.fromSelectOptions;
  protected readonly change = this.selection.change;
  protected readonly end = this.selection.end;

  constructor() {
    this.selection.connect({
      gapind: this.gapind,
      gaplevel: this.gaplevel,
      gapmeasure: this.gapmeasure,
      gapperiod: this.gapperiod,
      gapcatch: this.gapcatch,
      gapfrom: this.gapfrom,
      gapchange: this.gapchange,
      gapw: this.gapw,
    });
    this.content.loadExamples();
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const query: AnalyticsQuery = {
        gapind: this.gapind(),
        gaplevel: this.gaplevel(),
        gapmeasure: this.gapmeasure(),
        gapperiod: this.gapperiod(),
        gapcatch: this.gapcatch(),
        gapfrom: this.gapfrom(),
        gapchange: this.gapchange(),
        gapw: this.gapw(),
        gtheme: this.gtheme(),
      };
      const state = this.state();
      const notices = this.notices();
      untracked(() => {
        this.lastEmitted = state;
        this.stateChange.emit({ state, notices, query });
      });
    });
  }

  // ---- Values and measures ----

  /** Every period's measures and break (from the pipeline's file, or the loaded values), and the coverage gaps left out. */
  private readonly rows = this.selection.rows;
  private readonly valuesAt = this.selection.valuesAt;
  /** Each place once, as published (the CSV's columns). */
  private readonly placeSpreads = computed(() =>
    this.rows().rows.map((r) => spreadOf(r.summary, this.basis())),
  );

  // ---- Weight by population (wave 22, gaps-weighting.service.ts) ----

  protected readonly weightActive = this.weighting.active;
  protected readonly weightReason = this.weighting.reason;
  protected readonly weighted = this.weighting.weighted;
  protected readonly weightHint = this.weighting.hint;
  protected readonly weightings = this.weighting.periods;
  protected readonly weightChips = this.weighting.chips;

  /** The measures shown: Gini and the coefficient of variation weighted while weighted. */
  protected readonly spreads = computed(() => {
    const weightings = this.weightings();
    return weightings.length > 0
      ? this.placeSpreads().map((s, i) => applyWeighting(s, weightings[i]))
      : this.placeSpreads();
  });
  /** A measure's label, "(by population)" for Gini and the coefficient of variation while weighted. */
  private label(m: GapMeasure): string {
    return this.weighted() && (m === 'gini' || m === 'cv')
      ? weightedLabel(MEASURE_LABELS[m])
      : MEASURE_LABELS[m];
  }
  protected readonly measureOptions = computed(() =>
    this.selection.measureOptions().map((m) => ({ value: m, label: MEASURE_LABELS[m] })),
  );
  protected readonly measureHint = computed(() => {
    const m = this.measure();
    return m ? MEASURE_HINTS[m] : '';
  });
  protected readonly noRatio = computed(() => {
    const indicator = this.option()?.indicator;
    return !this.basis() && indicator ? noRatioReason(indicator.unit) : null;
  });
  /** The measure's line over time. */
  protected readonly series = computed<LineSeries[]>(() => {
    const m = this.measure();
    if (!m) {
      return [];
    }
    // A break in the indicator's series breaks the measure's line there, with the flag's words (ADR-0080 idea 3).
    const breaks = new Map(this.rows().rows.map((r) => [r.summary.period, r.breakFlag]));
    const points = this.spreads().flatMap((s) => {
      const value = measureValue(s, m);
      return value === null
        ? []
        : [{ period: s.period, value, flag: breaks.get(s.period) ?? null }];
    });
    return points.length > 0 ? [{ id: m, name: this.label(m), color: CATEGORICAL[0], points }] : [];
  });
  protected readonly lineUnit = computed(() => this.unitOf(this.measure()));
  private unitOf(m: GapMeasure | null): string {
    return measureUnit(m, this.option()?.indicator.unit ?? '');
  }
  protected readonly lineDecimals = computed(() =>
    measureDecimals(this.measure(), this.option()?.indicator),
  );

  /** One chip per measure: its value at the first and the latest period with one. */
  protected readonly chips = computed(() => {
    const spreads = this.spreads();
    return this.selection.measureOptions().flatMap((m) => {
      const valued = spreads.filter((s) => measureValue(s, m) !== null);
      const last = valued.at(-1);
      // Two periods are set beside each other only when no break in the series lies between them (ADR-0106).
      const changed = last && this.selection.lastBreak(valued[0].period, last.period);
      const first = changed ? valued.find((s) => s.period >= changed) : valued[0];
      if (!first || !last) {
        return [];
      }
      const unit = this.unitOf(m);
      const decimals = measureDecimals(m, this.option()?.indicator);
      const text = (v: number | null) => formatValue(v, unit, decimals);
      return [
        {
          key: m,
          label: this.label(m),
          periods:
            first === last
              ? formatPeriod(last.period)
              : `${formatPeriod(first.period)} → ${formatPeriod(last.period)}`,
          since: changed ? sinceMethodText(changed) : null,
          value:
            first === last
              ? text(measureValue(last, m))
              : `${text(measureValue(first, m))} → ${text(measureValue(last, m))}`,
        },
      ];
    });
  });

  /** The Lorenz curve of the picked period (weighted while weighted); null without a ratio basis or valid values. */
  protected readonly lorenz = computed(() => {
    const period = this.period();
    const values = period ? this.valuesAt().get(period) : undefined;
    if (!this.basis() || !values) {
      return null;
    }
    return this.weighted()
      ? this.weighting.lorenz(period!, values)
      : lorenzCurve([...values.values()]);
  });
  /** Weighted, and the picked period has no population of its year. */
  protected readonly lorenzNoPopulation = computed(() =>
    this.weighting.noPopulation(this.period()),
  );
  protected readonly lorenzLoading = this.weighting.lorenzLoading;
  protected readonly lorenzGini = computed(
    () => this.spreads().find((s) => s.period === this.period())?.gini ?? null,
  );

  protected readonly notes = computed(() =>
    gapsNotes({
      levelNoun: this.levelNoun(),
      indicator: this.option()?.indicator,
      basis: this.basis(),
      periods: this.rows().rows.map((r) => ({
        period: r.summary.period,
        seriesBreak: r.seriesBreak,
      })),
      spreads: this.spreads(),
      gaps: this.rows().gaps,
      levelCount: (n) => this.levelCount(n),
      weighting: this.weighting.notesInput(),
    }),
  );

  // ---- Catching up (gaps-catch-up.service.ts) ----

  protected readonly changeOptions = this.catchUp.changeOptions;
  protected readonly changeHint = this.catchUp.changeHint;
  protected readonly catchResult = this.catchUp.result;
  protected readonly catchQuestionText = this.catchUp.questionText;
  protected readonly scatter = this.catchUp.scatter;
  protected readonly catchChips = this.catchUp.chips;
  protected readonly catchBroken = this.catchUp.broken;
  protected readonly catchLoading = this.catchUp.loading;
  protected readonly catchNotesList = this.catchUp.notes;

  // ---- Sources and credits ----

  protected readonly indicatorSources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );
  /** Every dataset used: the indicator, the populations while weighted, the size control while catching up is open. */
  private readonly usedOptions = computed(() => {
    const list = [
      this.option(),
      ...this.weighting.options(),
      this.catchResult()?.partial ? this.selection.controlOption() : undefined,
    ].filter((o): o is IndicatorOption => !!o);
    return list.filter((o, i) => list.findIndex((other) => other.key === o.key) === i);
  });
  protected readonly sources = computed(() =>
    this.catalog.sources([...new Set(this.usedOptions().flatMap((o) => o.dataset.sourceIds))]),
  );

  // ---- State and the link ----

  protected readonly state = computed<GapsUrlState>(() => ({
    indicator: this.indicatorKey(),
    level: this.level(),
    measure: this.measure(),
    period: this.period(),
    catchUp: this.catchActive(),
    from: this.catchActive() ? this.from() : null,
    change: this.catchActive() ? this.change() : null,
    weighted: this.weightActive(),
    theme: this.theme(),
  }));

  protected readonly loading = computed(
    () =>
      this.selection.outline.isLoading() ||
      this.selection.seriesIndex.isLoading() ||
      this.selection.seriesArtifact.isLoading() ||
      this.selection.index.isLoading() ||
      this.selection.links.isLoading() ||
      this.selection.controlOutline.isLoading() ||
      this.selection.controlIndex.isLoading() ||
      this.weighting.loading(),
  );
  protected readonly failed = computed(
    () => !!this.selection.outline.error() || !!this.selection.index.error(),
  );
  private readonly ready = computed(() => {
    const id = this.option()?.dataset.id;
    return (
      !!this.catalog.catalog() &&
      this.geography.entities().length > 0 &&
      (!id || settledFor(id, this.selection.outline, this.selection.index)) &&
      !this.selection.seriesIndex.isLoading() &&
      !this.selection.seriesArtifact.isLoading() &&
      !this.weighting.loading()
    );
  });
  private lastEmitted: GapsUrlState | null = null;

  /** Why parts of the link were not used; a value that echoes the panel's own last choice is not reported. */
  private notices(): string[] {
    return gapsLinkNotices(
      this.selection,
      this.catalog,
      untracked(() => this.lastEmitted),
    );
  }

  // ---- Examples (wave 21, ADR-0070) ----

  /** The examples the catalog can open as they are (`gaps-templates.ts`); none where none are published. */
  protected readonly examples = computed(() =>
    availableGapsTemplates(
      this.content.gapsTemplates() ?? [],
      this.catalog.datasets(),
      this.selection.comparableLevels(),
    ),
  );
  protected readonly cards = computed(() =>
    gapsCards(
      this.examples(),
      (t) => this.catalog.indicatorOption(t.indicator)?.indicator,
      (l) => this.catalog.levelPlural(l),
    ),
  );
  /**
   * The gallery's theme filter: the link's, kept only while some example has the theme (an unknown one is ignored).
   * Until the examples are read nothing is known of it, so the link keeps it.
   */
  private readonly themeInput = linkedSignal<string | null>(() => this.gtheme() ?? null);
  protected readonly theme = computed(() => {
    const id = this.themeInput();
    const known = !this.content.gapsTemplates() || this.cards().some((c) => cardTheme(c) === id);
    return id && known ? id : null;
  });
  protected setTheme(id: string | null): void {
    this.themeInput.set(id);
  }

  /** The example the view is (also from a shared link); its question and what to look for show under the controls. */
  protected readonly activeTemplate = computed(() =>
    matchingGapsTemplate(this.examples(), this.state()),
  );

  // ---- Controls ----

  protected setIndicator(key: string): void {
    this.indicatorKey.set(key);
  }

  protected setMeasure(value: GapMeasure): void {
    this.measure.set(value);
  }

  protected setWeighted(on: boolean): void {
    this.weighting.on.set(on);
  }

  protected toggleCatch(): void {
    this.catchOn.update((on) => !on);
  }

  // ---- Formatting ----

  protected fixed(value: number): string {
    return formatNumber(value);
  }

  protected num(value: number | null, decimals?: number): string {
    return formatNumber(value, decimals ?? this.option()?.indicator.decimals ?? 0);
  }

  protected ratioText(value: number | null, decimals: number): string {
    return formatNumber(value, decimals);
  }

  protected periodText(period: string): string {
    return formatPeriod(period);
  }

  protected readonly unitText = computed(() => unitLabel(this.option()?.indicator.unit ?? ''));
  protected readonly gapUnitText = computed(() => gapUnitText(this.option()?.indicator.unit ?? ''));
  protected readonly gapDecimals = computed(() => measureDecimals('gap', this.option()?.indicator));

  protected levelName(level: GeoLevel | null): string {
    return this.catalog.levelName(level);
  }

  protected levelCount(n: number): string {
    return this.catalog.levelCount(this.level(), n);
  }

  // ---- Downloads ----

  private creditParts() {
    const level = this.level();
    return this.usedOptions().map((o) =>
      datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
        appName: this.config.appName,
        indicatorIds: [o.indicator.id],
        levels: level ? [level] : undefined,
        levelName: (l: GeoLevel) => this.levelName(l),
      }),
    );
  }

  private footer(title: string, notes: readonly string[]): ImageFooter {
    return {
      title,
      computed: true,
      notes,
      attributions: [
        ...new Set(
          this.sources()
            .map((s) => s.attribution)
            .filter((a) => !!a),
        ),
      ],
      disclaimer: dataDisclaimer(this.config.appName),
    };
  }

  protected readonly lineFooter = computed<ImageFooter | null>(() => {
    const m = this.measure();
    const o = this.option();
    return m && o && this.series().length > 0
      ? this.footer(
          overTimeTitle(
            this.label(m),
            o.indicator.name,
            lowerFirst(this.catalog.levelPlural(this.level())),
          ),
          this.notes(),
        )
      : null;
  });
  protected readonly lorenzFooter = computed<ImageFooter | null>(() => {
    const o = this.option();
    const period = this.period();
    return o && period && this.lorenz()
      ? this.footer(
          lorenzTitle(o.indicator.name, period, lowerFirst(this.catalog.levelPlural(this.level()))),
          this.notes(),
        )
      : null;
  });
  protected readonly catchFooter = computed<ImageFooter | null>(() => {
    const o = this.option();
    const chips = this.catchChips();
    return o && chips && this.from() && this.end()
      ? this.footer(catchTitleImage(o.indicator.name, this.from()!, this.end()!), [
          `ρ = ${chips.rho}; n = ${chips.n}`,
          ...(chips.partialN
            ? [
                $localize`:Note under a downloaded picture; Spearman's rho with the size control held fixed, n the places counted@@gaps.panel.partialNote:ρ with size held fixed = ${chips.partial}:rho:; n = ${chips.partialN}:n:`,
              ]
            : []),
          ...this.catchNotesList(),
        ])
      : null;
  });
  protected readonly exportName = computed(() =>
    slug(`gaps-${this.option()?.indicator.id ?? 'indicator'}-${this.level() ?? ''}`),
  );

  protected exportCsv(): void {
    const option = this.option();
    if (!option) {
      return;
    }
    const { header, rows } = spreadCsv(
      this.placeSpreads(),
      option.indicator.unit,
      this.weighting.csvInput(),
    );
    downloadCsv(`${this.exportName()}.csv`, header, rows, [
      ...this.notes(),
      ...creditLines(credits(this.creditParts(), this.config.appName)),
    ]);
  }

  protected exportCatchCsv(): void {
    const csv = this.catchUp.csv();
    if (!csv) {
      return;
    }
    downloadCsv(
      `${this.exportName()}-catching-up-${csv.from}-${csv.to}.csv`,
      csv.header,
      csv.rows,
      [
        ...csv.summary,
        ...this.catchNotesList(),
        ...this.notes(),
        ...creditLines(credits(this.creditParts(), this.config.appName)),
      ],
    );
  }
}
