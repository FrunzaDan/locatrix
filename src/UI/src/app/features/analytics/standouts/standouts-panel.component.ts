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
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { didNotLoad, isNotPublished } from '../../../core/data/catalog-files';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { creditLines, credits, datasetCredit } from '../../../core/data/download-credits';
import { inStandouts } from '../../../shared/analytics/analytics-questions';
import { defaultPeriod } from '../../../core/data/indicator-kind';
import { formatNumber, formatPeriod, formatValue } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { settledFor, valueOf } from '../../../core/stores/resource-value';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { IndicatorOption, parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { rankedValuesAt } from '../../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import {
  fitFromValues,
  controlNeeds,
  furthest,
  isControlDataset,
  MIN_STANDOUT_PLACES,
  STANDOUT_LIST_SIZE,
  StandoutPlaceFit,
  standoutClasses,
  standoutClassOf,
  standoutControls,
} from '../../../shared/analytics/standouts';
import {
  controlName,
  pickLabel,
  rankText,
  rankWording,
  signedZ,
  STANDOUT_CAUTION,
  STANDOUT_COVERAGE,
  STANDOUT_METHOD,
  STANDOUT_PLACES,
  standoutSideText,
} from '../../../shared/analytics/standouts-texts';
import { downloadCsv, slug } from '../../../shared/export/export';
import { PlaceNames } from '../../../shared/geography/place-names';
import { isDenominator } from '../../../shared/indicators/indicator-concepts';
import { featuredFirst, groupIndicators } from '../../../shared/indicators/indicator-groups';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { sidesOf, traitNotes } from '../../../shared/indicators/indicator-traits';
import { mapLevels } from '../../../shared/map/map-levels';
import { placeLink, AppLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import {
  AnalyticsQuery,
  choiceNotice,
  PanelUrlReport,
  resolveChoice,
} from '../analytics-url-state';
import { StandoutsUrlState } from '../standouts-url-state';
import { placeSelection } from './standouts-place-selection';
import { StandoutsMapComponent } from './standouts-map.component';
import {
  csvFitNote,
  listHeading,
  noFitReason,
  StandoutRowData,
  standoutRows,
  standoutsCsv,
} from './standouts-report';
import { PointedPlace } from '../../../shared/pointed-place/pointed-place.service';
import { PointsAtDirective } from '../../../shared/pointed-place/points-at.directive';
import { OpenInComponent } from '../../../shared/ui/open-in/open-in.component';

const SIDES = ['above', 'below'] as const;
type Side = (typeof SIDES)[number];

/**
 * The Analytics "Stand-outs" tab (ADR-0087): which places sit far from what their size and wealth predict on one
 * indicator? The browser fits the indicator's percentile ranks on the controls' ranks (`shared/analytics/standouts.ts`,
 * the build's method): chips R², n and residual SD, the controls with their periods and sources, a map of z (±1, ±3),
 * the places furthest above and below (`sodir` keeps one list), every place in a table behind a disclosure, and a CSV
 * with the credits. The controls are the level's in `links.json`; a level without any is not offered, with the reason.
 * Sensitive, categorical and modelled indicators and the controls themselves are never offered. Ask and point: numbers
 * only, never a verdict; the notes say a stand-out can be a data error, a one-off, a definition, or real.
 */
@Component({
  selector: 'lx-standouts-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OpenInComponent,
    PointsAtDirective,
    IconComponent,
    IndicatorSelectComponent,
    MatButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    RouterLink,
    ScrollHintDirective,
    SourceAttributionComponent,
    SourceChipComponent,
    StandoutsMapComponent,
    ViewStateComponent,
  ],
  providers: [PointedPlace],
  templateUrl: './standouts-panel.component.html',
  styleUrl: './standouts-panel.component.scss',
})
export class StandoutsPanelComponent {
  readonly soind = input<string>();
  readonly solevel = input<string>();
  readonly soperiod = input<string>();
  readonly sodir = input<string>();
  readonly soplace = input<string>();

