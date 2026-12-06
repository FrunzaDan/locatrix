import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  PendingTasks,
  resource,
  signal,
  Signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CatalogStore, IndicatorOption } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { pearson } from '../../utils/stats';
import { mapLevels } from '../../utils/map-levels';
import {
  comparisonText,
  indicatorReference,
  referenceScale,
  verdictOf,
} from '../../utils/color-scale';
import { MeasuredValues, mergeGaps, splitCoverageGaps } from '../../utils/coverage-gaps';
import { IndicatorDefinition, parseIndicatorKey } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import {
  AxisSpec,
  ScatterChartComponent,
  ScatterPoint,
} from '../charts/scatter-chart/scatter-chart.component';
import { Scatter3dChartComponent } from '../charts/scatter3d-chart/scatter3d-chart.component';
import { IconComponent } from '../icon/icon.component';
import { IndicatorSelectComponent } from '../indicator-select/indicator-select.component';
import { SourceChipComponent } from '../source-chip/source-chip.component';
import { placeLink } from '../../utils/app-links';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { downloadCsv, slug } from '../../utils/export';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { creditLines, credits, datasetCredit, dataDisclaimer } from '../../utils/download-credits';
import { lowerFirst } from '../../utils/text';
import {
  availableTemplates,
  isTemplate3d,
  matchingTemplate,
  templateQueryParams,
} from '../../utils/correlation-templates';
import { formatNumber, formatPeriod, formatValue } from '../../utils/format';
import {
  readAgreement,
  readCorrelation,
  readThreeWay,
  readWithinGroups,
} from '../../utils/correlation-reading';
import { ancestorAt, parentLevelOf } from '../../utils/place-groups';
import { MIN_GROUP_SIZE } from '../../utils/stats';
import { featuredFirst, filterGroups, groupIndicators } from '../../utils/indicator-groups';
import {
  isAxisCandidate,
  isCategorical,
  isForbiddenPair,
  isSensitive,
  mayCombine,
} from '../../utils/indicator-traits';
import { CorrelationTemplate } from '../../constants/country-content.constants';
import { CORRELATION_THEME_LABELS, OTHER_THEME_LABEL } from '../../utils/correlation-themes';
import {
  filterGallery,
  OTHER_THEME,
  searchTerms,
  stepFrom,
  surprisePick,
  themeCounts,
  ThemeFilter,
} from '../../utils/correlation-gallery';
import { alphabetical, farthestFromTrend } from '../../utils/correlation-extremes';
import type { LinearFit } from '../../utils/stats';
import {
  CorrelationGalleryComponent,
  CorrelationGalleryMemory,
  GalleryExample,
} from './correlation-gallery.component';
import { categoryIcon } from '../../utils/data-icons';
import { STAT_ICONS, themeIcon } from '../../utils/correlation-icons';
import { CorrelationStatComponent } from './correlation-stat.component';
import {
  ABOVE_TREND,
  BELOW_TREND,
  FURTHEST_ABOVE,
  FURTHEST_BELOW,
  higherIn,
  lowerIn,
  noPositionText,
  positionText,
} from './gallery-texts';
import { axisNoteLines } from '../../utils/axis-notes';
import { settledFor, valueOf } from '../../utils/resource-value';
import { DatasetOutline, sameYearsRequest, yearsRequest } from '../../utils/dataset-outline';
import { ObservationIndex } from '../../utils/observation-index';
import { changeFlags, valueFlag } from '../../utils/flags';
import { percentChange, percentChanges, PERCENT_CHANGE_FORMULA } from '../../utils/computed-values';
import {
  BUBBLE_DEFAULT,
  bubbleDiameter,
  feasibleLags,
  isYear,
  lagRows,
  MAX_LAG,
  nonPositiveCount,
  populationIndicator,
  populationPeriod,
  resolveLag,
  shiftYear,
  sizeKeyValues,
} from '../../utils/correlation-options';
import {
  Choice,
  choiceNotice,
  CorrelationView,
  ON,
  PanelUrlReport,
  parseLag,
  resolveChoice,
} from '../../utils/analytics-url-state';
import {
  changeExclusions,
  changeInputs,
  changeLabel,
  computedSentence,
  gapsText,
  inputFlags,
  lagLabel,
  logBlockedText,
  logSentence,
  orList,
  placeCount,
  quoted,
  agreementSentences,
  readingSentences,
  strength,
  threeWaySentences,
  withinGroupsCsvNote,
  withinGroupsSentence,
  withinGroupsValue,
} from './correlation-texts';
import { CorrelationResidualsComponent } from './correlation-residuals.component';
import { ImageExportComponent } from '../image-export/image-export.component';
import { ImageFooter, TitleAxis, titleLabels } from '../../utils/image-credits';
import { defaultPeriod } from '../../utils/indicator-kind';
import { formatLocale } from '../../utils/locale';

/** A scatter needs at least this many places: levels with fewer are not offered. */
const MIN_PLACES = 3;

type AxisKey = 'x' | 'y' | 'z';
const AXIS_NAMES: Record<AxisKey, string> = { x: 'X', y: 'Y', z: 'Z' };

/** A computed % change on an axis (ADR-0030): its periods and the published values of both, per place. */
interface AxisChange {
  readonly from: string;
  readonly to: string;
  readonly start: ReadonlyMap<string, number>;
  readonly end: ReadonlyMap<string, number>;
  readonly missing: number;
  readonly nonPositiveBase: number;
}

/** An axis's values as plotted (published, or a % change computed from two periods), with its coverage gaps. */
interface AxisValues extends MeasuredValues {
  readonly change: AxisChange | null;
}

/** What the template needs to draw one axis's controls. */
interface AxisControls {
  readonly key: AxisKey;
  readonly legend: string;
  readonly indicator: string | null;
  readonly periods: readonly PeriodOption[];
  readonly period: string | undefined;
  /** Set when the period follows from the lag (Y only): the select is disabled and this says why. */
  readonly periodHint: string | null;
  readonly change: boolean;
  /** Why a % change is not possible (one period only), else null. */
  readonly changeHint: string | null;
  readonly fromPeriods: readonly PeriodOption[];
  readonly from: string | undefined;
  readonly log: boolean;
  /** Why a log scale is not possible, else null. */
  readonly logHint: string | null;
}

interface PeriodOption {
  readonly label: string;
  readonly value: string;
}

/**
 * Pearson correlation between two indicators across the places of one level, each at its own chosen period. The
 * levels come from the catalog: every level with at least three places (a scatter needs no map, so levels without
 * boundaries count too), and of them the ones both indicators are published at; the maps' coarse level is the default. The state
 * comes from the page's query parameters (`x`, `xperiod`, `y`, `yperiod`, `level`, and the options below) and goes
 * back through `stateChange`. Example questions (`countryContent.correlationTemplates`) are links that set those
 * parameters; while the view is exactly an example's, its notes are shown.
 *
 * Options (utils/analytics-url-state.ts): an axis can show the % change between two of its periods, computed in the
 * browser and marked as computed (`xfrom`, ADR-0030); an axis can have a log scale when every value on it is above 0
 * (`logx`; r, the trend and the reading are then of the logarithms, as plotted); on the 2D tab Y's period can follow
 * X's by a lag of k years (`lag`, with r for every feasible k), and dots can be sized by population (`size`).
 *
 * In `mode="3d"` (the Correlation (3D) tab, ADR-0028) a third indicator Z (`z`, `zperiod`) joins: the places are those
 * with all three values at a level all three are published at, the chart is a rotatable 3D scatter, and the reading
 * says what holding Z fixed does to the X–Y association (partial correlation, R² with both). Log scales and % changes
 * apply there too; the lag and the dot size are 2D only. Each tab passes the other's parameters through unchanged.
 */
