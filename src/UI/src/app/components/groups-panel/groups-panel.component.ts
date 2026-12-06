import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { GroupsTemplate } from '../../constants/country-content.constants';
import { parseIndicatorKey } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { CatalogStore, IndicatorOption } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import {
  AnalyticsQuery,
  choiceNotice,
  Choice,
  ON,
  PanelUrlReport,
  resolveChoice,
} from '../../utils/analytics-url-state';
import { placeLink } from '../../utils/app-links';
import { categoryScale } from '../../utils/color-scale';
import { populationIndicator, populationPeriod } from '../../utils/correlation-options';
import { splitCoverageGaps } from '../../utils/coverage-gaps';
import { DatasetOutline, sameYearsRequest, yearsRequest } from '../../utils/dataset-outline';
import { creditLines, credits, datasetCredit } from '../../utils/download-credits';
import { downloadCsv, slug } from '../../utils/export';
import { formatNumber, formatPeriod, formatValue, unitLabel } from '../../utils/format';
import {
  BandCell,
  boxOverlap,
  BoxOverlap,
  foldGroups,
  groupStats,
  GroupStats,
  MIN_GROUP_PLACES,
  OTHER_GROUP,
  SizeBanding,
  sizeBands,
  withinBandMedians,
} from '../../utils/groups';
import {
  availableGroupsTemplates,
  groupsTemplateParams,
  matchingGroupsTemplate,
} from '../../utils/groups-templates';
import { GroupsUrlState } from '../../utils/groups-url-state';
import { isDenominator } from '../../utils/indicator-concepts';
import { featuredFirst, groupIndicators } from '../../utils/indicator-groups';
import { defaultPeriod } from '../../utils/indicator-kind';
import {
  categoryLabel,
  isAxisCandidate,
  isCategorical,
  isForbiddenPair,
  traitNotes,
} from '../../utils/indicator-traits';
import { mapLevels } from '../../utils/map-levels';
import { yearOf } from '../../utils/observation-parts';
import { CATEGORY_OTHER, categoricalColor } from '../../utils/palette';
import { ancestorAt, parentLevelOf } from '../../utils/place-groups';
import { settledFor, valueOf } from '../../utils/resource-value';
import { lowerFirst } from '../../utils/text';
import { sameNeeds, ViewContext, ViewedValues, ViewNeed } from '../../utils/value-view';
import {
  perCapitaNeeds,
  perCapitaOption,
  perCapitaValues,
  PerCapitaView,
} from '../../utils/value-view-per-capita';
import { StripChartComponent, StripRow } from '../charts/strip-chart/strip-chart.component';
import { IconComponent } from '../icon/icon.component';
import { IndicatorSelectComponent } from '../indicator-select/indicator-select.component';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { SourceChipComponent } from '../source-chip/source-chip.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import {
  AS_PUBLISHED,
  bandLabel,
  capitaNotice,
  capitaUnavailable,
  COUNT_SHORT,
  ecologicalNote,
  foldedNote,
  gapsNote,
  GROUPING_LABELS,
  GROUPING_NOUN,
  GROUPING_PERIOD_NOUN,
  INDICATOR_NOUN,
  LEVEL_NOUN,
  NO_EFFECT_NOTE,
  NO_PARENT,
  NO_POPULATION,
  NO_URBAN,
  noCategory,
  noSizeNote,
  ORDER_NOTE,
  OTHER_LABEL,
  overlapChip,
  overlapText,
  periodNotice,
  regionLabel,
  RURAL_LABEL,
  sizeNote,
  ungroupedNote,
  URBAN_LABEL,
  VALUES_NOUN,
  WITHIN_NOUN,
  withinNotice,
  withinUnavailable,
} from './groups-texts';

/** A level needs this many places to be offered. */
const MIN_PLACES = 3;
/** Groupings that are not an indicator. */
type FixedGrouping = 'region' | 'size' | 'urban';
/** At most this many groups take their own categorical slot (blue, orange, teal, yellow, pink: never red or green). */
const GROUP_SLOTS = 5;
const CAPITA = 'capita';

interface GroupingChoice {
  readonly value: string;
  readonly label: string;
  readonly kind: FixedGrouping | 'category';
}

/** One group as shown: its places with values, spread, colour and how its box sits against the largest group's. */
export interface GroupRow {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly ids: readonly string[];
  readonly stats: GroupStats;
  readonly overlap: BoxOverlap;
}

/** The groups of the places shown and what was left out. */
interface Grouping {
  readonly rows: readonly GroupRow[];
  readonly folded: number;
  readonly foldedPlaces: number;
  readonly ungrouped: number;
  readonly why: string;
  /** The size bands, when the grouping is by size. */
  readonly banding: SizeBanding | null;
}