  readonly stateChange = output<PanelUrlReport<StandoutsUrlState>>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly config = inject(APP_CONFIG);
  private readonly theme = inject(COLOR_THEME);

  protected readonly caution = STANDOUT_CAUTION;
  protected readonly notes = [STANDOUT_METHOD, STANDOUT_PLACES, STANDOUT_COVERAGE];
  protected readonly listSize = formatNumber(STANDOUT_LIST_SIZE);

  // ---- The controls of each level (links.json) ----

  private readonly links = rxResource({ stream: () => this.dataSource.links() });
  private readonly linksSettled = computed(() => !!valueOf(this.links) || !!this.links.error());
  /** Catalog levels with enough places for a fit, coarse first. */
  private readonly placeLevels = computed<GeoLevel[]>(() => {
    const counts = new Map<GeoLevel, number>();
    for (const e of this.geography.entities()) {
      counts.set(e.level, (counts.get(e.level) ?? 0) + 1);
    }
    return (this.catalog.country()?.levels ?? [])
      .map((l) => l.id)
      .filter((l) => (counts.get(l) ?? 0) >= MIN_STANDOUT_PLACES);
  });
  private controlsOf(level: GeoLevel | null) {
    return standoutControls(valueOf(this.links), this.geography.countryCode, level);
  }
  /** Levels with controls: only these are offered. */
  private readonly fitLevels = computed(() =>
    this.placeLevels().filter((l) => this.controlsOf(l).length > 0),
  );
  /** Why the other levels are not offered, in words. */
  protected readonly levelReasons = computed(() =>
    valueOf(this.links) || this.noLinks()
      ? this.placeLevels()
          .filter((l) => this.controlsOf(l).length === 0)
          .map((l) => {
            const level = lowerFirst(this.catalog.levelPlural(l));
            return $localize`:Why a level of places is not offered in the Stand-outs tab; LEVEL e.g. municipalities@@standouts.panel.noControls:Not offered for ${level}:level:: no figures for their size and wealth are published.`;
          })
      : [],
  );
  /** The levels a dataset may be fitted at: those with controls, none of them from the dataset itself. */
  private fittableLevels(dataset: {
    readonly id: string;
    readonly geoLevels: readonly GeoLevel[];
  }) {
    return this.fitLevels().filter(
      (l) => dataset.geoLevels.includes(l) && !isControlDataset(dataset.id, this.controlsOf(l)),
    );
  }

  // ---- Indicator, level, period, side ----