@Component({
  selector: 'lx-correlation-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CorrelationGalleryComponent,
    ImageExportComponent,
    MatButton,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatSelectModule,
    MatSort,
    MatSortHeader,
    MatTableModule,
    CorrelationStatComponent,
    CorrelationResidualsComponent,
    RouterLink,
    IconComponent,
    IndicatorSelectComponent,
    ScatterChartComponent,
    Scatter3dChartComponent,
    SourceAttributionComponent,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './correlation-panel.component.html',
  styleUrl: './correlation-panel.component.scss',
})
export class CorrelationPanelComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly config = inject(APP_CONFIG);
  private readonly appName = this.config.appName;

  /** Query parameters: indicator keys (`<dataset>/<indicator>`) and periods of both axes, and the level of places. */
  readonly x = input<string>();
  readonly xperiod = input<string>();
  readonly y = input<string>();
  readonly yperiod = input<string>();
  readonly level = input<string>();
  /** Third indicator and its period (3D mode only). */
  readonly z = input<string>();
  readonly zperiod = input<string>();
  /** The earlier period of a computed % change on an axis (ADR-0030). */
  readonly xfrom = input<string>();
  readonly yfrom = input<string>();
  readonly zfrom = input<string>();
  /** Y's period = X's + this many years (2D only). */
  readonly lag = input<string>();
  /** "1": a log scale on the axis. */
  readonly logx = input<string>();
  readonly logy = input<string>();
  readonly logz = input<string>();
  /** "1": dot size by population (2D only). */
  readonly size = input<string>();
  /** Two indicators (scatter) or three (3D scatter with partial correlation). */
  readonly mode = input<'2d' | '3d'>('2d');
  /** The resolved state, emitted once both axes' observations are loaded and whenever it changes. */
  readonly stateChange = output<PanelUrlReport<CorrelationView>>();

  protected readonly is3d = computed(() => this.mode() === '3d');

  /**
   * Levels whose places can be correlated: every catalog level with at least {@link MIN_PLACES} places, coarse first.
   * A scatter needs no map, so a level without boundaries counts too.
   */
  private readonly comparableLevels = computed<readonly GeoLevel[]>(() => {
    const counts = new Map<GeoLevel, number>();
    for (const e of this.geography.entities()) {
      counts.set(e.level, (counts.get(e.level) ?? 0) + 1);
    }
    return (this.catalog.country()?.levels ?? [])
      .map((l) => l.id)
      .filter((l) => (counts.get(l) ?? 0) >= MIN_PLACES);
  });
  /** Indicators of the datasets published at one of those levels. */
  protected readonly groups = computed(() =>
    groupIndicators(
      // Categorical values are codes, never an axis (ADR-0048).
      this.catalog.indicatorOptions().filter((o) => isAxisCandidate(o.indicator)),
      this.comparableLevels(),
    ),
  );
  private readonly keys = computed(() => this.groups().flatMap((g) => g.items.map((i) => i.value)));
  /** The indicator of a key, for the pairing rule. */
  private traitsOf(key: string | null): IndicatorDefinition | undefined {
    return this.catalog.indicatorOption(parseIndicatorKey(key ?? ''))?.indicator;
  }
  /** Y's choices: never a civic indicator against a justice one, either way (ADR-0048). */
  private readonly yKeys = computed(() => {
    const x = this.traitsOf(this.xKey());
    return this.keys().filter((k) => !isForbiddenPair(x, this.traitsOf(k)));
  });
  /** Z's choices: none that would pair justice with civic data with X or Y (ADR-0048). */
  private readonly zKeys = computed(() => {
    const x = this.traitsOf(this.xKey());
    const y = this.traitsOf(this.yKey());
    return this.keys().filter((k) => mayCombine([x, y, this.traitsOf(k)]));
  });
  /** Each axis's picker groups: X every axis indicator, Y and Z only the ones that may go with the others. */
  protected readonly axisGroups = computed(() => {
    const y = new Set(this.yKeys());
    const z = new Set(this.zKeys());
    return {
      x: this.groups(),
      y: filterGroups(this.groups(), (k) => y.has(k)),
      z: filterGroups(this.groups(), (k) => z.has(k)),
    };
  });

  /** The requested X if it is offered, else the first indicator that may be ranked (ADR-0048). */
  private readonly xChoice = computed(() =>
    resolveChoice(this.x(), this.keys(), this.byRank(this.keys())[0] ?? null),
  );
  /**
   * Keys with the country's featured indicators first, then those that may be ranked, so a default axis is never a
   * sensitive one when another exists, and the first view reads the small national files of the headline indicators.
   */
  private byRank(keys: readonly string[]): string[] {
    return featuredFirst(keys, this.featuredRefs(), (k) =>
      this.catalog.indicatorOption(parseIndicatorKey(k)),
    );
  }
  /** The catalog's featured indicators (KPIs, then rankings) in their order; none in an older catalog. */
  private readonly featuredRefs = computed(() => {
    const f = this.catalog.featured();
    return [...(f?.kpis ?? []), ...(f?.rankings ?? [])];
  });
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
    const keys = this.yKeys();
    const ordered = this.byRank(keys);
    const fallback =
      ordered.find((k) => dataset(k)?.id !== x?.dataset.id && shares(k)) ??
      ordered.find((k) => k !== this.xKey() && shares(k)) ??
      ordered.find((k) => k !== this.xKey()) ??
      null;
    return resolveChoice(this.y(), keys, fallback);
  });
  protected readonly yKey = linkedSignal<string | null>(() => this.yChoice().value);
  /**
   * The third indicator (3D only): defaults to one from a third dataset that shares a level with X and Y, so the first
   * view asks a three-way question.
   */
  private readonly zChoice = computed<Choice<string>>(() => {
    if (!this.is3d()) {
      return { value: null, rejected: null };
    }
    const dataset = (k: string | null) =>
      this.catalog.indicatorOption(parseIndicatorKey(k ?? ''))?.dataset;
    const x = dataset(this.xKey());
    const y = dataset(this.yKey());
    const levels = this.comparableLevels().filter(
      (l) => x?.geoLevels.includes(l) && y?.geoLevels.includes(l),
    );
    const shares = (k: string) => levels.some((l) => dataset(k)?.geoLevels.includes(l));
    const keys = this.zKeys();
    const ordered = this.byRank(keys);
    const fallback =
      ordered.find((k) => dataset(k)?.id !== x?.id && dataset(k)?.id !== y?.id && shares(k)) ??
      ordered.find((k) => k !== this.xKey() && k !== this.yKey() && shares(k)) ??
      null;
    return resolveChoice(this.z(), keys, fallback);
  });
  protected readonly zKey = linkedSignal<string | null>(() => this.zChoice().value);

  protected readonly xOption = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.xKey() ?? '')),
  );
  protected readonly yOption = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.yKey() ?? '')),
  );
  protected readonly zOption = computed(() =>
    this.is3d() ? this.catalog.indicatorOption(parseIndicatorKey(this.zKey() ?? '')) : undefined,
  );

  /** The deployment's example questions, loaded with the panel (a chunk of their own; none until they arrive). */
  private readonly templates = resource({
    loader: () => this.config.countryContent.correlationTemplates(),
  });
  /** Example questions of this tab (with a third indicator in 3D) the catalog can show, as gallery cards. */
  protected readonly examples = computed<PanelExample[]>(() =>
    availableTemplates(
      (valueOf(this.templates) ?? []).filter((t) => isTemplate3d(t) === this.is3d()),
      this.catalog.datasets(),
      this.comparableLevels(),
    ).map((template) => this.galleryExample(template)),
  );

  /** One example as a card: its texts, indicators, datasets, level and theme to search, and its badges. */
  private galleryExample(template: CorrelationTemplate): PanelExample {
    const axes = [
      { letter: AXIS_NAMES.x, option: this.catalog.indicatorOption(template.x.ref) },
      { letter: AXIS_NAMES.y, option: this.catalog.indicatorOption(template.y.ref) },
      ...(template.z
        ? [{ letter: AXIS_NAMES.z, option: this.catalog.indicatorOption(template.z.ref) }]
        : []),
    ];
    const levelLabel = this.catalog.levelPlural(template.level);
    return {
      template,
      id: template.id,
      title: template.title,
      question: template.question,
      theme: template.theme ?? OTHER_THEME,
      themeLabel: template.theme ? CORRELATION_THEME_LABELS[template.theme] : OTHER_THEME_LABEL,
      searchable: [
        ...axes.flatMap(({ option }) =>
          option ? [option.indicator.name, option.dataset.title] : [],
        ),
        levelLabel,
      ],
      // An example shows published values of its own periods: a % change or a lag of the current view is dropped.
      params: { ...NO_COMPUTED_VALUES, ...templateQueryParams(template) },
      levelLabel,
      axes: axes.map(({ letter, option }) => ({
        letter,
        name: option?.indicator.name ?? '',
        icon: categoryIcon(option?.dataset.category),
      })),
      badges: {
        threeD: !!template.z,
        change: !!template.yFrom,
        twoSources: template.line === 'identity',
        sensitive: axes.some(({ option }) => isSensitive(option?.indicator)),
      },
    };
  }

  // ---- Examples gallery and stepping through the cases (analytics wave) ----

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly pendingTasks = inject(PendingTasks);
  /**
   * The gallery's theme filter and search; the stepper steps through the same list. Kept across the 2D and 3D tabs
   * (UX wave 2, {@link CorrelationGalleryMemory}), so a switch keeps the list where it was.
   */
  private readonly galleryMemory = inject(CorrelationGalleryMemory);
  protected readonly galleryQuery = this.galleryMemory.query;
  protected readonly galleryTerms = computed(() => searchTerms(this.galleryQuery()));
  protected readonly galleryThemes = computed(() => themeCounts(this.examples()));
  /** The chosen theme, or all when this tab has no example of it (chosen on the other tab). */
  protected readonly galleryTheme = computed<ThemeFilter>(() => {
    const theme = this.galleryMemory.theme();
    return theme === null || this.galleryThemes().some((t) => t.id === theme) ? theme : null;
  });
  protected readonly shownExamples = computed(() =>
    filterGallery(this.examples(), this.galleryTheme(), this.galleryTerms()),
  );
  protected setGalleryTheme(theme: ThemeFilter): void {
    this.galleryMemory.theme.set(theme);
  }
  /**
   * The example the link asks for, read from the link itself: known as soon as a card or a step is taken, before its
   * observations load, so the card, the position and the case's box answer at once.
   */
  private readonly requestedTemplate = computed(() =>
    this.xfrom() || this.zfrom() || this.lag()
      ? null
      : matchingTemplate(
          this.examples().map((e) => e.template),
          {
            x: this.x() ?? null,
            xPeriod: this.xperiod() ?? null,
            y: this.y() ?? null,
            yPeriod: this.yperiod() ?? null,
            level: this.level() ?? null,
            z: this.z() ?? null,
            zPeriod: this.zperiod() ?? null,
          },
          this.yfrom() ?? null,
        ),
  );
  /**
   * The example just picked, shown at once while its link is applied after the next paint (so the click's frame only
   * marks the card, moves the case's box and says the position; the heavy work follows). Cleared by the link.
   */
  private readonly pendingId = linkedSignal<CorrelationTemplate | null, string | null>({
    source: this.requestedTemplate,
    computation: () => null,
  });
  /** The example shown: the one just picked, the resolved view's, or while the next one loads the one asked for. */
  protected readonly caseTemplate = computed<CorrelationTemplate | null>(() => {
    const pending = this.pendingId();
    const picked = pending ? this.examples().find((e) => e.id === pending)?.template : undefined;
    return picked ?? (this.loading() ? this.requestedTemplate() : this.activeTemplate()) ?? null;
  });
  protected readonly currentId = computed(() => this.caseTemplate()?.id ?? null);
  protected readonly previousExample = computed(() =>
    stepFrom(this.shownExamples(), this.currentId(), -1),
  );
  protected readonly nextExample = computed(() =>
    stepFrom(this.shownExamples(), this.currentId(), 1),
  );
  protected readonly canSurprise = computed(() =>
    this.shownExamples().some((e) => e.id !== this.currentId()),
  );
  /** "Example 3 of 12 in Health", or how many there are when the view is none of them; said politely. */
  protected readonly stepperText = computed(() => {
    const list = this.shownExamples();
    const theme = this.galleryTheme();
    const label =
      theme === null ? null : (this.galleryThemes().find((t) => t.id === theme)?.label ?? null);
    const at = list.findIndex((e) => e.id === this.currentId());
    return at >= 0 ? positionText(at + 1, list.length, label) : noPositionText(list.length, label);
  });
  /**
   * The case's box moves in the direction of travel: down the list (next) it leaves upwards and the new one rises from
   * below; up the list the other way. From the examples' order, whatever opened it (card, key, step, surprise, back).
   */
  protected readonly caseTravel = linkedSignal<
    CorrelationTemplate | null,
    { readonly template: CorrelationTemplate | null; readonly back: boolean }
  >({
    source: this.caseTemplate,
    computation: (template, previous) => {
      const before = previous?.value.template ?? null;
      if (!before || !template || before === template) {
        return { template, back: previous?.value.back ?? false };
      }
      const order = untracked(() => this.examples().map((e) => e.template));
      return { template, back: order.indexOf(template) < order.indexOf(before) };
    },
  });
  protected readonly caseList = computed(() => {
    const t = this.caseTravel().template;
    return t ? [t] : [];
  });

  /**
   * Opens an example (a card, a step, a key on a card, a surprise): marked at once, then its parameters merged into the
   * link after the next paint, so the click shows its result in its own frame and the loading and drawing come after.
   */
  protected openExample(example: GalleryExample | null): void {
    if (!example) {
      return;
    }
    this.pendingId.set(example.id);
    const done = this.pendingTasks.add();
    afterPaint(() => {
      this.router
        .navigate([], {
          relativeTo: this.route,
          queryParams: example.params,
          queryParamsHandling: 'merge',
          replaceUrl: true,
        })
        .finally(done);
    });
  }

  protected surprise(): void {
    this.openExample(surprisePick(this.shownExamples(), this.currentId()));
  }
  /** The example whose axes, periods and level are all the current ones (also when opened from a shared link). */
  protected readonly activeTemplate = computed(() =>
    this.xChange() || this.zChange() || this.lagOn()
      ? undefined
      : matchingTemplate(
          this.examples().map((e) => e.template),
          {
            x: this.xKey(),
            xPeriod: this.xPeriod() ?? null,
            y: this.yKey(),
            yPeriod: this.yPeriod() ?? null,
            level: this.chosenLevel(),
            z: this.zKey(),
            zPeriod: this.zPeriod() ?? null,
          },
          this.yChange()?.from ?? null,
        ),
  );

  /** The view is a "same thing, two sources" example: the 45° line and the reading of agreement replace the trend. */
  protected readonly identity = computed(() => this.activeTemplate()?.line === 'identity');

  /** Comparable levels all the indicators (two, or three in 3D) are published at, coarse first. */
  private readonly sharedLevels = computed(() => {
    const x = this.xOption()?.dataset.geoLevels ?? [];
    const y = this.yOption()?.dataset.geoLevels ?? [];
    const z = this.zOption()?.dataset.geoLevels;
    return this.comparableLevels().filter(
      (l) => x.includes(l) && y.includes(l) && (!z || z.includes(l)),
    );
  });
  /**
   * The requested level if both indicators have it, else the maps' coarse level (counties) if they share it, else the
   * coarsest they share: development regions only for indicators published there and not by county (ADR-0035).
   */
  private readonly levelChoice = computed(() => {
    const shared = this.sharedLevels();
    const coarse = mapLevels(this.catalog.boundaryLevels()).coarse;
    const fallback = coarse && shared.includes(coarse) ? coarse : (shared[0] ?? null);
    return resolveChoice(this.level(), shared, fallback);
  });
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
    return off.length > 0 ? this.notSharedText(orList(off.map((l) => lowerFirst(l.label)))) : null;
  });
  /** The catalog's level name inside a sentence ("county"), for sentences about the places correlated. */
  protected readonly levelNoun = computed(() => lowerFirst(this.levelName(this.chosenLevel())));

  private readonly places = computed(() => {
    const level = this.chosenLevel();
    return level ? this.geography.atLevel(level) : [];
  });
  private readonly placeIds = computed(() => new Set(this.places().map((c) => c.id)));

  /** Which periods each axis has at the level; for a dataset published per year, without loading its rows. */
  protected readonly xOutline = rxResource({
    params: () => this.xOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  protected readonly yOutline = rxResource({
    params: () => this.yOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  protected readonly zOutline = rxResource({
    params: () => this.zOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });

  /** An axis's periods at the level, latest first. */
  private periodList(
    outline: DatasetOutline | undefined,
    option: IndicatorOption | undefined,
  ): string[] {
    const level = this.chosenLevel();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? outline.periods(option.indicator.id, level, this.placeIds()).slice().reverse()
      : [];
  }
  private readonly xPeriodList = computed(() =>
    this.periodList(valueOf(this.xOutline), this.xOption()),
  );
  private readonly yPeriodList = computed(() =>
    this.periodList(valueOf(this.yOutline), this.yOption()),
  );
  private readonly zPeriodList = computed(() =>
    this.periodList(valueOf(this.zOutline), this.zOption()),
  );

  /**
   * The requested period if the indicator has values at the level for it, else its default: the latest, or for a
   * modelled indicator the period of the current year (`defaultPeriod`, ADR-0041), as Explore opens it. The URL echoes
   * the chosen period, so it is kept when the indicator changes if the new one has it.
   */
  private readonly xPeriodChoice = computed(() =>
    this.periodChoice(this.xperiod(), this.xPeriodList(), this.xOption(), !!this.xOutline.error()),
  );
  private readonly yPeriodChoice = computed(() =>
    this.periodChoice(this.yperiod(), this.yPeriodList(), this.yOption(), !!this.yOutline.error()),
  );
  private readonly zPeriodChoice = computed<Choice<string>>(() =>
    this.is3d()
      ? this.periodChoice(
          this.zperiod(),
          this.zPeriodList(),
          this.zOption(),
          !!this.zOutline.error(),
        )
      : { value: null, rejected: null },
  );
  protected readonly xPeriod = linkedSignal<string | undefined>(
    () => this.xPeriodChoice().value ?? undefined,
  );
  /** Y's period: its own, or X's plus the lag when one is set (2D). */
  protected readonly yPeriod = linkedSignal<string | undefined>(() => {
    const k = this.lagShift();
    const xp = this.xPeriod();
    return k !== null && isYear(xp) ? shiftYear(xp, k) : (this.yPeriodChoice().value ?? undefined);
  });
  protected readonly zPeriod = linkedSignal<string | undefined>(
    () => this.zPeriodChoice().value ?? undefined,
  );

  // ---- % change between two periods (ADR-0030) ----

  private readonly xFromChoice = computed(() =>
    this.fromChoice(this.xfrom(), this.xPeriodList(), this.xPeriod(), !!this.xOutline.error()),
  );
  private readonly yFromChoice = computed(() =>
    this.fromChoice(this.yfrom(), this.yPeriodList(), this.yPeriod(), !!this.yOutline.error()),
  );
  private readonly zFromChoice = computed<Choice<string>>(() =>
    this.is3d()
      ? this.fromChoice(this.zfrom(), this.zPeriodList(), this.zPeriod(), !!this.zOutline.error())
      : { value: null, rejected: null },
  );
  /** The earlier period of the % change shown on the axis; undefined: the axis shows the value of its period. */
  protected readonly xFrom = linkedSignal<string | undefined>(
    () => this.xFromChoice().value ?? undefined,
  );
  protected readonly yFrom = linkedSignal<string | undefined>(
    () => this.yFromChoice().value ?? undefined,
  );
  protected readonly zFrom = linkedSignal<string | undefined>(
    () => this.zFromChoice().value ?? undefined,
  );
  protected readonly xChange = computed(() => changeOf(this.xFrom(), this.xPeriod()));
  protected readonly yChange = computed(() => changeOf(this.yFrom(), this.yPeriod()));
  protected readonly zChange = computed(() =>
    this.is3d() ? changeOf(this.zFrom(), this.zPeriod()) : null,
  );

  // ---- Lag (2D) ----

  /** The lags (years) for which Y has a period, from X's period. */
  private readonly lagList = computed(() => feasibleLags(this.xPeriod(), this.yPeriodList()));
  /** Why no lag can be set, in words; null when one can. */
  protected readonly lagReason = computed<string | null>(() => {
    const xo = this.xOption();
    const yo = this.yOption();
    if (!xo || !yo) {
      return null;
    }
    if (xo.dataset.temporalResolution !== 'annual' || yo.dataset.temporalResolution !== 'annual') {
      return $localize`:Why the lag control is off; the indicators are not both yearly@@data.correlationPanel.lagNotAnnual:A lag needs both indicators published per year.`;
    }
    // Y's start is read from the link (its own choice depends on Y's period, which the lag sets); `setChange` clears
    // the lag when the user switches an axis to a % change.
    if (this.xFrom() || this.yfrom()) {
      return $localize`:Why the lag control is off while an axis shows a computed % change@@data.correlationPanel.lagChange:A lag is not available while an axis shows a % change.`;
    }
    if (this.lagList().length === 0) {
      const max = formatNumber(MAX_LAG);
      return $localize`:Why the lag control is off; Y has no period near X's; max is a number of years@@data.correlationPanel.lagNone:Y has no period within ${max}:max: years of X's.`;
    }
    return null;
  });
  private readonly lagChoice = computed(() => {
    const raw = this.lag();
    if (this.is3d() || !raw) {
      return { value: null, rejected: null };
    }
    return this.lagReason() !== null
      ? { value: null, rejected: raw }
      : resolveLag(parseLag(raw), raw, this.lagList());
  });
  /** The chosen lag in years (the select); null: Y has its own period. */
  protected readonly lagK = linkedSignal<number | null>(() => this.lagChoice().value);
  /** The lag in force: set, allowed and feasible for X's period. */
  private readonly lagShift = computed<number | null>(() => {
    const k = this.lagK();
    return !this.is3d() && k !== null && this.lagReason() === null && this.lagList().includes(k)
      ? k
      : null;
  });
  protected readonly lagOn = computed(() => this.lagShift() !== null);
  protected readonly lagOptions = computed(() =>
    this.lagList().map((k) => ({ k, label: lagLabel(k) })),
  );

  // ---- Observations ----

  /** Each axis's observations: only the years shown of a dataset published per year (ADR-0009 amendment). */
  private readonly xRequest = computed(
    () =>
      yearsRequest(valueOf(this.xOutline), this.xOption()?.dataset.id, [
        this.xPeriod(),
        this.xFrom(),
      ]),
    { equal: sameYearsRequest },
  );
  /** With a lag, every year Y can be shifted to, for the table of r by lag. */
  private readonly yRequest = computed(
    () => {
      const xp = this.xPeriod();
      const lagged = this.lagOn() && isYear(xp) ? this.lagList().map((k) => shiftYear(xp, k)) : [];
      return yearsRequest(valueOf(this.yOutline), this.yOption()?.dataset.id, [
        this.yPeriod(),
        this.yFrom(),
        ...lagged,
      ]);
    },
    { equal: sameYearsRequest },
  );
  private readonly zRequest = computed(
    () =>
      yearsRequest(valueOf(this.zOutline), this.zOption()?.dataset.id, [
        this.zPeriod(),
        this.zFrom(),
      ]),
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
  protected readonly zIndex = rxResource({
    params: () => this.zRequest(),
    stream: ({ params }) => this.observations.request(params),
  });

  // ---- Dot size by population (2D) ----

  /** The country's population published at the level, for X's period (the catalog's concepts, ADR-0057). */
  protected readonly sizeOption = computed(() => {
    if (this.is3d()) {
      return undefined;
    }
    const ref = populationIndicator(
      this.catalog.datasets(),
      this.geography.countryCode,
      this.chosenLevel(),
      this.xPeriod(),
    );
    return this.catalog.indicatorOption(ref);
  });
  protected readonly sizeReason = computed(() => {
    const level = this.levelNoun();
    return this.sizeOption()
      ? null
      : $localize`:Why dot size by population is off; level such as county@@data.correlationPanel.sizeNone:No population indicator is published by ${level}:level:.`;
  });
  private readonly sizeChoice = computed(() => {
    const raw = this.size();
    if (this.is3d() || !raw) {
      return { value: false, rejected: null };
    }
    return raw === ON && this.sizeOption()
      ? { value: true, rejected: null }
      : { value: false, rejected: raw };
  });
  protected readonly sizeOn = linkedSignal<boolean>(() => this.sizeChoice().value);
  protected readonly sizeActive = computed(() => this.sizeOn() && !!this.sizeOption());
  private readonly sizeDatasetId = computed(() =>
    this.sizeActive() ? this.sizeOption()?.dataset.id : undefined,
  );
  protected readonly sizeOutline = rxResource({
    params: () => this.sizeDatasetId(),
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The population period: X's year (the end of X's % change), else the latest before it, else the earliest. */
  protected readonly sizePeriod = computed(() => {
    const periods = this.periodList(valueOf(this.sizeOutline), this.sizeOption()).slice().reverse();
    return populationPeriod(periods, this.xPeriod()) ?? undefined;
  });
  private readonly sizeRequest = computed(
    () => yearsRequest(valueOf(this.sizeOutline), this.sizeDatasetId(), [this.sizePeriod()]),
    { equal: sameYearsRequest },
  );
  protected readonly sizeIndex = rxResource({
    params: () => this.sizeRequest(),
    stream: ({ params }) => this.observations.request(params),
  });
  private readonly sizeValues = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.sizeIndex);
    const option = this.sizeOption();
    const period = this.sizePeriod();
    return this.sizeActive() &&
      index &&
      option &&
      period &&
      index.datasetId === option.dataset.id &&
      index.holds(period)
      ? index.valuesAt(option.indicator.id, period, this.placeIds())
      : new Map();
  });

  protected placeCommands(id: string): readonly string[] {
    return placeLink(id).commands;
  }

  /** The indicator on one axis (its sources and dataset link are shown under its picker). */
  protected axisOption(key: AxisKey): IndicatorOption | undefined {
    return key === 'x' ? this.xOption() : key === 'y' ? this.yOption() : this.zOption();
  }
  private readonly axisSourceLists = computed(() => ({
    x: this.catalog.sources(this.xOption()?.dataset.sourceIds ?? []),
    y: this.catalog.sources(this.yOption()?.dataset.sourceIds ?? []),
    z: this.catalog.sources(this.zOption()?.dataset.sourceIds ?? []),
  }));
  protected axisSources(key: AxisKey) {
    return this.axisSourceLists()[key];
  }

  protected readonly sources = computed(() =>
    this.catalog.sources([
      ...new Set([
        ...(this.xOption()?.dataset.sourceIds ?? []),
        ...(this.yOption()?.dataset.sourceIds ?? []),
        ...(this.zOption()?.dataset.sourceIds ?? []),
        ...(this.sizeActive() ? (this.sizeOption()?.dataset.sourceIds ?? []) : []),
      ]),
    ]),
  );

  /** Both axes' observations are loaded (or failed) for the chosen indicators. */
  private readonly ready = computed(() => {
    const x = this.xOption()?.dataset.id;
    const y = this.yOption()?.dataset.id;
    const z = this.zOption()?.dataset.id;
    const size = this.sizeDatasetId();
    return (
      !!this.catalog.catalog() &&
      this.geography.entities().length > 0 &&
      (!x || settledFor(x, this.xOutline, this.xIndex)) &&
      (!y || settledFor(y, this.yOutline, this.yIndex)) &&
      (!z || settledFor(z, this.zOutline, this.zIndex)) &&
      (!size || settledFor(size, this.sizeOutline, this.sizeIndex))
    );
  });
  /** Last state sent to the page: parameters that merely echo it are not reported again (see notices). */
  private lastEmitted: CorrelationView | null = null;

  // ---- Values ----

  private readonly xValues = computed(() =>
    this.axisValues(valueOf(this.xIndex), this.xOption(), this.xPeriod(), this.xChange()),
  );
  private readonly yValues = computed(() =>
    this.axisValues(valueOf(this.yIndex), this.yOption(), this.yPeriod(), this.yChange()),
  );
  private readonly zValues = computed(() =>
    this.axisValues(valueOf(this.zIndex), this.zOption(), this.zPeriod(), this.zChange()),
  );

  /** Places with a value on every axis (X, Y, and Z in 3D), as published or computed; `z` is 0 in 2D. */
  protected readonly points = computed<CorrelationPoint[]>(() => {
    const xi = valueOf(this.xIndex);
    const yi = valueOf(this.yIndex);
    const xp = this.xPeriod();
    const yp = this.yPeriod();
    const holds = (index: ObservationIndex | undefined, ...periods: (string | undefined)[]) =>
      !!index && periods.every((p) => p === undefined || index.holds(p));
    if (
      !xi ||
      !yi ||
      !this.xOption() ||
      !this.yOption() ||
      !xp ||
      !yp ||
      !holds(xi, xp, this.xChange()?.from) ||
      !holds(yi, yp, this.yChange()?.from)
    ) {
      return [];
    }
    const is3d = this.is3d();
    const zi = valueOf(this.zIndex);
    const zp = this.zPeriod();
    if (is3d && (!zi || !this.zOption() || !zp || !holds(zi, zp, this.zChange()?.from))) {
      return [];
    }
    // Coverage gaps ("none mapped", ADR-0027) are not measurements: left out of the correlation (see `gapsLeftOut`).
    const xs = this.xValues().measured;
    const ys = this.yValues().measured;
    const zs = this.zValues().measured;
    return this.places()
      .filter((c) => xs.has(c.id) && ys.has(c.id) && (!is3d || zs.has(c.id)))
      .map((c) => ({
        id: c.id,
        name: c.name,
        x: xs.get(c.id)!,
        y: ys.get(c.id)!,
        z: is3d ? zs.get(c.id)! : 0,
      }));
  });

  // ---- Log scales ----

  /** Places with a value of 0 or below on each axis: a log scale needs none. */
  private readonly nonPositive = computed(() => {
    const points = this.points();
    return {
      x: nonPositiveCount(points.map((p) => p.x)),
      y: nonPositiveCount(points.map((p) => p.y)),
      z: this.is3d() ? nonPositiveCount(points.map((p) => p.z)) : 0,
    };
  });
  private readonly logXChoice = computed(() => this.logChoice(this.logx(), 'x'));
  private readonly logYChoice = computed(() => this.logChoice(this.logy(), 'y'));
  private readonly logZChoice = computed(() =>
    this.is3d() ? this.logChoice(this.logz(), 'z') : { value: false, rejected: null },
  );
  protected readonly logX = linkedSignal<boolean>(() => this.logXChoice().value);
  protected readonly logY = linkedSignal<boolean>(() => this.logYChoice().value);
  protected readonly logZ = linkedSignal<boolean>(() => this.logZChoice().value);
  /** The log scales in force: switched on and possible for the values shown. */
  protected readonly logOn = computed(() => ({
    x: this.logX() && this.nonPositive().x === 0,
    y: this.logY() && this.nonPositive().y === 0,
    z: this.is3d() && this.logZ() && this.nonPositive().z === 0,
  }));

  /** The points as the statistics see them: log10 of the values on a log axis, as plotted. */
  private readonly plotted = computed<CorrelationPoint[]>(() => {
    const log = this.logOn();
    if (!log.x && !log.y && !log.z) {
      return this.points();
    }
    const t = (v: number, on: boolean) => (on ? Math.log10(v) : v);
    return this.points().map((p) => ({
      ...p,
      x: t(p.x, log.x),
      y: t(p.y, log.y),
      z: t(p.z, log.z),
    }));
  });

  // ---- Colours, sizes and details of the dots ----

  /**
   * Bubbles coloured like the maps: by an axis with a better/worse direction (Y first, then X; ADR-0015), else by Y
   * against its reference without one (green higher, yellow lower). The reference is the axis's national value for a
   * rate, else the average of the places shown (`indicatorReference`); for a computed % change, the same computation on
   * the national values when both are published (ADR-0030). The tooltip says it in words.
   */
  protected readonly bubbleRating = computed(() => {
    const points = this.points();
    if (points.length === 0) {
      return null;
    }
    const country = this.geography.country()?.name ?? this.geography.countryCode;
    const axes = [
      {
        axis: 'y' as const,
        option: this.yOption(),
        index: valueOf(this.yIndex),
        period: this.yPeriod(),
        change: this.yChange(),
        spec: this.yAxis(),
      },
      {
        axis: 'x' as const,
        option: this.xOption(),
        index: valueOf(this.xIndex),
        period: this.xPeriod(),
        change: this.xChange(),
        spec: this.xAxis(),
      },
    ];
    const chosen = axes.find((a) => a.option?.indicator.direction) ?? axes[0];
    const { axis, option, index, period, change, spec } = chosen;
    if (!option) {
      return null;
    }
    const nationalAt = (p: string | undefined) =>
      index && p && index.datasetId === option.dataset.id
        ? index.value(option.indicator.id, this.geography.countryCode, p)
        : undefined;
    const startValue = change ? nationalAt(change.from) : undefined;
    const endValue = nationalAt(period);
    const national = change
      ? startValue !== undefined && endValue !== undefined
        ? (percentChange(startValue, endValue) ?? undefined)
        : undefined
      : endValue;
    const values = points.map((p) => (axis === 'y' ? p.y : p.x));
    // A % change is compared with the national change (computed alike) whatever the indicator adds up to.
    const reference = indicatorReference(
      values,
      // A cited target (ADR-0057) colours the maps; the dots keep the national value or the average, whose key
      // this panel words.
      change
        ? { direction: option.indicator.direction, aggregation: 'none' }
        : { ...option.indicator, reference: undefined },
      { value: national, label: country },
    );
    return reference
      ? {
          axis,
          name: change ? spec.label : option.indicator.name,
          reference,
          value: formatValue(reference.value, spec.unit, spec.decimals),
        }
      : null;
  });

  /** Diameter of each dot sized by population, and the key under the chart. */
  protected readonly sizeKey = computed(() => {
    const option = this.sizeOption();
    if (!this.sizeActive() || !option) {
      return null;
    }
    const values = this.sizeValues();
    const shown = this.points();
    const max = Math.max(0, ...shown.map((p) => values.get(p.id) ?? 0));
    const unsized = shown.filter((p) => values.get(p.id) === undefined).length;
    const name = `${option.indicator.name} (${formatPeriod(this.sizePeriod())})`;
    return {
      name,
      max,
      unsized,
      unsizedText: unsized > 0 ? this.unsizedText(unsized, name) : null,
      items: sizeKeyValues(max).map((v) => ({
        d: bubbleDiameter(v, max),
        label: formatValue(v, option.indicator.unit, 0),
      })),
    };
  });

  /** The points as drawn: rating colour and its words, size, and the inputs of computed values in the tooltip. */
  protected readonly chartPoints = computed<CorrelationPoint[]>(() => {
    const points = this.points();
    const rating = this.bubbleRating();
    const ratedValue = (p: CorrelationPoint) => (rating?.axis === 'x' ? p.x : p.y);
    const scale = rating ? referenceScale(points.map(ratedValue), rating.reference) : null;
    const size = this.sizeKey();
    const sizeValues = this.sizeValues();
    const sizeOption = this.sizeOption();
    const computedAxes = [
      { option: this.xOption(), values: this.xValues(), index: valueOf(this.xIndex) },
      { option: this.yOption(), values: this.yValues(), index: valueOf(this.yIndex) },
      ...(this.is3d()
        ? [{ option: this.zOption(), values: this.zValues(), index: valueOf(this.zIndex) }]
        : []),
    ];
    return points.map((p) => {
      const population = sizeValues.get(p.id);
      const details = [
        ...computedAxes.flatMap(({ option, values, index }) =>
          option && values.change ? this.changeDetails(p.id, option, values.change, index) : [],
        ),
        ...(size && sizeOption && population !== undefined
          ? [
              `${size.name}: ${formatValue(population, sizeOption.indicator.unit, sizeOption.indicator.decimals)}`,
            ]
          : []),
      ];
      const value = ratedValue(p);
      return {
        ...p,
        ...(rating && scale
          ? {
              color: scale.colorFor(value),
              note: `${rating.name}: ${lowerFirst(
                comparisonText(
                  verdictOf(value, rating.reference.value, rating.reference.direction),
                  rating.reference,
                ),
              )}`,
            }
          : {}),
        ...(size
          ? population === undefined
            ? { size: BUBBLE_DEFAULT, unsized: true }
            : { size: bubbleDiameter(population, size.max) }
          : {}),
        ...(details.length > 0 ? { details } : {}),
      };
    });
  });

  /** How many places with every value were left out because one is a coverage gap, and the gap flags' labels. */
  protected readonly gapsLeftOut = computed(() => {
    const splits = this.is3d()
      ? [this.xValues(), this.yValues(), this.zValues()]
      : [this.xValues(), this.yValues()];
    const merged = mergeGaps(...splits);
    const has = (s: (typeof splits)[number], id: string) => s.measured.has(id) || s.gaps.has(id);
    const count = [...merged.gaps].filter((id) => splits.every((s) => has(s, id))).length;
    return count > 0 ? { count, text: gapsText(count, orList(merged.labels.map(quoted))) } : null;
  });

  /**
   * The notes of the axes' indicators (modelled, sensitive, money basis, justice and programme-money cautions), each once
   * with its axes: on the screen, in the CSV and under the PNG alike.
   */
  protected readonly axisNotes = computed(() =>
    axisNoteLines(
      [
        { name: AXIS_NAMES.x, indicator: this.xOption()?.indicator },
        { name: AXIS_NAMES.y, indicator: this.yOption()?.indicator },
        ...(this.is3d() ? [{ name: AXIS_NAMES.z, indicator: this.zOption()?.indicator }] : []),
      ],
      andList,
    ),
  );

  /** The places left out of each computed % change, and why. */
  protected readonly changeCaveats = computed(() =>
    (
      [
        [this.xOption(), this.xChange(), this.xValues()],
        [this.yOption(), this.yChange(), this.yValues()],
        [this.zOption(), this.zChange(), this.zValues()],
      ] as const
    ).flatMap(([option, change, values]) =>
      option && change && values.change
        ? changeExclusions(
            option.indicator.name,
            formatPeriod(change.from),
            values.change.missing,
            values.change.nonPositiveBase,
          )
        : [],
    ),
  );

  protected readonly tableColumns = computed(() =>
    this.is3d() ? ['name', 'x', 'y', 'z'] : ['name', 'x', 'y'],
  );
  protected readonly tableSource = new MatTableDataSource<CorrelationPoint>([]);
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
        z: this.z(),
        zperiod: this.zperiod(),
        xfrom: this.xfrom(),
        yfrom: this.yfrom(),
        zfrom: this.zfrom(),
        lag: this.lag(),
        logx: this.logx(),
        logy: this.logy(),
        logz: this.logz(),
        size: this.size(),
      };
      // Each tab passes the other's parameters through: the 2D tab Z's, the 3D tab the lag and the dot size.
      const is3d = this.is3d();
      const log = this.logOn();
      const state: CorrelationView = {
        x: this.xKey(),
        xPeriod: this.xPeriod() ?? null,
        y: this.yKey(),
        yPeriod: this.yPeriod() ?? null,
        level: this.chosenLevel(),
        z: is3d ? this.zKey() : (this.z() ?? null),
        zPeriod: is3d ? (this.zPeriod() ?? null) : (this.zperiod() ?? null),
        xFrom: this.xChange()?.from ?? null,
        yFrom: this.yChange()?.from ?? null,
        zFrom: is3d ? (this.zChange()?.from ?? null) : (this.zfrom() ?? null),
        lag: is3d ? parseLag(this.lag()) : this.lagShift(),
        logX: log.x,
        logY: log.y,
        logZ: is3d ? log.z : this.logz() === ON,
        size: is3d ? this.size() === ON : this.sizeActive(),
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

  // ---- Statistics and reading ----

  protected readonly correlation = computed(() => {
    const points = this.plotted();
    return pearson(
      points.map((p) => p.x),
      points.map((p) => p.y),
    );
  });
  /** What the scatter shows beyond r, computed from its points as plotted (utils/correlation-reading.ts). */
  protected readonly reading = computed(() =>
    readCorrelation(this.plotted(), { logX: this.logOn().x, logY: this.logOn().y }),
  );
  /** Places named on the chart: those far from the trend and the one that moves r most. */
  protected readonly labelledIds = computed(() => {
    const r = this.reading();
    return r
      ? [...r.above, ...r.below, ...(r.influential ? [r.influential.point] : [])].map((p) => p.id)
      : [];
  });

  // ---- Paradox check and "above or below the trend" (wave 19, agent R) ----

  /**
   * r inside each parent place (the municipalities of each county), from the points as plotted: the level of the
   * places' parents comes from the geography, never from a level id. None for a two-source chart.
   */
  protected readonly withinGroups = computed(() => {
    const points = this.plotted();
    if (this.identity() || points.length < MIN_GROUP_SIZE) {
      return null;
    }
    const entity = (id: string) => this.geography.entity(id);
    const levels = this.catalog.country()?.levels.map((l) => l.id) ?? [];
    const parent = parentLevelOf(
      points.map((p) => p.id),
      entity,
      levels,
    );
    if (!parent) {
      return null;
    }
    const reading = readWithinGroups(points, (id) => ancestorAt(id, entity, parent));
    return reading ? { ...reading, level: parent } : null;
  });
  /** The chip "Same sign in 18 of 21 counties". */
  protected readonly withinChip = computed(() => {
    const w = this.withinGroups();
    return w ? withinGroupsValue(w.same, this.catalog.levelCount(w.level, w.groups)) : null;
  });
  /** The one reading sentence, only when most parent places have the opposite sign. */
  private readonly withinLines = computed(() => {
    const w = this.withinGroups();
    return w?.reversed
      ? [
          withinGroupsSentence(
            w.opposite,
            lowerFirst(this.catalog.levelPlural(w.level)),
            this.catalog.levelCount(w.level, w.groups),
          ),
        ]
      : [];
  });

  /** "Above or below the trend" is open: kept while the next case loads (the section is then re-created). */
  protected readonly residualsOpen = signal(false);
  /** What the "Above or below the trend" section needs (2D, a trend line, not two sources); null otherwise. */
  protected readonly residualView = computed(() => {
    const reading = this.reading();
    const level = this.chosenLevel();
    const xo = this.xOption();
    const yo = this.yOption();
    if (this.is3d() || this.identity() || !reading || !level || !xo || !yo) {
      return null;
    }
    const sensitive = isSensitive(xo.indicator) || isSensitive(yo.indicator);
    return {
      points: this.points(),
      fit: reading.fit,
      logX: this.logOn().x,
      logY: this.logOn().y,
      direction: sensitive || isCategorical(yo.indicator) ? undefined : yo.indicator.direction,
      sensitive,
      named: [...reading.above, ...reading.below].map((p) => p.id),
      level,
      datasets: [xo.dataset, yo.dataset],
    };
  });
  /** The residual CSV's closing lines: the axes' notes, computed values and the credits of X and Y. */
  protected readonly residualCsvNotes = computed(() => {
    const axes = [
      ['x', this.xOption(), this.xValues()],
      ['y', this.yOption(), this.yValues()],
    ] as const;
    return [
      ...this.axisNotes(),
      ...axes.flatMap(([key, option, values]) =>
        option && values.change ? [this.computedCsvNote(key, option, values.change)] : [],
      ),
      ...this.creditNotes(axes.map(([, option]) => option)),
    ];
  });

  // ---- Cases that move (analytics wave) ----

  /** The chosen indicators' periods or observations (or the population of the dot size) are loading. */
  protected readonly loading = computed(
    () =>
      this.xOutline.isLoading() ||
      this.yOutline.isLoading() ||
      this.zOutline.isLoading() ||
      this.xIndex.isLoading() ||
      this.yIndex.isLoading() ||
      this.zIndex.isLoading() ||
      this.sizeOutline.isLoading() ||
      this.sizeIndex.isLoading(),
  );
  /** What the 2D chart draws, once its places are known. */
  private readonly freshFrame = computed<ChartFrame | null>(() =>
    this.points().length < MIN_PLACES
      ? null
      : {
          points: this.chartPoints(),
          x: this.xAxis(),
          y: this.yAxis(),
          trend: this.identity() ? null : (this.reading()?.fit ?? null),
          identity: this.identity(),
          labelled: this.labelledIds(),
          logX: this.logOn().x,
          logY: this.logOn().y,
        },
  );
  /**
   * The 2D chart's frame, held while the next case loads: the chart stays, then each place's dot moves from where it
   * was to where it is now (ECharts universal transition, keyed by place id; none under reduced motion).
   */
  protected readonly chartFrame = linkedSignal<
    { readonly busy: boolean; readonly frame: ChartFrame | null },
    ChartFrame | null
  >({
    source: () => {
      const busy = this.loading();
      return { busy, frame: busy ? null : this.freshFrame() };
    },
    computation: (s, previous) => (s.busy ? (previous?.value ?? null) : s.frame),
  });
  /** The 2D result stays on screen (its chart held, its numbers replaced by "Loading") while the next case loads. */
  protected readonly holding = computed(
    () => this.loading() && !this.is3d() && this.chartFrame() !== null,
  );

  /**
   * Under the 2D chart, the places furthest above and below the trend (top 3 each, from the line in the plotted values),
   * or for a two-source example those furthest above and below the 45° line ("Higher in Y than X"). Sensitive
   * indicators are never ranked (ADR-0048): for them only the places the chart already names as far from the trend
   * (at least two standard deviations), in alphabetical order, with no ordering words; none for a two-source one.
   */
  protected readonly extremes = computed<Extremes | null>(() => {
    const xo = this.xOption();
    const yo = this.yOption();
    if (this.is3d() || !xo || !yo || this.points().length < MIN_PLACES) {
      return null;
    }
    const sensitive = isSensitive(xo.indicator) || isSensitive(yo.indicator);
    const byId = new Map(this.points().map((p) => [p.id, p]));
    const real = (ps: readonly { readonly id: string }[]) =>
      ps.flatMap((p) => (byId.has(p.id) ? [byId.get(p.id)!] : []));
    const make = (ranked: boolean, above: ExtremeSide, below: ExtremeSide): Extremes | null =>
      above.places.length + below.places.length > 0 ? { ranked, above, below } : null;
    if (this.identity()) {
      const agreement = readAgreement(this.points());
      return agreement && !sensitive
        ? make(
            true,
            { heading: higherIn(yo.indicator.name, xo.indicator.name), places: agreement.farAbove },
            { heading: lowerIn(yo.indicator.name, xo.indicator.name), places: agreement.farBelow },
          )
        : null;
    }
    const reading = this.reading();
    if (!reading) {
      return null;
    }
    if (sensitive) {
      const locale = formatLocale();
      return make(
        false,
        { heading: ABOVE_TREND, places: alphabetical(real(reading.above), locale) },
        { heading: BELOW_TREND, places: alphabetical(real(reading.below), locale) },
      );
    }
    const far = farthestFromTrend(this.plotted(), reading.fit);
    return make(
      true,
      { heading: FURTHEST_ABOVE, places: real(far.above) },
      { heading: FURTHEST_BELOW, places: real(far.below) },
    );
  });

  /** The section under the chart as a one-item list, so a new case re-creates it (its lines rise again). */
  protected readonly extremesList = computed(() => {
    const e = this.extremes();
    return e ? [e] : [];
  });

  /** Sentences that come before the reading: what is computed (ADR-0030) and what a log scale changes. */
  private readonly preface = computed(() => {
    const lines = (
      [
        ['x', this.xOption(), this.xChange()],
        ['y', this.yOption(), this.yChange()],
        ['z', this.zOption(), this.zChange()],
      ] as const
    ).flatMap(([key, option, change]) =>
      option && change
        ? [
            computedSentence(
              AXIS_NAMES[key],
              option.indicator.name,
              formatPeriod(change.from),
              formatPeriod(change.to),
            ),
          ]
        : [],
    );
    const log = this.logOn();
    const logAxes = (['x', 'y', 'z'] as const).filter((k) => log[k]).map((k) => AXIS_NAMES[k]);
    return logAxes.length > 0 ? [...lines, logSentence(andList(logAxes))] : lines;
  });
  /** The reading in sentences, each built only from the values shown. */
  protected readonly readingLines = computed(() => {
    const r = this.reading();
    const xa = this.xAxis();
    const ya = this.yAxis();
    const xo = this.xOption();
    const yo = this.yOption();
    const agreement = this.identity() ? readAgreement(this.points()) : null;
    if (agreement && xo && yo) {
      return [
        ...this.preface(),
        ...agreementSentences(agreement, {
          xName: xo.indicator.name,
          yName: yo.indicator.name,
          xPeriod: formatPeriod(this.xPeriod() ?? ''),
          yPeriod: formatPeriod(this.yPeriod() ?? ''),
        }),
      ];
    }
    return [
      ...this.preface(),
      ...(r && xo && yo
        ? readingSentences(r, {
            xName: this.xChange() ? xa.label : xo.indicator.name,
            yName: this.yChange() ? ya.label : yo.indicator.name,
            xUnit: xa.unit,
            yUnit: ya.unit,
            yDecimals: ya.decimals,
          })
        : []),
      ...this.withinLines(),
    ];
  });
  /** The three-way reading (3D): partial correlation of X and Y with Z held fixed, R² of Y on X and on X and Z. */
  protected readonly threeWay = computed(() => (this.is3d() ? readThreeWay(this.plotted()) : null));
  protected readonly threeWayLines = computed(() => {
    const t = this.threeWay();
    const name = (option: IndicatorOption | undefined, change: unknown, spec: AxisSpec) =>
      change ? spec.label : (option?.indicator.name ?? '');
    return [
      ...this.preface(),
      ...(t && this.xOption() && this.yOption() && this.zOption()
        ? threeWaySentences(
            t,
            name(this.xOption(), this.xChange(), this.xAxis()),
            name(this.yOption(), this.yChange(), this.yAxis()),
            name(this.zOption(), this.zChange(), this.zAxis()),
          )
        : []),
      ...this.withinLines(),
    ];
  });
  protected readonly strengthLabel = computed(() => {
    const c = this.correlation();
    return c ? strength(c.r) : '';
  });
  /** Both axes show totals as published (a % change is not a total). */
  protected readonly bothTotals = computed(
    () =>
      !this.xChange() &&
      !this.yChange() &&
      this.xOption()?.indicator.aggregation === 'sum' &&
      this.yOption()?.indicator.aggregation === 'sum',
  );

  /** r and ρ for every feasible lag, on the values as plotted (2D, while a lag is set). */
  protected readonly lagTable = computed(() => {
    const xp = this.xPeriod();
    const yi = valueOf(this.yIndex);
    const yo = this.yOption();
    if (!this.lagOn() || !isYear(xp) || !yi || !yo || yi.datasetId !== yo.dataset.id) {
      return [];
    }
    const log = this.logOn();
    const yAt = (period: string) =>
      yi.holds(period)
        ? splitCoverageGaps(
            yi.valuesAt(yo.indicator.id, period, this.placeIds()),
            yi,
            yo.dataset,
            yo.indicator.id,
            period,
          ).measured
        : new Map<string, number>();
    return lagRows(this.xValues().measured, yAt, xp, this.lagList(), (x, y) => [
      log.x ? Math.log10(x) : x,
      log.y ? Math.log10(y) : y,
    ]).map((row) => ({
      ...row,
      label: lagLabel(row.k),
      periodLabel: formatPeriod(row.period),
      chosen: row.k === this.lagShift(),
    }));
  });

  protected readonly xAxis = computed(() =>
    this.axisSpec(this.xOption(), this.xPeriod(), this.xChange()),
  );
  protected readonly yAxis = computed(() =>
    this.axisSpec(this.yOption(), this.yPeriod(), this.yChange()),
  );
  protected readonly zAxis = computed(() =>
    this.axisSpec(this.zOption(), this.zPeriod(), this.zChange()),
  );

  // ---- Controls ----

  private readonly axisState: Record<
    AxisKey,
    {
      key: WritableSignal<string | null>;
      period: WritableSignal<string | undefined>;
      from: WritableSignal<string | undefined>;
      log: WritableSignal<boolean>;
      periods: Signal<string[]>;
    }
  > = {
    x: {
      key: this.xKey,
      period: this.xPeriod,
      from: this.xFrom,
      log: this.logX,
      periods: this.xPeriodList,
    },
    y: {
      key: this.yKey,
      period: this.yPeriod,
      from: this.yFrom,
      log: this.logY,
      periods: this.yPeriodList,
    },
    z: {
      key: this.zKey,
      period: this.zPeriod,
      from: this.zFrom,
      log: this.logZ,
      periods: this.zPeriodList,
    },
  };

  /** Each axis's controls: indicator, value or % change between two periods, log scale. */
  protected readonly axisControls = computed<AxisControls[]>(() => {
    const keys: AxisKey[] = this.is3d() ? ['x', 'y', 'z'] : ['x', 'y'];
    const blocked = this.nonPositive();
    const level = this.levelNoun();
    return keys.map((key) => {
      const state = this.axisState[key];
      const periods = state.periods();
      const period = state.period();
      const change = key === 'x' ? this.xChange() : key === 'y' ? this.yChange() : this.zChange();
      return {
        key,
        legend: AXIS_LEGENDS[key],
        indicator: state.key(),
        periods: periods.map((p) => ({ label: formatPeriod(p), value: p })),
        period,
        periodHint:
          key === 'y' && this.lagOn()
            ? $localize`:Hint under Y's period while a lag sets it@@data.correlationPanel.periodByLag:Set by the lag.`
            : null,
        change: !!change,
        changeHint:
          periods.length < 2
            ? $localize`:Why the % change switch is off; level such as county@@data.correlationPanel.changeOnePeriod:Only one period by ${level}:level:, so there is no change to compute.`
            : null,
        fromPeriods: periods
          .filter((p) => !!period && p < period)
          .map((p) => ({ label: formatPeriod(p), value: p })),
        from: change?.from,
        log: this.logOn()[key],
        logHint: blocked[key] > 0 ? logBlockedText(AXIS_NAMES[key], blocked[key]) : null,
      };
    });
  });

  protected setIndicator(axis: AxisKey, key: string | null): void {
    this.axisState[axis].key.set(key);
  }

  /** Sets an axis's period (the end of its % change); a start no longer before it moves to the earliest one that is. */
  protected setPeriod(axis: AxisKey, period: string): void {
    const state = this.axisState[axis];
    state.period.set(period);
    const from = state.from();
    if (from && from >= period) {
      state.from.set(
        state
          .periods()
          .filter((p) => p < period)
          .at(-1),
      );
    }
  }

  /** Switches an axis between the value of one period and the % change from an earlier one (the earliest by default). */
  protected setChange(axis: AxisKey, on: boolean): void {
    const state = this.axisState[axis];
    if (!on) {
      state.from.set(undefined);
      return;
    }
    this.lagK.set(null);
    const periods = state.periods();
    const earliest = periods.at(-1);
    const period = state.period();
    if (!earliest || periods.length < 2) {
      return;
    }
    if (!period || period <= earliest) {
      state.period.set(periods[0]);
    }
    state.from.set(earliest);
  }

  protected setFrom(axis: AxisKey, from: string): void {
    this.axisState[axis].from.set(from);
  }

  protected setLog(axis: AxisKey, on: boolean): void {
    this.axisState[axis].log.set(on);
  }

  protected setLag(k: number | null): void {
    this.lagK.set(k);
  }

  // ---- Helpers ----

  private periodChoice(
    requested: string | undefined,
    periods: readonly string[],
    option: IndicatorOption | undefined,
    failed: boolean,
  ): Choice<string> {
    // Without observations nothing can be checked: keep the request so the link survives a failed load.
    return failed
      ? { value: requested ?? null, rejected: null }
      : resolveChoice(
          requested,
          periods,
          defaultPeriod(periods, option?.indicator, periods[0]) ?? null,
        );
  }

  /** The requested start of a % change if it is a period before the end; else the earliest such period. */
  private fromChoice(
    requested: string | undefined,
    periods: readonly string[],
    end: string | undefined,
    failed: boolean,
  ): Choice<string> {
    if (!requested) {
      return { value: null, rejected: null };
    }
    if (failed) {
      return { value: requested, rejected: null };
    }
    const earlier = periods.filter((p) => !!end && p < end);
    return resolveChoice(requested, earlier, earlier.at(-1) ?? null);
  }

  /** A log scale asked for by the link: "1" when every value on the axis is above 0. */
  private logChoice(raw: string | undefined, axis: AxisKey): Choice<boolean> & { value: boolean } {
    if (!raw) {
      return { value: false, rejected: null };
    }
    return raw === ON && this.nonPositive()[axis] === 0
      ? { value: true, rejected: null }
      : { value: false, rejected: raw };
  }

  /** One axis's values: as published in its period, or the % change from `change.from` (ADR-0030). */
  private axisValues(
    index: ObservationIndex | undefined,
    option: IndicatorOption | undefined,
    period: string | undefined,
    change: { readonly from: string; readonly to: string } | null,
  ): AxisValues {
    const split = (p: string | undefined) =>
      splitCoverageGaps(
        index && option && p && index.holds(p)
          ? index.valuesAt(option.indicator.id, p, this.placeIds())
          : new Map(),
        index,
        option?.dataset,
        option?.indicator.id,
        p,
      );
    const end = split(period);
    if (!change) {
      return { ...end, change: null };
    }
    const start = split(change.from);
    const gaps = new Set([...start.gaps, ...end.gaps]);
    const changes = percentChanges(start.measured, end.measured, gaps);
    return {
      measured: changes.values,
      gaps,
      labels: [...new Set([...start.labels, ...end.labels])].sort(),
      change: {
        ...change,
        start: start.measured,
        end: end.measured,
        missing: changes.missing,
        nonPositiveBase: changes.nonPositiveBase,
      },
    };
  }

  /** A computed % change's inputs and their flags, for a dot's tooltip. */
  private changeDetails(
    id: string,
    option: IndicatorOption,
    change: AxisChange,
    index: ObservationIndex | undefined,
  ): string[] {
    const { unit, decimals, name } = option.indicator;
    const from = formatPeriod(change.from);
    const to = formatPeriod(change.to);
    const lines = [
      changeInputs(
        name,
        from,
        formatValue(change.start.get(id), unit, decimals),
        to,
        formatValue(change.end.get(id), unit, decimals),
      ),
    ];
    const flags = this.changeFlagsOf(id, option, change, index);
    return flags ? [...lines, inputFlags(flags)] : lines;
  }

  /** The flags of a computed value's inputs, each with its period ("provisional, 2024"); null when none. */
  private changeFlagsOf(
    id: string,
    option: IndicatorOption,
    change: { readonly from: string; readonly to: string },
    index: ObservationIndex | undefined,
  ): string | null {
    if (!index || index.datasetId !== option.dataset.id) {
      return null;
    }
    const flag = (p: string) => valueFlag(option.dataset, index.flag(option.indicator.id, id, p));
    const flags = changeFlags(
      { period: formatPeriod(change.from), flag: flag(change.from) },
      { period: formatPeriod(change.to), flag: flag(change.to) },
    );
    return flags.length > 0 ? flags.map((f) => f.label).join('; ') : null;
  }

  private axisSpec(
    option: IndicatorOption | undefined,
    period: string | undefined,
    change: { readonly from: string; readonly to: string } | null,
  ): AxisSpec {
    const name = option?.indicator.name ?? '';
    return change
      ? {
          label: changeLabel(name, formatPeriod(change.from), formatPeriod(change.to)),
          unit: 'percent',
          decimals: 1,
        }
      : {
          label: `${name} (${formatPeriod(period)})`,
          unit: option?.indicator.unit ?? '',
          decimals: option?.indicator.decimals ?? 0,
        };
  }

  private unsizedText(count: number, name: string): string {
    const places = placeCount(count);
    return $localize`:Under the dot size key; places such as 3 places, name such as Population (2024)@@data.correlationPanel.unsized:${places}:places: without a value of ${name}:indicator:: drawn at the default size, with a dashed ring.`;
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
      period: Choice<string> | null,
      lastPeriod: string | null | undefined,
      from: Choice<string>,
      lastFrom: string | null | undefined,
      end: string | undefined,
      option: IndicatorOption | undefined,
    ) => {
      if (key.rejected && key.rejected !== lastKey) {
        notices.push(
          choiceNotice(
            $localize`:Noun in the notice that a link's indicator is not available; axis is X, Y or Z@@data.correlationPanel.indicatorForAxis:indicator for the ${name}:axis: axis`,
            key.rejected,
            this.label(key.value),
          ),
        );
      }
      if (period?.rejected && period.rejected !== lastPeriod) {
        notices.push(this.periodNotice(option?.indicator.name, period.rejected, period.value));
      }
      if (from.rejected && from.rejected !== lastFrom) {
        notices.push(this.fromNotice(option?.indicator.name, from.rejected, end, from.value));
      }
    };
    const level = this.levelChoice();
    if (level.rejected && level.rejected !== last?.level) {
      const known = this.comparableLevels().find((l) => l === level.rejected);
      const shown = level.value ? this.levelName(level.value) : null;
      notices.push(
        known
          ? this.notSharedText(lowerFirst(this.levelName(known)), shown && lowerFirst(shown))
          : choiceNotice(
              $localize`:Noun in the notice that a link's level of places is not available@@data.correlationPanel.levelNoun:level of places`,
              level.rejected,
              shown && lowerFirst(shown),
            ),
      );
    }
    axis(
      'X',
      this.xChoice(),
      last?.x,
      this.xPeriodChoice(),
      last?.xPeriod,
      this.xFromChoice(),
      last?.xFrom,
      this.xPeriod(),
      this.xOption(),
    );
    axis(
      'Y',
      this.yChoice(),
      last?.y,
      // With a lag Y's period follows X's: the link's own `yperiod` is not used.
      this.lagOn() ? null : this.yPeriodChoice(),
      last?.yPeriod,
      this.yFromChoice(),
      last?.yFrom,
      this.yPeriod(),
      this.yOption(),
    );
    if (this.is3d()) {
      axis(
        'Z',
        this.zChoice(),
        last?.z,
        this.zPeriodChoice(),
        last?.zPeriod,
        this.zFromChoice(),
        last?.zFrom,
        this.zPeriod(),
        this.zOption(),
      );
    }
    this.optionNotices(last, notices);
    return notices;
  }

  /** Notices for the log scales, the lag and the dot size of a link that could not be used. */
  private optionNotices(last: CorrelationView | null, notices: string[]): void {
    const logs: [AxisKey, Choice<boolean>, boolean | undefined][] = [
      ['x', this.logXChoice(), last?.logX],
      ['y', this.logYChoice(), last?.logY],
      ['z', this.logZChoice(), last?.logZ],
    ];
    for (const [key, choice, lastOn] of logs) {
      if (!choice.rejected || (choice.rejected === ON && lastOn)) {
        continue;
      }
      const count = this.nonPositive()[key];
      notices.push(
        choice.rejected === ON && count > 0
          ? `${logBlockedText(AXIS_NAMES[key], count)} ${LINEAR_SHOWN}`
          : choiceNotice(
              $localize`:Noun in the notice that a link's log scale setting is not available; axis is X, Y or Z@@data.correlationPanel.logNoun:log scale setting for the ${AXIS_NAMES[key]}:axis: axis`,
              choice.rejected,
              LINEAR_AXIS,
            ),
      );
    }
    const lag = this.lagChoice();
    if (lag.rejected && lag.rejected !== (last?.lag ?? null)?.toString()) {
      const reason = this.lagReason();
      notices.push(
        reason
          ? $localize`:Notice; the lag of the link cannot be used; reason is a sentence@@data.correlationPanel.lagUnused:The link's lag (“${lag.rejected}:lag:”) is not used. ${reason}:reason:`
          : choiceNotice(
              $localize`:Noun in the notice that a link's lag is not available@@data.correlationPanel.lagNoun:lag between the periods of X and Y`,
              lag.rejected,
              lag.value === null ? null : lagLabel(lag.value),
            ),
      );
    }
    const size = this.sizeChoice();
    if (size.rejected && !(size.rejected === ON && last?.size)) {
      notices.push(
        size.rejected === ON && this.sizeReason()
          ? $localize`:Notice; the link asks for dots sized by population, which is not possible; reason is a sentence@@data.correlationPanel.sizeUnused:Dots cannot be sized by population. ${this.sizeReason()}:reason:`
          : choiceNotice(
              $localize`:Noun in the notice that a link's dot size setting is not available@@data.correlationPanel.sizeNoun:dot size setting`,
              size.rejected,
              null,
            ),
      );
    }
  }

  /**
   * "The two indicators are not both published by municipality." (three in 3D), with "; showing region instead" when
   * another level is shown.
   */
  private notSharedText(levels: string, shown: string | null = null): string {
    if (shown) {
      return this.is3d()
        ? $localize`:Notice; the three correlated indicators lack a common level of the link, another level is shown@@data.correlationPanel.notShared3dShowing:The three indicators are not all published by ${levels}:levels:; showing ${shown}:shown: instead.`
        : $localize`:Notice; the two correlated indicators lack a common level of the link, another level is shown@@data.correlationPanel.notSharedShowing:The two indicators are not both published by ${levels}:levels:; showing ${shown}:shown: instead.`;
    }
    return this.is3d()
      ? $localize`:Hint next to the greyed-out levels of places on the 3D tab@@data.correlationPanel.notShared3d:The three indicators are not all published by ${levels}:levels:.`
      : $localize`:Hint next to the greyed-out levels of places@@data.correlationPanel.notShared:The two indicators are not both published by ${levels}:levels:.`;
  }

  /** "GDP has no region values for “1999”; showing 2023 instead." */
  private periodNotice(
    indicator: string | undefined,
    rejected: string,
    shown: string | null,
  ): string {
    const name = indicator ?? THE_INDICATOR;
    const level = this.levelNoun();
    if (shown) {
      const period = formatPeriod(shown);
      return $localize`:Notice; the period of the link has no values, another is shown. level such as county@@data.correlationPanel.periodShowing:${name}:indicator: has no ${level}:level: values for “${rejected}:rejected:”; showing ${period}:shown: instead.`;
    }
    return $localize`:Notice; the period of the link has no values. level such as county@@data.correlationPanel.periodMissing:${name}:indicator: has no ${level}:level: values for “${rejected}:rejected:”.`;
  }

  /** "The % change of GDP needs a start before 2023 with region values; “2024” is not one, showing 2010 instead." */
  private fromNotice(
    indicator: string | undefined,
    rejected: string,
    end: string | undefined,
    shown: string | null,
  ): string {
    const name = indicator ?? THE_INDICATOR;
    const level = this.levelNoun();
    const to = formatPeriod(end);
    if (shown) {
      const from = formatPeriod(shown);
      return $localize`:Notice; the start period of a % change in the link is not usable, another is shown. level such as county@@data.correlationPanel.fromShowing:The % change of ${name}:indicator: needs a start period before ${to}:to: with ${level}:level: values; “${rejected}:rejected:” is not one, showing the change from ${from}:shown: instead.`;
    }
    return $localize`:Notice; the start period of a % change in the link is not usable, the value is shown. level such as county@@data.correlationPanel.fromMissing:The % change of ${name}:indicator: needs a start period before ${to}:to: with ${level}:level: values; “${rejected}:rejected:” is not one, showing the value of ${to}:to: instead.`;
  }

  /** The empty state when the indicators share no level of places. */
  protected readonly noSharedLevelText = computed(() =>
    this.is3d()
      ? $localize`:Empty state of the 3D tab@@data.correlationPanel.noSharedLevel3d:The three indicators have no level of places in common.`
      : $localize`:Empty state of the 2D tab@@data.correlationPanel.noSharedLevel:The two indicators have no level of places in common.`,
  );

  /** The empty state when fewer than three places have every value. */
  protected readonly tooFewText = computed(() => {
    const level = this.levelNoun();
    return this.is3d()
      ? $localize`:Empty state of the 3D tab; level such as county@@data.correlationPanel.tooFew3d:Fewer than three places (by ${level}:level:) have values for all three selections.`
      : $localize`:Empty state of the 2D tab; level such as county@@data.correlationPanel.tooFew:Fewer than three places (by ${level}:level:) have values for both selections.`;
  });

  protected placeCount(n: number): string {
    return placeCount(n);
  }

  protected levelName(level: GeoLevel | null): string {
    return this.catalog.levelName(level);
  }

  private label(key: string | null): string | null {
    const o = this.catalog.indicatorOption(parseIndicatorKey(key ?? ''));
    return o ? `${o.indicator.name} (${o.dataset.title})` : null;
  }

  /** Stat chips' and the case's icons (UX wave 2). */
  protected readonly statIcons = STAT_ICONS;
  protected readonly minGroupSize = MIN_GROUP_SIZE;
  protected readonly themeIcon = themeIcon;

  protected fixed(value: number | null, decimals: number): string {
    return formatNumber(value, decimals);
  }

  protected formatX(value: number): string {
    return formatValue(value, this.xAxis().unit, this.xAxis().decimals);
  }

  protected formatY(value: number): string {
    return formatValue(value, this.yAxis().unit, this.yAxis().decimals);
  }

  protected formatZ(value: number): string {
    return formatValue(value, this.zAxis().unit, this.zAxis().decimals);
  }

  /** What a downloaded image of the chart says under it (wave 11, agent E; owner, question 6). */
  protected readonly imageFooter = computed<ImageFooter | null>(() => {
    if (this.points().length === 0) {
      return null;
    }
    const noun = this.levelNoun();
    const axes: { key: AxisKey; option: IndicatorOption | undefined; values: AxisValues }[] = [
      { key: 'x', option: this.xOption(), values: this.xValues() },
      { key: 'y', option: this.yOption(), values: this.yValues() },
      ...(this.is3d()
        ? [{ key: 'z' as const, option: this.zOption(), values: this.zValues() }]
        : []),
    ];
    const changed = axes.flatMap(({ key, option, values }) =>
      option && values.change ? [this.computedCsvNote(key, option, values.change)] : [],
    );
    const titleAxis = (
      axis: AxisSpec,
      option: IndicatorOption | undefined,
      period: string | undefined,
      change: unknown,
    ): TitleAxis => ({
      label: axis.label,
      name: option?.indicator.name ?? '',
      period: change || period === undefined ? null : formatPeriod(period),
    });
    const titled = titleLabels([
      titleAxis(this.xAxis(), this.xOption(), this.xPeriod(), this.xChange()),
      titleAxis(this.yAxis(), this.yOption(), this.yPeriod(), this.yChange()),
      ...(this.is3d()
        ? [titleAxis(this.zAxis(), this.zOption(), this.zPeriod(), this.zChange())]
        : []),
    ]);
    const [x, y, z] = titled.labels;
    const shared = titled.period;
    return {
      title:
        shared !== null
          ? this.is3d()
            ? $localize`:Title in the footer of a downloaded 3D correlation chart whose three indicators share one period, said once; then the level such as county@@exports.image.correlation3dTitleShared:${x}:x: against ${y}:y: and ${z}:z: (${shared}:period:), by ${noun}:level:`
            : $localize`:Title in the footer of a downloaded correlation chart whose two indicators share one period, said once; then the level such as county@@exports.image.correlationTitleShared:${x}:x: against ${y}:y: (${shared}:period:), by ${noun}:level:`
          : this.is3d()
            ? $localize`:Title in the footer of a downloaded 3D correlation chart; three indicators with their periods, then the level such as county@@exports.image.correlation3dTitle:${x}:x: against ${y}:y: and ${z}:z:, by ${noun}:level:`
            : $localize`:Title in the footer of a downloaded correlation chart; two indicators with their periods, then the level such as county@@exports.image.correlationTitle:${x}:x: against ${y}:y:, by ${noun}:level:`,
      computed: changed.length > 0,
      notes: changed,
      caveats: this.axisNotes(),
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
    const c = this.correlation();
    const is3d = this.is3d();
    const points = this.points();
    const axes = (
      [
        ['x', this.xOption(), this.xValues(), this.xAxis(), valueOf(this.xIndex)],
        ['y', this.yOption(), this.yValues(), this.yAxis(), valueOf(this.yIndex)],
        ...(is3d
          ? [['z', this.zOption(), this.zValues(), this.zAxis(), valueOf(this.zIndex)] as const]
          : []),
      ] as const
    ).map(([key, option, values, spec, index]) => ({ key, option, values, spec, index }));
    const size = this.sizeKey();
    const sizeOption = this.sizeOption();
    const sizeValues = this.sizeValues();
    // A computed axis brings the two published values it comes from and their flags (ADR-0030).
    const header = [
      'geo_id',
      this.levelNoun() || 'name',
      ...axes.map((a) => `${a.spec.label} [${a.spec.unit}]`),
      ...axes.flatMap((a) =>
        a.option && a.values.change
          ? [
              `${a.option.indicator.name} (${formatPeriod(a.values.change.from)}) [${a.option.indicator.unit}]`,
              `${a.option.indicator.name} (${formatPeriod(a.values.change.to)}) [${a.option.indicator.unit}]`,
              `${a.key}_input_flags`,
            ]
          : [],
      ),
      ...(size && sizeOption ? [`${size.name} [${sizeOption.indicator.unit}]`] : []),
    ];
    const rows: (string | number | null)[][] = points.map((p) => [
      p.id,
      p.name,
      ...axes.map((a) => p[a.key]),
      ...axes.flatMap((a) =>
        a.option && a.values.change
          ? [
              a.values.change.start.get(p.id) ?? null,
              a.values.change.end.get(p.id) ?? null,
              this.changeFlagsOf(p.id, a.option, a.values.change, a.index),
            ]
          : [],
      ),
      ...(size ? [sizeValues.get(p.id) ?? null] : []),
    ]);
    const reading = this.reading();
    const three = this.threeWay();
    // Machine numbers (as in the columns); the words follow the page language.
    const undefinedText = $localize`:CSV note; a statistic that cannot be computed@@data.correlationPanel.csv.undefined:undefined`;
    const machine = (value: number | null) => (value === null ? undefinedText : value.toFixed(4));
    const r = c ? c.r.toFixed(4) : undefinedText;
    const n = points.length;
    const noun = this.levelNoun();
    const log = this.logOn();
    const logAxes = (['x', 'y', 'z'] as const).filter((k) => log[k]).map((k) => AXIS_NAMES[k]);
    const notes = [
      $localize`:CSV note with r, the number of places and their level such as county@@data.correlationPanel.csv.pearson:Pearson r = ${r}:r:; n = ${n}:n:; places: by ${noun}:level:`,
      ...this.axisNotes(),
      ...axes.flatMap((a) =>
        a.option && a.values.change ? [this.computedCsvNote(a.key, a.option, a.values.change)] : [],
      ),
      ...(logAxes.length > 0
        ? [
            $localize`:CSV note when an axis has a log scale; axes such as X, or X and Y@@data.correlationPanel.csv.log:Log scale on ${andList(logAxes)}:axes:: r, R², the trend line and the reading are computed on log10 of those values, as plotted; the columns keep the values.`,
          ]
        : []),
      ...(this.lagOn()
        ? [
            $localize`:CSV note with the lag between the periods of X and Y@@data.correlationPanel.csv.lag:Lag: Y's period = X's period ${lagLabel(this.lagShift() ?? 0)}:lag:`,
            ...this.lagTable().map(
              (row) =>
                `k = ${row.k}; ${row.period}; n = ${row.n}; r = ${machine(row.r)}; rho = ${machine(row.rho)}`,
            ),
          ]
        : []),
      ...(size
        ? [
            $localize`:CSV note on the dot size; name such as Population (2024)@@data.correlationPanel.csv.size:Dot size: area proportional to ${size.name}:indicator:; places without a value: ${size.unsized}:n:`,
          ]
        : []),
      ...(reading
        ? [
            $localize`:CSV note with Spearman's rho@@data.correlationPanel.csv.spearman:Spearman rho = ${machine(reading.rho)}:rho:`,
            $localize`:CSV note with the equation of the trend line@@data.correlationPanel.csv.trend:Trend line (least squares): Y = ${reading.fit.intercept.toPrecision(6)}:intercept: + ${reading.fit.slope.toPrecision(6)}:slope: × X`,
          ]
        : []),
      ...(three
        ? [
            `r(X,Z) = ${three.rxz.toFixed(4)}; r(Y,Z) = ${three.ryz.toFixed(4)}`,
            $localize`:CSV note with the partial correlation@@data.correlationPanel.csv.partial:Partial r(X,Y | Z) = ${machine(three.partial)}:partial:`,
            $localize`:CSV note with R squared of Y on X and on X and Z@@data.correlationPanel.csv.rSquared:R² of Y on X = ${three.rSquaredX.toFixed(4)}:x:; on X and Z = ${machine(three.rSquaredXZ)}:xz:`,
          ]
        : []),
      ...(this.withinGroups()
        ? [
            withinGroupsCsvNote(
              this.withinGroups()!.same,
              this.withinGroups()!.groups,
              MIN_GROUP_SIZE,
            ),
            ...this.withinGroups()!.byGroup.map(
              (g) =>
                `${this.geography.entity(g.group)?.name ?? g.group} (${g.group}): n = ${g.n}; r = ${g.r.toFixed(4)}`,
            ),
          ]
        : []),
      ...this.creditNotes([
        ...axes.map((a) => a.option),
        ...(size && sizeOption ? [sizeOption] : []),
      ]),
    ];
    const suffix = (option: IndicatorOption | undefined, values: AxisValues) =>
      `${option?.indicator.id}${values.change ? '-change' : ''}`;
    downloadCsv(
      `${slug(`${suffix(this.xOption(), this.xValues())}-vs-${suffix(this.yOption(), this.yValues())}${is3d ? `-by-${suffix(this.zOption(), this.zValues())}` : ''}`)}.csv`,
      header,
      rows,
      notes,
    );
  }

  /** Every option's sources and licences (a dataset's own one, e.g. ODbL, included) at the level, once each. */
  private creditNotes(list: readonly (IndicatorOption | undefined)[]): string[] {
    const level = this.chosenLevel();
    const options = list.filter(
      (o, i, all) => !o || all.findIndex((other) => other?.key === o.key) === i,
    );
    const parts = options.map((o) =>
      o
        ? datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
            appName: this.appName,
            indicatorIds: [o.indicator.id],
            levels: level ? [level] : undefined,
            levelName: (l: GeoLevel) => this.levelName(l),
          })
        : null,
    );
    return creditLines(credits(parts, this.appName));
  }

  /** The CSV note of a computed % change: inputs, formula, periods and the places left out (ADR-0030). */
  private computedCsvNote(axis: AxisKey, option: IndicatorOption, change: AxisChange): string {
    const name = AXIS_NAMES[axis];
    const indicator = option.indicator.name;
    const key = option.key;
    const missing = change.missing;
    const base = change.nonPositiveBase;
    return $localize`:CSV note on an axis showing a % change computed by Locatrix (ADR-0030); key is dataset/indicator, formula is (b − a) / a × 100@@data.correlationPanel.csv.computed:${name}:axis: axis: computed by Locatrix from published values, not published by the source: % change of ${indicator}:indicator: (${key}:key:) from ${change.from}:from: (a) to ${change.to}:to: (b) = ${PERCENT_CHANGE_FORMULA}:formula:; left out: ${missing}:missing: places with a value in only one period, ${base}:base: places with a ${change.from}:from: value of 0 or below`;
  }
}

/** A place with its values on the axes; `z` only means something in 3D mode. */
type CorrelationPoint = ScatterPoint & { readonly z: number };

/** An example of the tab with its template. */
type PanelExample = GalleryExample & { readonly template: CorrelationTemplate };

/** Everything the 2D chart draws (held while the next case loads). */
interface ChartFrame {
  readonly points: readonly ScatterPoint[];
  readonly x: AxisSpec;
  readonly y: AxisSpec;
  readonly trend: LinearFit | null;
  readonly identity: boolean;
  readonly labelled: readonly string[];
  readonly logX: boolean;
  readonly logY: boolean;
}

/** One side of the places far from the line: its heading and places (real values, as published or computed). */
interface ExtremeSide {
  readonly heading: string;
  readonly places: readonly ScatterPoint[];
}

/** The places far from the line under the 2D chart; `ranked`: farthest first (never for sensitive data). */
interface Extremes {
  readonly ranked: boolean;
  readonly above: ExtremeSide;
  readonly below: ExtremeSide;
}

/** A % change when its start is before its end; null otherwise (the axis shows the value of its period). */
function changeOf(
  from: string | undefined,
  to: string | undefined,
): { readonly from: string; readonly to: string } | null {
  return from && to && from < to ? { from, to } : null;
}

/** Runs `work` once the browser has painted the next frame (at once where there are no frames, as in tests). */
function afterPaint(work: () => void): void {
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => setTimeout(work));
  } else {
    setTimeout(work);
  }
}

