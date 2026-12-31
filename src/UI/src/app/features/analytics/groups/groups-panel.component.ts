import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { ContentStore } from '../../../core/stores/content-store.service';
import { GroupsTemplate } from '../../../core/config/country-content.constants';
import { GeoLevel } from '../../../interfaces/geography';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { ExampleNoteComponent } from '../example-gallery/example-note.component';
import { ExamplesFoldDirective } from '../examples-fold.directive';
import { AnalyticsQuery, PanelUrlReport } from '../analytics-url-state';
import { placeLink, AppLink } from '../../../shared/url/app-links';
import {
  creditLines,
  credits,
  dataDisclaimer,
  datasetCredit,
} from '../../../core/data/download-credits';
import { downloadCsv, slug } from '../../../shared/export/export';
import { lowerFirst } from '../../../core/i18n/text';
import { formatNumber, formatValue, unitLabel } from '../../../core/i18n/format';
import { BandCell, BoxOverlap } from '../../../shared/analytics/groups';
import {
  availableGroupsTemplates,
  groupsTemplateParams,
  shownGroupsExample,
} from './groups-templates';
import { GroupsUrlState } from '../groups-url-state';
import { OTHER_GROUP } from '../../../shared/analytics/groups';
import { settledFor, valueOf } from '../../../core/stores/resource-value';
import {
  StripChartComponent,
  StripRow,
} from '../../../shared/charts/strip-chart/strip-chart.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ImageExportComponent } from '../../../shared/export/image-export/image-export.component';
import type { ImageFooter } from '../../../shared/export/image-credits';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { groupsCsv } from './groups-csv';
import { buildMatch } from './groups-match-view';
import {
  aboveText,
  MATCH_CHECKBOX,
  MATCH_COLUMNS,
  MATCH_HEADING,
  MATCH_INTRO,
  MATCH_ZERO,
  parentsText,
} from './groups-match-texts';
import { buildGrouping, buildWithin, Grouping } from './groups-grouping';
import { groupsLinkNotices } from './groups-link-notices';
import { groupsNotes } from './groups-notes';
import { CAPITA, GroupsSelection } from './groups-selection.service';
import { AS_PUBLISHED, COUNT_SHORT, overlapChip, overlapText } from './groups-texts';
import { GroupsValues } from './groups-values.service';
import { differenceUnitText } from '../../../shared/analytics/value-view-difference';
import { PlaceNames } from '../../../shared/geography/place-names';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { OpenInComponent } from '../../../shared/ui/open-in/open-in.component';

/**
 * Analytics "Groups" tab (wave 19, agent G): one indicator at one level and period, its places split into groups by
 * the larger place they are in (`region`), population size band (`size`), urban or rural (`urban`) or a categorical
 * indicator such as the mayor's party, as published or per inhabitant (computed in the browser, ADR-0030). It shows
 * every place as a dot in its group's row with the group's box (first to third quartile) and median, n, and how each
 * box sits against the largest group's; groups are ordered by their number of places, never by value (ADR-0048), and
 * categories with fewer than five places are folded into "Other". "Compare within the same size band" (`gwithin=1`)
 * gives each group's median inside each population fifth, so a size effect shows. Ask and point (ADR-0048 amendment of
 * 2026-12-06): results are computed numbers and position words, never a finding sentence. State in the URL
 * (`features/analytics/groups-url-state.ts`); bad values fall back with a notice.
 */