  /** Non-sensitive, numeric, observed indicators that are not a control (ADR-0087). */
  protected readonly indicatorGroups = computed(() =>
    groupIndicators(
      this.catalog
        .indicatorOptions()
        .filter((o) => inStandouts(o) && this.fittableLevels(o.dataset).length > 0),
      this.fitLevels(),
    ),
  );
  private readonly keys = computed(() =>
    this.indicatorGroups().flatMap((g) => g.items.map((i) => i.value)),
  );
  private readonly indicatorChoice = computed(() => {
    const featured = this.catalog.featured();
    const option = (k: string) => this.catalog.indicatorOption(parseIndicatorKey(k));
    const ordered = featuredFirst(
      this.keys(),
      [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])],
      option,
    );
    const fallback =
      ordered.find((k) => {
        const o = option(k);
        return !!o && !isDenominator(o.indicator);
      }) ??
      ordered[0] ??
      null;
    return resolveChoice(this.soind(), this.keys(), fallback);
  });
  protected readonly indicatorKey = linkedSignal<string | null>(() => this.indicatorChoice().value);
  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );

  /** Levels the indicator is published at with controls from other datasets ("same dataset as a control"). */
  private readonly levels = computed(() => {
    const dataset = this.option()?.dataset;
    return dataset ? this.fittableLevels(dataset) : [];
  });
  private readonly levelChoice = computed(() => {
    const levels = this.levels();
    const coarse = mapLevels(this.catalog.boundaryLevels()).coarse;
    return resolveChoice(
      this.solevel(),
      levels,
      coarse && levels.includes(coarse) ? coarse : (levels[0] ?? null),
    );
  });
  protected readonly level = linkedSignal<GeoLevel | null>(() => this.levelChoice().value);
  protected readonly levelOptions = computed(() =>
    this.levels().map((id) => ({ id, label: this.catalog.levelPlural(id) })),
  );
  protected readonly levelNoun = computed(() => lowerFirst(this.catalog.levelName(this.level())));
  protected readonly levelHeading = computed(() => this.catalog.levelName(this.level()));
  private readonly placeIds = computed(() => {
    const level = this.level();
    return new Set(level ? this.geography.atLevel(level).map((p) => p.id) : []);
  });

  private readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  private readonly periodsKnown = computed(
    () => valueOf(this.outline)?.datasetId === this.option()?.dataset.id || !!this.outline.error(),
  );
  /** The indicator's periods at the level, latest first. */
  private readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const option = this.option();
    const level = this.level();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? [...outline.periods(option.indicator.id, level, this.placeIds())].reverse()
      : [];
  });
  private readonly periodChoice = computed(() => {
    if (!this.periodsKnown() || this.outline.error()) {
      return { value: this.soperiod() ?? null, rejected: null };
    }
    const periods = this.periods();
    return resolveChoice(
      this.soperiod(),
      periods,
      defaultPeriod(periods, this.option()?.indicator, periods[0]) ?? null,
    );
  });
  protected readonly period = linkedSignal<string | null>(() => this.periodChoice().value);
  protected readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ value: p, label: formatPeriod(p) })),
  );

  private readonly sideChoice = computed(() => resolveChoice<Side>(this.sodir(), SIDES, null));
  protected readonly side = linkedSignal<Side | null>(() => this.sideChoice().value);

  protected readonly place = placeSelection(this.soplace, this.placeIds);

  // ---- Values and the fit ----

  /** The level's controls with their catalog entries (a control the catalog lacks is left out, and said). */
  protected readonly controls = computed(() =>
    this.controlsOf(this.level()).map((c) => {
      const option = this.catalog.indicatorOption(c.indicator);
      return {
        id: c.id,
        period: c.indicator.period,
        option,
        label: `${controlName(c.id)}: ${option?.indicator.name ?? c.indicator.indicatorId}, ${formatPeriod(c.indicator.period)}`,
        sources: this.catalog.sources(option?.dataset.sourceIds ?? []),
      };
    }),
  );
  private readonly request = computed(
    () => yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.period()]),
    { equal: sameYearsRequest },
  );
  private readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });
  private readonly controlNeeds = computed(
    () =>
      controlNeeds(
        this.controls().map((c) => ({ datasetId: c.option?.dataset.id, period: c.period })),
      ),
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private readonly controlIndexes = rxResource({
    params: () => (this.controlNeeds().length > 0 ? this.controlNeeds() : undefined),
    stream: ({ params }) => this.observations.viewInputs(params),
  });

  private readonly values = computed<ReadonlyMap<string, number> | null>(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    if (
      !index ||
      !option ||
      !period ||
      index.datasetId !== option.dataset.id ||
      !index.holds(period)
    ) {
      return null;
    }
    // As the pipeline's fit: without coverage gaps and small groups (ADR-0103).
    return rankedValuesAt(index, option, period, this.placeIds());
  });
  private readonly controlValues = computed<ReadonlyMap<string, number>[] | null>(() => {
    const indexes = valueOf(this.controlIndexes);
    const controls = this.controls();
    if (!indexes || controls.length === 0 || controls.some((c) => !c.option)) {
      return null;
    }
    const values = controls.map((c) => {
      const index = indexes.get(c.option!.dataset.id);
      return index && index.holds(c.period)
        ? rankedValuesAt(index, c.option!, c.period, this.placeIds())
        : null;
    });
    return values.every((v) => v !== null) ? (values as ReadonlyMap<string, number>[]) : null;
  });
  private readonly result = computed(() => {
    const y = this.values();
    const controls = this.controlValues();
    return y && controls ? fitFromValues(y, controls) : null;
  });
  protected readonly fit = computed(() => this.result()?.fit ?? null);
  /** Why there is no fit, in words; null while loading or with a fit. */
  protected readonly noFit = computed(() => {
    const r = this.result();
    return r && !r.fit ? noFitReason(r.n, r.reason) : null;
  });

  protected readonly direction = computed(() => sidesOf(this.option()?.indicator).direction);
  /** What the ranks are worded by: absent for a total (ADR-0097). */
  protected readonly ranksBy = computed(() => sidesOf(this.option()?.indicator).ranksBy);
  private readonly classes = computed(() => standoutClasses(this.direction()));

  protected readonly chips = computed(() => {
    const fit = this.fit();
    return fit
      ? {
          rSquared: formatNumber(fit.rSquared, 3),
          n: formatNumber(fit.n),
          sd: formatNumber(fit.residualSd, 2),
        }
      : null;
  });

  // ---- Lists and table ----

  protected readonly rows = computed<StandoutRowData[]>(() => {
    const fit = this.fit();
    const y = this.values();
    const controls = this.controlValues();
    return fit && y && controls
      ? standoutRows(fit, (id) => this.placeNames.name(id), y, controls)
      : [];
  });
  private readonly byId = computed(() => new Map(this.rows().map((r) => [r.id, r])));
  protected readonly lists = computed(() => {
    const fit = this.fit();
    const side = this.side();
    if (!fit) {
      return [];
    }
    return SIDES.filter((s) => !side || s === side).map((s) => ({
      side: s,
      heading: listHeading(s),
      rows: furthest(fit.places, s).map((p) => this.byId().get(p.id)!),
    }));
  });

  private readonly usedOptions = computed(() =>
    [this.option(), ...this.controls().map((c) => c.option)].filter(
      (o): o is IndicatorOption => !!o,
    ),
  );
  protected readonly usedDatasets = computed(() => this.usedOptions().map((o) => o.dataset));
  protected readonly valueFormat = computed(() => {
    const indicator = this.option()?.indicator;
    return (value: number) => formatValue(value, indicator?.unit ?? '', indicator?.decimals ?? 0);
  });

  // ---- Sources and notes ----

  protected readonly indicatorSources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );
  protected readonly sources = computed(() =>
    this.catalog.sources([...new Set(this.usedOptions().flatMap((o) => o.dataset.sourceIds))]),
  );
  protected readonly traitNotes = computed(() => traitNotes(this.option()?.indicator));

  // ---- State and the link ----

  protected readonly state = computed<StandoutsUrlState>(() => ({
    indicator: this.indicatorKey(),
    level: this.level(),
    period: this.period(),
    direction: this.side(),
    place: this.place.selected(),
  }));
  protected readonly loading = computed(() =>
    [this.links, this.outline, this.index, this.controlIndexes].some((r) => r.isLoading()),
  );
  protected readonly failed = computed(
    () =>
      didNotLoad(this.links.error()) ||
      [this.outline, this.index, this.controlIndexes].some((r) => !!r.error()),
  );
  /** The build published no links file, so there are no controls (a file that did not load is `failed`). */
  protected readonly noLinks = computed(() => isNotPublished(this.links.error()));
  private readonly ready = computed(() => {
    const id = this.option()?.dataset.id;
    return (
      !!this.catalog.catalog() &&
      this.geography.entities().length > 0 &&
      this.linksSettled() &&
      (!id || settledFor(id, this.outline))
    );
  });
  private lastEmitted: StandoutsUrlState | null = null;

  constructor() {
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const query: AnalyticsQuery = {
        soind: this.soind(),
        solevel: this.solevel(),
        soperiod: this.soperiod(),
        sodir: this.sodir(),
        soplace: this.soplace(),
      };
      const state = this.state();
      const notices = this.notices();
      untracked(() => {
        this.lastEmitted = state;
        this.stateChange.emit({ state, notices, query });
      });
    });
  }

  /** Why parts of the link were not used; a value that echoes the panel's own last choice is not reported. */
  private notices(): string[] {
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
    push(
      this.indicatorChoice(),
      last?.indicator,
      $localize`:Noun in a link notice of the Stand-outs tab@@standouts.panel.indicatorNoun:indicator`,
      (v) => {
        const o = this.catalog.indicatorOption(parseIndicatorKey(v));
        return o ? `${o.indicator.name} (${o.dataset.title})` : null;
      },
    );
    push(
      this.levelChoice(),
      last?.level,
      $localize`:Noun in a link notice of the Stand-outs tab@@standouts.panel.levelNoun:level of places`,
      (v) => lowerFirst(this.catalog.levelPlural(v as GeoLevel)),
    );
    push(
      this.periodChoice(),
      last?.period,
      $localize`:Noun in a link notice of the Stand-outs tab@@standouts.panel.periodNoun:period`,
      formatPeriod,
    );
    push(
      this.sideChoice(),
      last?.direction,
      $localize`:Noun in a link notice of the Stand-outs tab; the list shown, above or below@@standouts.panel.sideNoun:list`,
      () => null,
    );
    return notices;
  }

  // ---- Controls ----

  protected readonly setIndicator = (key: string): void => this.indicatorKey.set(key);

  protected setSide(value: string): void {
    this.side.set(value === 'above' || value === 'below' ? value : null);
  }

  // ---- Formatting ----

  protected readonly formatValue = (value: number): string => this.valueFormat()(value);

  protected formatControl(value: number, index: number): string {
    const indicator = this.controls()[index]?.option?.indicator;
    return formatValue(value, indicator?.unit ?? '', indicator?.decimals ?? 0);
  }

  protected readonly wording = computed(() => rankWording(this.ranksBy()));
  protected readonly pickLabel = pickLabel;
  protected readonly rank = (value: number): string => rankText(value, this.ranksBy());
  protected readonly z = (value: number): string => signedZ(value);
  protected readonly sideOf = (p: StandoutPlaceFit): string =>
    standoutSideText(standoutClassOf(p.z, this.classes())?.sense ?? 'neutral');

  protected colorOf(p: StandoutPlaceFit): string {
    return themedColor(standoutClassOf(p.z, this.classes())?.color ?? '', this.theme());
  }

  /** A place's page, at its value of the indicator. */
  protected readonly placeLink = (id: string): AppLink => placeLink(id, this.option()?.ref);

  // ---- Download ----

  protected exportCsv(): void {
    const option = this.option();
    const fit = this.fit();
    const level = this.level();
    if (!option || !fit || !level) {
      return;
    }
    const controls = this.controls();
    const { header, rows } = standoutsCsv(this.rows(), (id) => this.geography.name(id), {
      levelNoun: this.levelNoun(),
      indicator: `${option.indicator.name} ${this.period() ?? ''}`.trim(),
      unit: option.indicator.unit,
      direction: this.ranksBy(),
      controls: controls.map((c) => ({
        label: `${controlName(c.id)}: ${c.option?.indicator.name ?? c.id} ${c.period}`,
        unit: c.option?.indicator.unit ?? '',
      })),
    });
    const parts = this.usedOptions().map((o) =>
      datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
        appName: this.config.appName,
        indicatorIds: [o.indicator.id],
        levels: [level],
        levelName: (l: GeoLevel) => this.catalog.levelName(l),
      }),
    );
    downloadCsv(
      `${slug(`standouts-${option.indicator.id}-${level}-${this.period() ?? ''}`)}.csv`,
      header,
      rows,
      [
        csvFitNote(fit),
        STANDOUT_CAUTION,
        ...this.notes,
        ...this.traitNotes(),
        ...creditLines(credits(parts, this.config.appName)),
      ],
    );
  }
}