/** "X", "X and Y", "X, Y and Z". */
function andList(items: readonly string[]): string {
  if (items.length < 2) {
    return items[0] ?? '';
  }
  const head = items.slice(0, -1).join(', ');
  const last = items.at(-1)!;
  return $localize`:Joins axis names, such as X and Y@@data.correlationPanel.and:${head}:first: and ${last}:last:`;
}

/** Query parameters an example link clears: values computed from two periods, and the lag. */
const NO_COMPUTED_VALUES = { xfrom: null, yfrom: null, zfrom: null, lag: null } as const;

const AXIS_LEGENDS: Record<AxisKey, string> = {
  x: $localize`:Legend of the first indicator's controls@@data.correlationPanel.axisLegendX:X axis`,
  y: $localize`:Legend of the second indicator's controls@@data.correlationPanel.axisLegendY:Y axis`,
  z: $localize`:Legend of the third indicator's controls@@data.correlationPanel.axisLegendZ:Z axis (third indicator)`,
};

const THE_INDICATOR = $localize`:Stands for the indicator's name when it is unknown, at the start of a sentence@@data.correlationPanel.theIndicator:The indicator`;
const LINEAR_AXIS = $localize`:What is shown instead of a log scale, inside a sentence@@data.correlationPanel.linearAxis:a linear axis`;
const LINEAR_SHOWN = $localize`:After the reason a log scale cannot be used, in a link notice@@data.correlationPanel.linearShown:Showing a linear axis instead.`;