/**
 * Analytics "Groups" tab (wave 19, agent G): one indicator at one level and period, its places split into groups by
 * the larger place they are in (`region`), population size band (`size`), urban or rural (`urban`) or a categorical
 * indicator such as the mayor's party, as published or per inhabitant (computed in the browser, ADR-0030). It shows
 * every place as a dot in its group's row with the group's box (first to third quartile) and median, n, and how each
 * box sits against the largest group's; groups are ordered by their number of places, never by value (ADR-0048), and
 * categories with fewer than five places are folded into "Other". "Compare within the same size band" (`gwithin=1`)
 * gives each group's median inside each population fifth, so a size effect shows. Ask and point (ADR-0048 amendment of
 * 2026-12-06): results are computed numbers and position words, never a finding sentence. State in the URL
 * (`utils/groups-url-state.ts`); bad values fall back with a notice.
 */
@Component({
  selector: 'lx-groups-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    IndicatorSelectComponent,
    MatButton,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatSelectModule,
    RouterLink,
    SourceAttributionComponent,
    SourceChipComponent,
    StripChartComponent,
    ViewStateComponent,
  ],
  templateUrl: './groups-panel.component.html',
  styleUrl: './groups-panel.component.scss',
})
export class GroupsPanelComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly config = inject(APP_CONFIG);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly gind = input<string>();
  readonly gperiod = input<string>();
  readonly glevel = input<string>();
  readonly gby = input<string>();
  readonly gbyperiod = input<string>();
  readonly gvalues = input<string>();
  readonly gwithin = input<string>();

  readonly stateChange = output<PanelUrlReport<GroupsUrlState>>();

  protected readonly countShort = COUNT_SHORT;
  protected readonly asPublished = AS_PUBLISHED;

  // ---- Indicator and level ----

  /** Every catalog level with at least three places, coarse first. */
  private readonly comparableLevels = computed<readonly GeoLevel[]>(() => {
    const counts = new Map<GeoLevel, number>();
    for (const e of this.geography.entities()) {
      counts.set(e.level, (counts.get(e.level) ?? 0) + 1);
    }
    return (this.catalog.country()?.levels ?? [])
      .map((l) => l.id)
      .filter((l) => (counts.get(l) ?? 0) >= MIN_PLACES);
  });
  /** Indicators offered: the axis candidates (no categorical one: its codes are not quantities). */
  protected readonly indicatorGroups = computed(() =>
    groupIndicators(
      this.catalog.indicatorOptions().filter((o) => isAxisCandidate(o.indicator)),
      this.comparableLevels(),
    ),
  );
  private readonly keys = computed(() =>
    this.indicatorGroups().flatMap((g) => g.items.map((i) => i.value)),
  );
  private readonly indicatorChoice = computed(() => {
    const featured = this.catalog.featured();
    const ordered = featuredFirst(
      this.keys(),
      [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])],
      (k) => this.catalog.indicatorOption(parseIndicatorKey(k)),
    );
    // A population split by population bands says nothing: the default is the first featured one that is not.
    const fallback =
      ordered.find((k) => {
        const o = this.catalog.indicatorOption(parseIndicatorKey(k));
        return !!o && !isDenominator(o.indicator);
      }) ??
      ordered[0] ??
      null;
    return resolveChoice(this.gind(), this.keys(), fallback);
  });
  protected readonly indicatorKey = linkedSignal<string | null>(() => this.indicatorChoice().value);
  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  private readonly indicator = computed(() => this.option()?.indicator);

  /** Levels the indicator is published at, among those with enough places. */
  private readonly levels = computed(() => {
    const own = this.option()?.dataset.geoLevels ?? [];
    return this.comparableLevels().filter((l) => own.includes(l));
  });
  private readonly levelChoice = computed(() => {
    const levels = this.levels();
    const coarse = mapLevels(this.catalog.boundaryLevels()).coarse;
    return resolveChoice(
      this.glevel(),
      levels,
      coarse && levels.includes(coarse) ? coarse : (levels[0] ?? null),
    );
  });
  protected readonly level = linkedSignal<GeoLevel | null>(() => this.levelChoice().value);
  protected readonly levelOptions = computed(() =>
    this.levels().map((id) => ({ id, label: this.catalog.levelName(id) })),
  );
  protected readonly levelNoun = computed(() => lowerFirst(this.catalog.levelName(this.level())));
  private readonly places = computed(() => {
    const level = this.level();
    return level ? this.geography.atLevel(level) : [];
  });
  private readonly placeIds = computed(() => new Set(this.places().map((p) => p.id)));

  // ---- Period and values ----

  protected readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The indicator's periods at the level, latest first. */
  private readonly periods = computed(() => this.periodsOf(valueOf(this.outline), this.option()));
  private readonly periodChoice = computed(() => {
    const periods = this.periods();
    return this.outline.error()
      ? { value: this.gperiod() ?? null, rejected: null }
      : resolveChoice(
          this.gperiod(),
          periods,
          defaultPeriod(periods, this.indicator(), periods[0]) ?? null,
        );
  });
  protected readonly period = linkedSignal<string | null>(() => this.periodChoice().value);
  protected readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ value: p, label: formatPeriod(p) })),
  );

  private readonly request = computed(
    () => yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.period()]),
    { equal: sameYearsRequest },
  );
  protected readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });

  /** What the value views see (ADR-0030): the indicator, level and period. */
  private readonly context = computed<ViewContext | null>(() => {
    const option = this.option();
    const level = this.level();
    const period = this.period();
    return option && level && period
      ? {
          subject: { dataset: option.dataset, indicator: option.indicator, level, period },
          periods: this.periods(),
          content: this.config.countryContent,
          datasets: this.catalog.datasets(),
        }
      : null;
  });
  /** "Per inhabitant" as Explore offers it: totals only, with the level's best population (ADR-0057). */
  private readonly capitaOption = computed(() => {
    const context = this.context();
    return context ? perCapitaOption(context) : null;
  });
  private readonly valuesChoice = computed<Choice<string>>(() => {
    const raw = this.gvalues();
    if (!raw) {
      return { value: null, rejected: null };
    }
    // Before the indicator's periods are known the option cannot be judged: keep the request.
    if (!this.period() && !this.outline.error()) {
      return { value: raw === CAPITA ? CAPITA : null, rejected: null };
    }
    return raw === CAPITA && this.capitaOption()
      ? { value: CAPITA, rejected: null }
      : { value: null, rejected: raw };
  });
  protected readonly capitaOn = linkedSignal<boolean>(() => this.valuesChoice().value === CAPITA);
  protected readonly capitaReason = computed(() =>
    this.capitaOption() ? null : capitaUnavailable(this.levelNoun()),
  );
  private readonly capitaView = computed<PerCapitaView | null>(() => {
    const option = this.capitaOption();
    return this.capitaOn() && option ? (option.view as PerCapitaView) : null;
  });
  private readonly capitaNeeds = computed<readonly ViewNeed[]>(
    () => {
      const view = this.capitaView();
      const context = this.context();
      return view && context ? perCapitaNeeds(view, context) : [];
    },
    { equal: sameNeeds },
  );
  protected readonly extra = rxResource({
    params: () => this.capitaNeeds(),
    stream: ({ params }) => this.observations.viewInputs(params),
  });

  // ---- Grouping ----

  /** The level of the places' parents (counties for municipalities); null when they have none below the country. */
  private readonly parentLevel = computed(() =>
    parentLevelOf(
      this.places().map((p) => p.id),
      (id) => this.geography.entity(id),
      this.catalog.country()?.levels.map((l) => l.id) ?? [],
    ),
  );
  /** The population that sizes the places at the level, for the indicator's period (ADR-0057). */
  protected readonly sizeOption = computed(() =>
    this.catalog.indicatorOption(
      populationIndicator(
        this.catalog.datasets(),
        this.geography.countryCode,
        this.level(),
        this.period(),
      ),
    ),
  );
  private readonly hasUrban = computed(() => {
    const places = this.places();
    return places.some((p) => p.urban === true) && places.some((p) => p.urban === false);
  });
  /** Categorical indicators published at the level that may go with the indicator (ADR-0048 forbidden pairs). */
  private readonly categoryOptions = computed<IndicatorOption[]>(() => {
    const level = this.level();
    const indicator = this.indicator();
    return level
      ? this.catalog
          .indicatorOptions()
          .filter(
            (o) =>
              isCategorical(o.indicator) &&
              o.dataset.countryCode === this.geography.countryCode &&
              o.dataset.geoLevels.includes(level) &&
              !isForbiddenPair(indicator, o.indicator),
          )
      : [];
  });
  protected readonly groupingChoices = computed<GroupingChoice[]>(() => {
    const parent = this.parentLevel();
    return [
      ...(parent
        ? [
            {
              value: 'region',
              label: regionLabel(this.catalog.levelName(parent)),
              kind: 'region' as const,
            },
          ]
        : []),
      ...(this.sizeOption()
        ? [{ value: 'size', label: GROUPING_LABELS.size, kind: 'size' as const }]
        : []),
      ...(this.hasUrban()
        ? [{ value: 'urban', label: GROUPING_LABELS.urban, kind: 'urban' as const }]
        : []),
      ...this.categoryOptions().map((o) => ({
        value: o.key,
        label: o.indicator.name,
        kind: 'category' as const,
      })),
    ];
  });
  private readonly byChoice = computed(() => {
    const choices = this.groupingChoices().map((c) => c.value);
    return resolveChoice(this.gby(), choices, choices[0] ?? null);
  });
  protected readonly by = linkedSignal<string | null>(() => this.byChoice().value);
  protected readonly byKind = computed(
    () => this.groupingChoices().find((c) => c.value === this.by())?.kind ?? null,
  );
  protected readonly byOption = computed(() =>
    this.byKind() === 'category'
      ? this.catalog.indicatorOption(parseIndicatorKey(this.by() ?? ''))
      : undefined,
  );
  protected readonly byOutline = rxResource({
    params: () => this.byOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  private readonly byPeriods = computed(() =>
    this.periodsOf(valueOf(this.byOutline), this.byOption()),
  );
  private readonly byPeriodChoice = computed<Choice<string>>(() => {
    if (this.byKind() !== 'category') {
      return { value: null, rejected: null };
    }
    const periods = this.byPeriods();
    if (this.byOutline.error()) {
      return { value: this.gbyperiod() ?? null, rejected: null };
    }
    // The grouping in force at the value's time: its latest period in or before the value's year, else its latest.
    const year = this.period() ? yearOf(this.period()!) : null;
    const fallback =
      (year ? periods.find((p) => yearOf(p) <= year) : undefined) ?? periods[0] ?? null;
    return resolveChoice(this.gbyperiod(), periods, fallback);
  });
  protected readonly byPeriod = linkedSignal<string | null>(() => this.byPeriodChoice().value);
  protected readonly byPeriodOptions = computed(() =>
    this.byPeriods().map((p) => ({ value: p, label: formatPeriod(p) })),
  );
  private readonly byRequest = computed(
    () => yearsRequest(valueOf(this.byOutline), this.byOption()?.dataset.id, [this.byPeriod()]),
    { equal: sameYearsRequest },
  );
  protected readonly byIndex = rxResource({
    params: () => this.byRequest(),
    stream: ({ params }) => this.observations.request(params),
  });

  // ---- Within the same size band ----

  private readonly withinReason = computed<string | null>(() =>
    this.byKind() === 'size'
      ? withinUnavailable('size', this.levelNoun())
      : this.sizeOption()
        ? null
        : withinUnavailable('population', this.levelNoun()),
  );
  private readonly withinChoice = computed<Choice<string>>(() => {
    const raw = this.gwithin();
    if (!raw) {
      return { value: null, rejected: null };
    }
    return raw === ON && this.withinReason() === null
      ? { value: ON, rejected: null }
      : { value: null, rejected: raw };
  });
  protected readonly withinOn = linkedSignal<boolean>(() => this.withinChoice().value === ON);
  protected readonly withinActive = computed(() => this.withinOn() && this.withinReason() === null);
  protected readonly withinHint = this.withinReason;

  // ---- Population for the size bands ----

  private readonly sizeWanted = computed(() => this.byKind() === 'size' || this.withinActive());
  private readonly sizeDatasetId = computed(() =>
    this.sizeWanted() ? this.sizeOption()?.dataset.id : undefined,
  );
  protected readonly sizeOutline = rxResource({
    params: () => this.sizeDatasetId(),
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The population period: the value's year, else the latest before it, else the earliest. */
  protected readonly sizePeriod = computed(() => {
    const periods = this.periodsOf(valueOf(this.sizeOutline), this.sizeOption()).slice().reverse();
    return populationPeriod(periods, this.period()) ?? undefined;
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
    return this.sizeWanted() &&
      index &&
      option &&
      period &&
      index.datasetId === option.dataset.id &&
      index.holds(period)
      ? index.valuesAt(option.indicator.id, period, this.placeIds())
      : new Map();
  });

  // ---- Values ----

  /** The published values of the period, coverage gaps apart (ADR-0027). */
  private readonly published = computed(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period() ?? undefined;
    const raw =
      index && option && period && index.datasetId === option.dataset.id && index.holds(period)
        ? index.valuesAt(option.indicator.id, period, this.placeIds())
        : new Map<string, number>();
    return splitCoverageGaps(raw, index, option?.dataset, option?.indicator.id, period);
  });
  /** Per inhabitant (ADR-0030), or why it cannot be computed here; null while published values are shown. */
  protected readonly viewed = computed<ViewedValues | string | null>(() => {
    const view = this.capitaView();
    const context = this.context();
    const index = valueOf(this.index);
    const extra = valueOf(this.extra);
    if (!view || !context || !index || !extra) {
      return null;
    }
    return perCapitaValues(view, {
      ...context.subject,
      countryCode: this.geography.countryCode,
      placeIds: this.placeIds(),
      index,
      extra,
      context,
    });
  });
  private readonly computedValues = computed(() => {
    const v = this.viewed();
    return v && typeof v !== 'string' ? v : null;
  });
  /** The values grouped: published, or per inhabitant; never a coverage gap. */
  private readonly values = computed<ReadonlyMap<string, number>>(() => {
    const published = this.published();
    const viewed = this.computedValues();
    if (!viewed) {
      return published.measured;
    }
    return new Map([...viewed.values()].filter(([id]) => !published.gaps.has(id)));
  });
  /** The value axis: name and period, the per-inhabitant label when computed, unit and decimals. */
  protected readonly axis = computed(() => {
    const option = this.option();
    const viewed = this.computedValues();
    const name = `${option?.indicator.name ?? ''} (${formatPeriod(this.period())})`;
    return viewed
      ? { label: `${name}, ${viewed.label ?? ''}`, unit: viewed.unit, decimals: viewed.decimals }
      : {
          label: name,
          unit: option?.indicator.unit ?? '',
          decimals: option?.indicator.decimals ?? 0,
        };
  });

  // ---- Groups ----

  /** The groups of the places with a value: their rows (largest first, "Other" last) and what was left out. */
  protected readonly grouping = computed<Grouping | null>(() => {
    const kind = this.byKind();
    const values = this.values();
    if (!kind || values.size === 0) {
      return null;
    }
    const ids = [...values.keys()];
    const assigned = new Map<string, string[]>();
    const labels = new Map<string, string>();
    const colors = new Map<string, string>();
    let ungrouped = 0;
    let why: string;
    let banding: SizeBanding | null = null;
    const add = (key: string, id: string) => {
      const list = assigned.get(key);
      if (list) {
        list.push(id);
      } else {
        assigned.set(key, [id]);
      }
    };
    if (kind === 'region') {
      const parent = this.parentLevel();
      for (const id of ids) {
        const at = parent ? ancestorAt(id, (e) => this.geography.entity(e), parent) : null;
        if (at === null || at === id) {
          ungrouped++;
        } else {
          add(at, id);
          labels.set(at, this.geography.name(at));
        }
      }
      why = NO_PARENT;
    } else if (kind === 'size') {
      const population = this.sizeValues();
      banding = sizeBands(ids, (id) => population.get(id));
      for (const band of banding.bands) {
        const key = String(band.index);
        assigned.set(key, [...band.ids]);
        labels.set(key, `${formatNumber(band.from)}–${formatNumber(band.to)}`);
      }
      ungrouped = banding.missing.length;
      why = NO_POPULATION;
    } else if (kind === 'urban') {
      for (const id of ids) {
        const urban = this.geography.entity(id)?.urban;
        if (urban === undefined) {
          ungrouped++;
        } else {
          add(urban ? 'urban' : 'rural', id);
        }
      }
      labels.set('urban', URBAN_LABEL);
      labels.set('rural', RURAL_LABEL);
      why = NO_URBAN;
    } else {
      const option = this.byOption();
      const index = valueOf(this.byIndex);
      const period = this.byPeriod();
      if (
        !option ||
        !index ||
        !period ||
        index.datasetId !== option.dataset.id ||
        !index.holds(period)
      ) {
        return null;
      }
      const codes = index.valuesAt(option.indicator.id, period, this.placeIds());
      const scale = categoryScale(option.indicator.categories ?? []);
      for (const id of ids) {
        const code = codes.get(id);
        if (code === undefined) {
          ungrouped++;
          continue;
        }
        const key = String(code);
        add(key, id);
        if (!labels.has(key)) {
          labels.set(key, categoryLabel(option.indicator, code) ?? key);
          colors.set(key, scale.colorFor(code));
        }
      }
      why = noCategory(option.indicator.name, formatPeriod(period));
    }
    // Only categories are folded: a region, a size band or urban/rural is a group however few places it has.
    const folded = foldGroups<string>(
      assigned,
      kind === 'category' ? MIN_GROUP_PLACES : 1,
      kind === 'size',
    );
    const shown = folded.groups.filter((g) => g.ids.length > 0);
    const slots = shown.filter((g) => g.key !== OTHER_GROUP).length <= GROUP_SLOTS;
    const rows: Omit<GroupRow, 'overlap'>[] = shown.flatMap((g, i) => {
      const stats = groupStats(g.ids.map((id) => values.get(id)!));
      if (!stats) {
        return [];
      }
      const other = g.key === OTHER_GROUP;
      const color = other
        ? CATEGORY_OTHER
        : (colors.get(g.key) ?? (slots ? categoricalColor(i) : categoricalColor(0)));
      return [
        {
          key: g.key,
          label: other ? OTHER_LABEL : (labels.get(g.key) ?? g.key),
          color,
          ids: g.ids,
          stats,
        },
      ];
    });
    // The reference box: the largest group (size bands are in population order; the most populous band is not it).
    const reference = [...rows]
      .filter((r) => r.key !== OTHER_GROUP)
      .sort((a, b) => b.stats.n - a.stats.n)[0];
    return {
      rows: rows.map((r) => ({
        ...r,
        overlap: reference ? boxOverlap(r.stats, reference.stats, r === reference) : 'overlap',
      })),
      folded: folded.folded,
      foldedPlaces: folded.groups.find((g) => g.key === OTHER_GROUP)?.ids.length ?? 0,
      ungrouped,
      why,
      banding,
    };
  });
  protected readonly rows = computed(() => this.grouping()?.rows ?? []);
  protected readonly stripRows = computed<StripRow[]>(() => {
    const names = new Map(this.places().map((p) => [p.id, p.name]));
    const values = this.values();
    return this.rows().map((r) => ({
      key: r.key,
      label: r.label,
      color: r.color,
      stats: r.stats,
      points: r.ids.map((id) => ({ id, name: names.get(id) ?? id, value: values.get(id)! })),
    }));
  });
  /** Places in the groups. */
  protected readonly placeCount = computed(() => this.rows().reduce((s, r) => s + r.stats.n, 0));
  /** How many groups' boxes overlap the largest group's, of the other groups. */
  protected readonly overlapCount = computed(() => {
    const others = this.rows().filter((r) => r.overlap !== 'same' && r.key !== OTHER_GROUP);
    return others.length > 0
      ? overlapChip(others.filter((r) => r.overlap === 'overlap').length, others.length)
      : null;
  });

  // ---- Within the same size band ----

  /** Size bands of the grouped places, and each group's median inside each band (`gwithin=1`). */
  protected readonly within = computed(() => {
    if (!this.withinActive()) {
      return null;
    }
    const population = this.sizeValues();
    const rows = this.rows();
    const banding = sizeBands(
      rows.flatMap((r) => r.ids),
      (id) => population.get(id),
    );
    if (banding.bands.length === 0) {
      return null;
    }
    const values = this.values();
    const cells = withinBandMedians(
      rows,
      banding.bandOf,
      (id) => values.get(id),
      banding.bands.length,
    );
    return {
      banding,
      columns: banding.bands.map((b) => bandLabel(b.index, banding.bands.length, b.from, b.to)),
      rows: rows.map((r, i) => ({ key: r.key, label: r.label, cells: cells[i] })),
    };
  });

  // ---- Notes, sources ----

  protected readonly notes = computed(() => {
    const level = this.levelNoun();
    const grouping = this.grouping();
    const published = this.published();
    const viewed = this.viewed();
    const size = this.sizeOption();
    const sizePeriod = this.sizePeriod();
    const period = this.period();
    const lines = [
      ecologicalNote(level),
      NO_EFFECT_NOTE,
      ORDER_NOTE,
      ...traitNotes(this.indicator()),
      ...traitNotes(this.byOption()?.indicator),
      ...(typeof viewed === 'string' ? [viewed] : (viewed?.notes ?? [])),
    ];
    if (published.gaps.size > 0) {
      lines.push(gapsNote(this.levelCount(published.gaps.size), published.labels.join('; ')));
    }
    if (grouping && grouping.ungrouped > 0) {
      lines.push(ungroupedNote(this.levelCount(grouping.ungrouped), grouping.why));
    }
    if (grouping && grouping.folded > 0) {
      lines.push(foldedNote(grouping.folded, this.levelCount(grouping.foldedPlaces)));
    }
    if (this.sizeWanted() && size && sizePeriod && period) {
      const name = `${size.indicator.name} (${size.dataset.title})`;
      const later = yearOf(sizePeriod) > yearOf(period);
      lines.push(
        sizeNote(name, sizePeriod, period, !later && yearOf(sizePeriod) < yearOf(period), later),
      );
      const missing = this.within()?.banding.missing.length ?? 0;
      if (missing > 0) {
        lines.push(noSizeNote(this.levelCount(missing)));
      }
    }
    return [...new Set(lines)];
  });

  protected readonly indicatorSources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );
  protected readonly bySources = computed(() =>
    this.catalog.sources(this.byOption()?.dataset.sourceIds ?? []),
  );
  /** Every dataset whose values are drawn or used: the indicator, the grouping, the populations. */
  private readonly usedOptions = computed(() => {
    const viewed = this.computedValues();
    const capitaRef = viewed?.view.kind === 'perCapita' ? viewed.view.population : null;
    const list = [
      this.option(),
      this.byOption(),
      capitaRef ? this.catalog.indicatorOption(capitaRef) : undefined,
      this.sizeWanted() ? this.sizeOption() : undefined,
    ].filter((o): o is IndicatorOption => !!o);
    return list.filter((o, i) => list.findIndex((other) => other.key === o.key) === i);
  });
  protected readonly sources = computed(() =>
    this.catalog.sources([...new Set(this.usedOptions().flatMap((o) => o.dataset.sourceIds))]),
  );

  // ---- Examples ----

  private readonly templates = resource({
    loader: () => this.config.countryContent.groupsTemplates?.() ?? Promise.resolve([]),
  });
  protected readonly examples = computed<GroupsTemplate[]>(() =>
    availableGroupsTemplates(
      valueOf(this.templates) ?? [],
      this.catalog.datasets(),
      this.comparableLevels(),
    ),
  );
  protected readonly state = computed<GroupsUrlState>(() => ({
    indicator: this.indicatorKey(),
    period: this.period(),
    level: this.level(),
    by: this.by(),
    byPeriod: this.byKind() === 'category' ? this.byPeriod() : null,
    values: this.capitaOn() && this.capitaOption() ? CAPITA : null,
    within: this.withinActive(),
  }));
  protected readonly activeTemplate = computed(() =>
    matchingGroupsTemplate(this.examples(), this.state()),
  );

  protected openExample(template: GroupsTemplate): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: groupsTemplateParams(template),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  // ---- Loading and state ----

  protected readonly loading = computed(
    () =>
      this.outline.isLoading() ||
      this.index.isLoading() ||
      this.extra.isLoading() ||
      this.byOutline.isLoading() ||
      this.byIndex.isLoading() ||
      this.sizeOutline.isLoading() ||
      this.sizeIndex.isLoading(),
  );
  protected readonly failed = computed(
    () =>
      !!this.outline.error() ||
      !!this.index.error() ||
      !!this.extra.error() ||
      !!this.byOutline.error() ||
      !!this.byIndex.error() ||
      !!this.sizeOutline.error() ||
      !!this.sizeIndex.error(),
  );
  private readonly ready = computed(() => {
    const id = this.option()?.dataset.id;
    const by = this.byOption()?.dataset.id;
    return (
      !!this.catalog.catalog() &&
      this.geography.entities().length > 0 &&
      (!id || settledFor(id, this.outline, this.index)) &&
      (!by || settledFor(by, this.byOutline))
    );
  });
  private lastEmitted: GroupsUrlState | null = null;

  /** The places table under the chart is drawn only once opened (thousands of rows). */
  protected readonly placesOpen = signal(false);

  constructor() {
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const query: AnalyticsQuery = {
        gind: this.gind(),
        gperiod: this.gperiod(),
        glevel: this.glevel(),
        gby: this.gby(),
        gbyperiod: this.gbyperiod(),
        gvalues: this.gvalues(),
        gwithin: this.gwithin(),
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
    const label = (key: string | null) => {
      const o = this.catalog.indicatorOption(parseIndicatorKey(key ?? ''));
      return o ? `${o.indicator.name} (${o.dataset.title})` : null;
    };
    const ind = this.indicatorChoice();
    if (ind.rejected && ind.rejected !== last?.indicator) {
      notices.push(choiceNotice(INDICATOR_NOUN, ind.rejected, label(ind.value)));
    }
    const level = this.levelChoice();
    if (level.rejected && level.rejected !== last?.level) {
      notices.push(
        choiceNotice(
          LEVEL_NOUN,
          level.rejected,
          level.value ? lowerFirst(this.catalog.levelName(level.value)) : null,
        ),
      );
    }
    const period = this.periodChoice();
    if (period.rejected && period.rejected !== last?.period) {
      notices.push(
        periodNotice(
          this.indicator()?.name ?? INDICATOR_NOUN,
          this.levelNoun(),
          period.rejected,
          period.value,
        ),
      );
    }
    const by = this.byChoice();
    if (by.rejected && by.rejected !== last?.by) {
      const shown = this.groupingChoices().find((c) => c.value === by.value)?.label ?? null;
      notices.push(choiceNotice(GROUPING_NOUN, by.rejected, shown && lowerFirst(shown)));
    }
    const byPeriod = this.byPeriodChoice();
    if (byPeriod.rejected && byPeriod.rejected !== last?.byPeriod) {
      notices.push(
        choiceNotice(
          GROUPING_PERIOD_NOUN,
          byPeriod.rejected,
          byPeriod.value ? formatPeriod(byPeriod.value) : null,
        ),
      );
    }
    const values = this.valuesChoice();
    if (values.rejected && !(values.rejected === CAPITA && last?.values === CAPITA)) {
      notices.push(
        values.rejected === CAPITA
          ? capitaNotice(this.capitaReason() ?? '')
          : choiceNotice(VALUES_NOUN, values.rejected, lowerFirst(AS_PUBLISHED)),
      );
    }
    const within = this.withinChoice();
    if (within.rejected && !(within.rejected === ON && last?.within)) {
      notices.push(
        within.rejected === ON && this.withinReason()
          ? withinNotice(this.withinReason()!)
          : choiceNotice(WITHIN_NOUN, within.rejected, null),
      );
    }
    return notices;
  }

  // ---- Controls ----

  protected setIndicator(key: string): void {
    this.indicatorKey.set(key);
  }

  protected setValues(capita: boolean): void {
    this.capitaOn.set(capita);
  }

  protected setBy(value: string): void {
    this.by.set(value);
    if (value === 'size') {
      this.withinOn.set(false);
    }
  }

  // ---- Formatting, CSV ----

  protected format(value: number | null): string {
    const axis = this.axis();
    return value === null ? formatNumber(null) : formatValue(value, axis.unit, axis.decimals);
  }

  protected fixed(value: number): string {
    return formatNumber(value);
  }

  /** A value in a table whose unit is said once above it. */
  protected num(value: number | null): string {
    return formatNumber(value, this.axis().decimals);
  }

  /** The unit of the values, said once above the tables. */
  protected readonly unitText = computed(() => unitLabel(this.axis().unit));

  protected overlapWords(overlap: BoxOverlap): string {
    return overlapText(overlap);
  }

  protected levelName(level: GeoLevel | null): string {
    return this.catalog.levelName(level);
  }

  protected levelCount(n: number): string {
    return this.catalog.levelCount(this.level(), n);
  }

  protected placeCommands(id: string): readonly string[] {
    return placeLink(id).commands;
  }

  protected cellText(cell: BandCell): string {
    return this.num(cell.median);
  }

  /** The places of each group as table rows (only built while the table is open). */
  protected readonly placeRows = computed(() => {
    if (!this.placesOpen()) {
      return [];
    }
    const names = new Map(this.places().map((p) => [p.id, p.name]));
    const values = this.values();
    return this.rows().flatMap((r) =>
      r.ids.map((id) => ({
        id,
        name: names.get(id) ?? id,
        group: r.label,
        value: values.get(id)!,
      })),
    );
  });

  protected exportCsv(): void {
    const option = this.option();
    const level = this.level();
    if (!option || !level) {
      return;
    }
    const names = new Map(this.places().map((p) => [p.id, p.name]));
    const values = this.values();
    const axis = this.axis();
    const viewed = this.computedValues();
    const size = this.sizeWanted() ? this.sizeOption() : undefined;
    const population = this.sizeValues();
    const banding = this.grouping()?.banding ?? this.within()?.banding ?? null;
    const header = [
      'geo_id',
      this.levelNoun() || 'name',
      'group',
      `${axis.label} [${axis.unit}]`,
      ...(viewed?.csvColumns.map((c) => c.header) ?? []),
      ...(size
        ? [
            `${size.indicator.name} (${formatPeriod(this.sizePeriod())}) [${size.indicator.unit}]`,
            'size_band',
          ]
        : []),
    ];
    const rows = this.rows().flatMap((r) =>
      r.ids.map((id) => [
        id,
        names.get(id) ?? id,
        r.label,
        values.get(id) ?? null,
        ...(viewed?.csvColumns.map((c) => c.value(id)) ?? []),
        ...(size
          ? [
              population.get(id) ?? null,
              banding?.bandOf.has(id) ? banding.bandOf.get(id)! + 1 : null,
            ]
          : []),
      ]),
    );
    const groupLines = this.rows().map(
      (r) =>
        `${r.label}; n = ${r.stats.n}; median = ${r.stats.median}; q1 = ${r.stats.q1}; q3 = ${r.stats.q3}; ${overlapText(r.overlap)}`,
    );
    const withinLines =
      this.within()?.rows.map(
        (r) =>
          `${r.label}: ${r.cells.map((c) => `band ${c.band + 1} n = ${c.n} median = ${c.median ?? ''}`).join('; ')}`,
      ) ?? [];
    const parts = this.usedOptions().map((o) =>
      datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
        appName: this.config.appName,
        indicatorIds: [o.indicator.id],
        levels: [level],
        levelName: (l: GeoLevel) => this.levelName(l),
      }),
    );
    downloadCsv(`${slug(`${option.indicator.id}-by-${this.by() ?? 'group'}`)}.csv`, header, rows, [
      ...groupLines,
      ...withinLines,
      ...this.notes(),
      ...creditLines(credits(parts, this.config.appName)),
    ]);
  }

  private periodsOf(
    outline: DatasetOutline | undefined,
    option: IndicatorOption | undefined,
  ): string[] {
    const level = this.level();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? outline.periods(option.indicator.id, level, this.placeIds()).slice().reverse()
      : [];
  }
}