@Component({
  selector: 'lx-groups-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OpenInComponent,
    ExampleNoteComponent,
    ExamplesFoldDirective,
    ScrollHintDirective,
    IconComponent,
    ImageExportComponent,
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
  providers: [FORM_FIELD_DEFAULTS, GroupsSelection, GroupsValues],
  templateUrl: './groups-panel.component.html',
  styleUrl: './groups-panel.component.scss',
})
export class GroupsPanelComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly config = inject(APP_CONFIG);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly theme = inject(COLOR_THEME);
  // The panel's state lives in the feature-local services (provided per panel); this class binds the router's inputs
  // to them, derives the groups, and gives the template its names.
  private readonly selection = inject(GroupsSelection);
  private readonly valueState = inject(GroupsValues);

  readonly gind = input<string>();
  readonly gperiod = input<string>();
  readonly glevel = input<string>();
  readonly gby = input<string>();
  readonly gbyperiod = input<string>();
  readonly gvalues = input<string>();
  readonly gwithin = input<string>();
  readonly gmatch = input<string>();

  readonly stateChange = output<PanelUrlReport<GroupsUrlState>>();

  protected readonly countShort = COUNT_SHORT;
  protected readonly asPublished = AS_PUBLISHED;

  // What was asked and found: indicator, level, period, value view, grouping, within-band
  protected readonly indicatorGroups = this.selection.indicatorGroups;
  protected readonly indicatorKey = this.selection.indicatorKey;
  protected readonly option = this.selection.option;
  protected readonly level = this.selection.level;
  protected readonly levelOptions = this.selection.levelOptions;
  protected readonly levelNoun = this.selection.levelNoun;
  protected readonly period = this.selection.period;
  protected readonly periodOptions = this.selection.periodOptions;
  protected readonly capitaOn = this.selection.capitaOn;
  protected readonly capitaReason = this.selection.capitaReason;
  protected readonly groupingChoices = this.selection.groupingChoices;
  protected readonly by = this.selection.by;
  protected readonly byOption = this.selection.byOption;
  protected readonly byPeriod = this.selection.byPeriod;
  protected readonly byPeriodOptions = this.selection.byPeriodOptions;
  protected readonly withinOn = this.selection.withinOn;
  protected readonly withinActive = this.selection.withinActive;
  protected readonly withinHint = this.selection.withinReason;
  protected readonly matchOn = this.selection.matchOn;
  protected readonly matchActive = this.selection.matchActive;
  protected readonly matchHint = this.selection.matchReason;
  protected readonly matchTexts = {
    heading: MATCH_HEADING,
    intro: MATCH_INTRO,
    checkbox: MATCH_CHECKBOX,
    zero: MATCH_ZERO,
    columns: MATCH_COLUMNS,
  };
  // The values drawn, and the sources of the datasets used
  protected readonly axis = this.valueState.axis;
  protected readonly sources = this.valueState.sources;
  protected readonly indicatorSources = this.valueState.indicatorSources;
  protected readonly bySources = this.valueState.bySources;

  constructor() {
    this.content.loadExamples();
    this.selection.connect({
      gind: this.gind,
      gperiod: this.gperiod,
      glevel: this.glevel,
      gby: this.gby,
      gbyperiod: this.gbyperiod,
      gvalues: this.gvalues,
      gwithin: this.gwithin,
      gmatch: this.gmatch,
    });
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
        gmatch: this.gmatch(),
      };
      const state = this.state();
      const notices = this.notices();
      untracked(() => {
        this.lastEmitted = state;
        this.stateChange.emit({ state, notices, query });
      });
    });
  }

  // ---- Groups ----

  /** The groups of the places with a value: their rows (largest first, "Other" last) and what was left out. */
  protected readonly grouping = computed<Grouping | null>(() => {
    const kind = this.selection.byKind();
    return kind
      ? buildGrouping({
          kind,
          values: this.valueState.values(),
          entity: (id) => this.geography.entity(id),
          name: (id) => this.geography.name(id),
          parentLevel: this.selection.parentLevel(),
          population: this.valueState.sizeValues(),
          category: {
            option: this.selection.byOption(),
            index: valueOf(this.selection.byIndex),
            period: this.selection.byPeriod(),
            placeIds: this.selection.placeIds(),
          },
        })
      : null;
  });
  protected readonly rows = computed(() => this.grouping()?.rows ?? []);
  protected readonly stripRows = computed<StripRow[]>(() => {
    const values = this.valueState.values();
    return this.rows().map((r) => ({
      key: r.key,
      label: r.label,
      color: r.color,
      stats: r.stats,
      points: r.ids.map((id) => ({ id, name: this.placeNames.name(id), value: values.get(id)! })),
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
  /** Size bands of the grouped places, and each group's median inside each band (`gwithin=1`). */
  protected readonly within = computed(() =>
    this.selection.withinActive()
      ? buildWithin(this.rows(), this.valueState.sizeValues(), this.valueState.values())
      : null,
  );

  /** Each place against similar places nearby (`gmatch=1`): its reference, difference, and each group's reading. */
  protected readonly match = computed(() =>
    this.selection.matchActive()
      ? buildMatch(
          this.rows(),
          this.valueState.values(),
          this.valueState.sizeValues(),
          (id) => this.geography.entity(id),
          this.selection.matchParentLevel(),
        )
      : null,
  );

  /** A group's colour as the chart draws it in the current theme. */
  protected swatch(color: string): string {
    return themedColor(color, this.theme());
  }

  protected shareText(share: number | null): string {
    return aboveText(share);
  }

  protected parentsLabel(higher: number, parents: number): string {
    const level = this.selection.matchParentLevel();
    return parentsText(higher, parents, level ? this.catalog.levelCount(level, parents) : '');
  }

  protected readonly notes = computed(() => {
    const size = this.valueState.sizeWanted() ? this.selection.sizeOption() : undefined;
    const sizePeriod = this.valueState.sizePeriod();
    const published = this.valueState.published();
    return groupsNotes({
      levelNoun: this.levelNoun(),
      grouping: this.grouping(),
      gaps: { size: published.gaps.size, labels: published.labels },
      viewed: this.valueState.viewed(),
      option: this.option(),
      byOption: this.byOption(),
      size: size && sizePeriod ? { option: size, period: sizePeriod } : null,
      period: this.period(),
      withinMissing:
        this.within()?.banding.missing.length ?? this.match()?.banding.missing.length ?? 0,
      match: this.match()
        ? {
            parent: lowerFirst(this.catalog.levelName(this.selection.matchParentLevel())),
            withParents:
              this.selection.matchParentLevel() !== null && this.match()!.result.byParent,
            without: this.match()!.result.without,
          }
        : null,
      levelCount: (n) => this.levelCount(n),
    });
  });

  /**
   * What a downloaded PNG of the strip chart says under it (like the other charts, wave 11): title (indicator, period,
   * grouping, level), the notes of the screen, each source's attribution once and the disclaimer's short line.
   */
  protected readonly imageFooter = computed<ImageFooter | null>(() => {
    const by = this.selection.groupingChoices().find((c) => c.value === this.by());
    if (this.rows().length === 0 || !by) {
      return null;
    }
    const label = this.axis().label;
    const grouping = by.label;
    const noun = this.levelNoun();
    return {
      title: $localize`:Title in the footer of a downloaded Groups strip chart; the indicator with its period, the grouping, the level such as county@@matrix.groups.imageTitle:${label}:indicator:, by ${grouping}:grouping:, ${noun}:level: places`,
      computed: this.valueState.computedValues() !== null,
      notes: [],
      caveats: this.notes(),
      attributions: [
        ...new Set(
          this.sources()
            .map((src) => src.attribution)
            .filter((a) => !!a),
        ),
      ],
      disclaimer: dataDisclaimer(this.config.appName),
    };
  });

  // ---- Examples ----

  /** The country's Groups examples (`content/<CC>.examples.json`, ADR-0063), loaded with the tab (constructor). */
  private readonly content = inject(ContentStore);
  private readonly templates = this.content.groupsTemplates;
  protected readonly examples = computed<GroupsTemplate[]>(() =>
    availableGroupsTemplates(
      this.templates() ?? [],
      this.catalog.datasets(),
      this.selection.comparableLevels(),
    ),
  );
  protected readonly state = computed<GroupsUrlState>(() => ({
    indicator: this.indicatorKey(),
    period: this.period(),
    level: this.level(),
    by: this.by(),
    byPeriod: this.selection.byKind() === 'category' ? this.byPeriod() : null,
    values: this.capitaOn() && this.selection.capitaOption() ? CAPITA : null,
    within: this.withinActive(),
    match: this.matchActive(),
  }));
  protected readonly shown = computed(() => shownGroupsExample(this.examples(), this.state()));

  /** The examples' list: open at first, closed once one is chosen (`lxExamplesFold`). */
  protected readonly examplesOpen = signal(true);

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
      this.selection.outline.isLoading() ||
      this.selection.index.isLoading() ||
      this.selection.extra.isLoading() ||
      this.selection.byOutline.isLoading() ||
      this.selection.byIndex.isLoading() ||
      this.valueState.sizeOutline.isLoading() ||
      this.valueState.sizeIndex.isLoading(),
  );
  protected readonly failed = computed(
    () =>
      !!this.selection.outline.error() ||
      !!this.selection.index.error() ||
      !!this.selection.extra.error() ||
      !!this.selection.byOutline.error() ||
      !!this.selection.byIndex.error() ||
      !!this.valueState.sizeOutline.error() ||
      !!this.valueState.sizeIndex.error(),
  );
  private readonly ready = computed(() => {
    const id = this.option()?.dataset.id;
    const by = this.byOption()?.dataset.id;
    return (
      !!this.catalog.catalog() &&
      this.geography.entities().length > 0 &&
      (!id || settledFor(id, this.selection.outline, this.selection.index)) &&
      (!by || settledFor(by, this.selection.byOutline))
    );
  });
  private lastEmitted: GroupsUrlState | null = null;

  /** The places table under the chart is drawn only once opened (thousands of rows). */
  protected readonly placesOpen = signal(false);

  /** Why parts of the link were not used; a value that echoes the panel's own last choice is not reported. */
  private notices(): string[] {
    return groupsLinkNotices(
      this.selection,
      this.catalog,
      untracked(() => this.lastEmitted),
    );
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

  /** The unit of the differences from similar places: points between two percentages. */
  protected readonly differenceUnitText = computed(() => differenceUnitText(this.axis().unit));

  protected overlapWords(overlap: BoxOverlap): string {
    return overlapText(overlap);
  }

  protected levelName(level: GeoLevel | null): string {
    return this.catalog.levelName(level);
  }

  protected levelCount(n: number): string {
    return this.catalog.levelCount(this.level(), n);
  }

  /** A place's page, at its value of the indicator. */
  protected placeLink(id: string): AppLink {
    return placeLink(id, this.option()?.ref);
  }

  protected cellText(cell: BandCell): string {
    return this.num(cell.median);
  }

  /** The places of each group as table rows (only built while the table is open). */
  protected readonly placeRows = computed(() => {
    if (!this.placesOpen()) {
      return [];
    }
    const values = this.valueState.values();
    return this.rows().flatMap((r) =>
      r.ids.map((id) => ({
        id,
        name: this.placeNames.name(id),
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
    const size = this.valueState.sizeWanted() ? this.selection.sizeOption() : undefined;
    const { header, rows, summary } = groupsCsv({
      levelNoun: this.levelNoun(),
      names: new Map(this.selection.places().map((p) => [p.id, p.name])),
      rows: this.rows(),
      values: this.valueState.values(),
      axis: this.axis(),
      viewed: this.valueState.computedValues(),
      size: size
        ? {
            option: size,
            period: this.valueState.sizePeriod(),
            values: this.valueState.sizeValues(),
            banding: this.grouping()?.banding ?? this.within()?.banding ?? null,
          }
        : null,
      match: this.match(),
      within: this.within()?.rows ?? [],
    });
    const parts = this.valueState.usedOptions().map((o) =>
      datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
        appName: this.config.appName,
        indicatorIds: [o.indicator.id],
        levels: [level],
        levelName: (l: GeoLevel) => this.levelName(l),
      }),
    );
    downloadCsv(`${slug(`${option.indicator.id}-by-${this.by() ?? 'group'}`)}.csv`, header, rows, [
      ...summary,
      ...this.notes(),
      ...creditLines(credits(parts, this.config.appName)),
    ]);
  }
}
