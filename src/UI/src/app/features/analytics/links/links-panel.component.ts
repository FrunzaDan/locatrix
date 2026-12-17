import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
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
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { IconName } from '../../../core/config/icons.constants';
import { SourceInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { IndicatorLink, LinkLevel, LinkSide } from '../../../interfaces/links';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { AnalyticsQuery, choiceNotice, PanelUrlReport } from '../analytics-url-state';
import { AppLink } from '../../../shared/url/app-links';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { STAT_ICONS } from '../correlation/correlation-icons';
import { creditLines, credits, datasetCredit } from '../../../core/data/download-credits';
import { downloadCsv } from '../../../shared/export/export';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { traitNotes } from '../../../shared/indicators/indicator-traits';
import { LinksUrlState, parseLinks } from '../links-url-state';
import {
  ChangeVerdict,
  changeLink,
  changeVerdict,
  ControlVerdict,
  controlVerdict,
  correlationLink,
  filterLinks,
  LINKS_SORTS,
  LinksSort,
  orderedLevels,
  parseSort,
  sortLinks,
} from './links';
import { lowerFirst } from '../../../core/i18n/text';
import { valueOf } from '../../../core/stores/resource-value';
import { CorrelationStatComponent } from '../correlation/correlation-stat.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';

/** Links a page shows before "Show more". */
const PAGE = 25;

interface SideView {
  readonly name: string;
  readonly dataset: string;
  readonly period: string;
  readonly icon: IconName;
  readonly notes: readonly string[];
}

interface ControlView {
  readonly id: string;
  readonly text: string;
  readonly partial: string;
  readonly to3d: AppLink;
  readonly openLabel: string;
}

/** A link's change test (ADR-0088) as shown: the chip, the verdict chip and the link that opens the two changes. */
interface ChangeView {
  readonly text: string;
  readonly verdict: string;
  readonly toChanges: AppLink;
}

interface RowView {
  readonly key: string;
  readonly x: SideView;
  readonly y: SideView;
  readonly rho: string;
  readonly r: string;
  readonly n: string;
  readonly rhoValue: number;
  readonly rValue: number;
  readonly controls: readonly ControlView[];
  readonly within: string | null;
  readonly change: ChangeView | null;
  readonly to2d: AppLink;
  readonly datasetIds: readonly string[];
}

/**
 * Analytics "Links" tab (wave 19, agent U): the strongest links between indicators that the build found
 * (`links.json`, ADR-0058), each with r, ρ, n, what each control (size, wealth) did to it and the sign inside the parent
 * places, and a link that opens it in the correlation tabs. Only computed readings and chips are shown, never a
 * sentence that states a finding or a cause; sensitive indicators carry their note and nothing is coloured better or
 * worse. The state comes from the page's query parameters and goes back through `stateChange` once the data loaded.
 */
@Component({
  selector: 'lx-links-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    CorrelationStatComponent,
    IconComponent,
    MatButton,
    MatCheckboxModule,
    MatFormFieldModule,
    MatSelectModule,
    RouterLink,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './links-panel.component.html',
  styleUrl: './links-panel.component.scss',
})
export class LinksPanelComponent {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);
  private readonly config = inject(APP_CONFIG);

  readonly llevel = input<string>();
  readonly lcat = input<string>();
  readonly lsurvive = input<string>();
  readonly lwithin = input<string>();
  readonly lchange = input<string>();
  readonly lsort = input<string>();

  readonly stateChange = output<PanelUrlReport<LinksUrlState>>();

  protected readonly statIcons = STAT_ICONS;
  protected readonly sorts = LINKS_SORTS;
  protected readonly links = rxResource({ stream: () => this.dataSource.links() });

  private readonly requested = computed(() =>
    parseLinks({
      llevel: this.llevel(),
      lcat: this.lcat(),
      lsurvive: this.lsurvive(),
      lwithin: this.lwithin(),
      lchange: this.lchange(),
      lsort: this.lsort(),
    }),
  );

  /** The choices on screen: the URL's, until the reader changes one. */
  protected readonly levelChoice = linkedSignal(() => this.requested().level);
  protected readonly categoryChoice = linkedSignal(() => this.requested().categories);
  protected readonly surviveChoice = linkedSignal(() => this.requested().survive);
  protected readonly withinChoice = linkedSignal(() => this.requested().within);
  protected readonly changeChoice = linkedSignal(() => this.requested().change);
  protected readonly sortChoice = linkedSignal(() => parseSort(this.requested().sort));

  /** Links shown so far (a page at a time); a new view starts over. */
  private readonly shown = linkedSignal<unknown, number>({
    source: () => [
      this.levelChoice(),
      this.categoryChoice(),
      this.surviveChoice(),
      this.withinChoice(),
      this.changeChoice(),
      this.sortChoice(),
    ],
    computation: () => PAGE,
  });

  private readonly artifact = computed(() => valueOf(this.links));
  private readonly ready = computed(
    () => !!this.catalog.catalog() && (this.links.hasValue() || !!this.links.error()),
  );

  protected readonly levels = computed<readonly LinkLevel[]>(() =>
    orderedLevels(
      this.artifact()?.levels ?? [],
      this.config.defaultCountry,
      this.catalog.country()?.levels.map((l) => l.id) ?? [],
    ),
  );
  /** The level on screen: the chosen one when the file has it, else the coarsest. */
  protected readonly level = computed<LinkLevel | undefined>(() => {
    const levels = this.levels();
    return levels.find((l) => l.level === this.levelChoice()) ?? levels[0];
  });
  protected readonly levelOptions = computed(() =>
    this.levels().map((l) => ({ id: l.level, name: this.catalog.levelName(l.level as GeoLevel) })),
  );

  /** Categories of the datasets in the file's links, in the catalog's order, with their names and icons. */
  protected readonly categories = computed(() => {
    const present = new Set(
      this.levels().flatMap((l) =>
        l.links.flatMap((k) => [this.categoryOf(k.x.datasetId), this.categoryOf(k.y.datasetId)]),
      ),
    );
    present.delete(null);
    return [...present]
      .map((id) => id as string)
      .sort((a, b) => this.catalog.categoryName(a).localeCompare(this.catalog.categoryName(b)))
      .map((id) => ({ id, name: this.catalog.categoryName(id), icon: categoryIcon(id) }));
  });

  private readonly filtered = computed<readonly IndicatorLink[]>(() => {
    const level = this.level();
    if (!level) {
      return [];
    }
    return sortLinks(
      filterLinks(level.links, {
        categoryOf: (id) => this.categoryOf(id),
        categories: this.categoryChoice(),
        survive: this.surviveChoice(),
        within: this.withinChoice(),
        change: this.changeChoice(),
      }),
      this.sortChoice() ?? 'rho',
    );
  });

  protected readonly rows = computed<readonly RowView[]>(() => {
    const level = this.level();
    return level
      ? this.filtered()
          .slice(0, this.shown())
          .map((k) => this.row(k, level))
      : [];
  });
  protected readonly filteredCount = computed(() => this.filtered().length);
  protected readonly hasMore = computed(() => this.filtered().length > this.shown());

  /** The sources of the datasets of the links on screen, each once. */
  protected readonly sources = computed<readonly SourceInfo[]>(() => {
    const ids = new Set(this.rows().flatMap((r) => r.datasetIds));
    const sourceIds = [
      ...new Set([...ids].flatMap((id) => this.catalog.dataset(id)?.sourceIds ?? [])),
    ];
    return this.catalog.sources(sourceIds);
  });
  protected readonly attribution = computed(() => this.artifact()?.credits?.attribution ?? '');
  protected readonly published = computed(() => this.levels().length > 0);
  protected readonly appName = this.config.appName;

  constructor() {
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const query: AnalyticsQuery = {
        llevel: this.llevel(),
        lcat: this.lcat(),
        lsurvive: this.lsurvive(),
        lwithin: this.lwithin(),
        lchange: this.lchange(),
        lsort: this.lsort(),
      };
      const state = this.resolved();
      const notices = this.notices();
      untracked(() => this.stateChange.emit({ state, notices, query }));
    });
  }

  /** What the page writes to the URL: valid choices only; the default level stays out until chosen. */
  private resolved(): LinksUrlState {
    const levels = this.levels();
    const level = this.levelChoice();
    const known = new Set(this.categories().map((c) => c.id));
    const chosen = (this.categoryChoice() ?? []).filter((c) => known.has(c));
    return {
      level: level && levels.some((l) => l.level === level) ? level : null,
      categories: chosen.length > 0 ? chosen : null,
      survive: this.surviveChoice(),
      within: this.withinChoice(),
      change: this.changeChoice(),
      sort: this.sortChoice(),
    };
  }

  /** Why parts of the URL were not used (only values the file or the catalog cannot show). */
  private notices(): string[] {
    const wanted = this.requested();
    const notices: string[] = [];
    const levels = this.levels();
    if (this.published() && wanted.level && !levels.some((l) => l.level === wanted.level)) {
      notices.push(
        choiceNotice(
          $localize`:Noun in the notice that a link's level is not available@@links.panel.levelNoun:level of places`,
          wanted.level,
          this.level() ? this.catalog.levelName(this.level()!.level as GeoLevel) : null,
        ),
      );
    }
    if (this.published() && wanted.categories) {
      const known = new Set(this.categories().map((c) => c.id));
      for (const id of wanted.categories.filter((c) => !known.has(c))) {
        notices.push(
          choiceNotice(
            $localize`:Noun in the notice that a link's category is not available@@links.panel.categoryNoun:category`,
            id,
            null,
          ),
        );
      }
    }
    if (wanted.sort && !parseSort(wanted.sort)) {
      notices.push(
        choiceNotice(
          $localize`:Noun in the notice that a link's sort order is not available@@links.panel.sortNoun:sort order`,
          wanted.sort,
          this.sortLabel('rho'),
        ),
      );
    }
    return notices;
  }

  protected setLevel(id: string): void {
    this.levelChoice.set(id);
  }

  protected toggleCategory(id: string): void {
    this.categoryChoice.update((current) => {
      const next = (current ?? []).includes(id)
        ? (current ?? []).filter((c) => c !== id)
        : [...(current ?? []), id];
      return next.length > 0 ? next : null;
    });
  }

  protected categorySelected(id: string): boolean {
    return (this.categoryChoice() ?? []).includes(id);
  }

  protected setSurvive(on: boolean): void {
    this.surviveChoice.set(on);
  }

  protected setWithin(on: boolean): void {
    this.withinChoice.set(on);
  }

  protected setChange(on: boolean): void {
    this.changeChoice.set(on);
  }

  protected setSort(sort: LinksSort): void {
    this.sortChoice.set(sort === 'rho' ? null : sort);
  }

  protected showMore(): void {
    this.shown.update((n) => n + PAGE);
  }

  protected sortLabel(sort: LinksSort): string {
    switch (sort) {
      case 'partial':
        return $localize`:Sort option of the links list@@links.panel.sortPartial:Weakest partial ρ under the controls`;
      case 'n':
        return $localize`:Sort option of the links list@@links.panel.sortN:Places counted (n)`;
      default:
        return $localize`:Sort option of the links list@@links.panel.sortRho:Strength |ρ|`;
    }
  }

  protected number(value: number | null | undefined, decimals = 0): string {
    return formatNumber(value, decimals);
  }

  /** The counts line from the file: tested, pairs, strong pairs; the shown count follows the filters. */
  protected counts(level: LinkLevel): string {
    return $localize`:Counts line of the links list; numbers of the build@@links.panel.counts:${this.number(level.indicatorsTested)}:indicators: indicators tested · ${this.number(level.pairsTested)}:pairs: pairs tested · ${this.number(level.pairsStrong)}:strong: strong pairs · ${this.number(level.links.length)}:kept: kept in the file · ${this.number(this.filteredCount())}:shown: shown`;
  }

  private categoryOf(datasetId: string): string | null {
    return this.catalog.dataset(datasetId)?.category ?? null;
  }

  private side(side: LinkSide): SideView {
    const option = this.catalog.indicatorOption({
      datasetId: side.datasetId,
      indicatorId: side.indicatorId,
    });
    return {
      name: option?.indicator.name ?? side.indicatorId,
      dataset: option?.dataset.title ?? side.datasetId,
      period: formatPeriod(side.period),
      icon: categoryIcon(option?.dataset.category),
      notes: traitNotes(option?.indicator),
    };
  }

  private controlName(id: string): string {
    switch (id) {
      case 'size':
        return $localize`:Name of the size control of a link@@links.panel.controlSize:Size`;
      case 'wealth':
        return $localize`:Name of the wealth control of a link@@links.panel.controlWealth:Wealth`;
      case 'age':
        return $localize`:Name of the age control of a link (the ageing index)@@links.panel.controlAge:Age structure (ageing index)`;
    }
    return id;
  }

  protected verdictLabel(verdict: ControlVerdict): string {
    switch (verdict) {
      case 'holds':
        return $localize`:Chip, the link keeps its strength under a control@@links.panel.holds:holds`;
      case 'weakens':
        return $localize`:Chip, the link is weaker under a control@@links.panel.weakens:weakens`;
      case 'vanishes':
        return $localize`:Chip, the link disappears under a control@@links.panel.vanishes:vanishes`;
      default:
        return $localize`:Chip, the link reverses sign under a control@@links.panel.flips:flips`;
    }
  }

  protected changeVerdictLabel(verdict: ChangeVerdict): string {
    switch (verdict) {
      case 'together':
        return $localize`:Chip, the two indicators also changed together over the years (same sign, at least 0.2)@@links.panel.changeTogether:moves together`;
      case 'opposite':
        return $localize`:Chip, the changes of the two indicators go the other way than the link@@links.panel.changeOpposite:opposite in changes`;
      default:
        return $localize`:Chip, the link does not show in the changes of the two indicators@@links.panel.changeNone:not in changes`;
    }
  }

  /** The change test's chips and link (ADR-0088); null when the build found no span to test. */
  private changeView(k: IndicatorLink, level: LinkLevel): ChangeView | null {
    const change = k.change;
    if (!change) {
      return null;
    }
    const from = this.changeSpan(change.fromX, k.x.period, change.fromY, k.y.period);
    const rho = formatNumber(change.spearmanRho, 2);
    const n = formatNumber(change.n);
    return {
      text: $localize`:Chip, the link tested on % changes; SPAN is like 2015→2025 (or 2015→2025 / 2014→2024 when the sides differ), RHO a coefficient, N a count of places@@links.panel.change:Changes ${from}:span:: ρ = ${rho}:rho:, n = ${n}:n:`,
      verdict: this.changeVerdictLabel(changeVerdict(k.spearmanRho, change.spearmanRho)),
      toChanges: changeLink(k, change, level.level),
    };
  }

  /** "2015→2025", or one span per side when the two sides' years differ. */
  private changeSpan(fromX: string, toX: string, fromY: string, toY: string): string {
    const x = `${formatPeriod(fromX)}→${formatPeriod(toX)}`;
    const y = `${formatPeriod(fromY)}→${formatPeriod(toY)}`;
    return x === y ? x : `${x} / ${y}`;
  }

  private row(k: IndicatorLink, level: LinkLevel): RowView {
    const controls = k.controls.map((c): ControlView => {
      const name = this.controlName(c.controlId);
      const control = level.controls.find((l) => l.id === c.controlId);
      return {
        id: c.controlId,
        text: `${name}: ${this.verdictLabel(controlVerdict(k.spearmanRho, c.partialRho))}`,
        partial: formatNumber(c.partialRho, 2),
        to3d: correlationLink(k, level.level, control?.indicator),
        openLabel: $localize`:Link that opens a found link in the 3D correlation tab; CONTROL is the control's name@@links.panel.open3d:Open in 3D with ${name}:control:`,
      };
    });
    const within = k.within;
    const parentPlural = within
      ? lowerFirst(this.catalog.levelPlural(within.parentLevel as GeoLevel))
      : '';
    return {
      key: `${k.x.datasetId}/${k.x.indicatorId}@${k.x.period}|${k.y.datasetId}/${k.y.indicatorId}@${k.y.period}`,
      x: this.side(k.x),
      y: this.side(k.y),
      rho: formatNumber(k.spearmanRho, 2),
      r: formatNumber(k.pearsonR, 2),
      n: formatNumber(k.n),
      rhoValue: k.spearmanRho,
      rValue: k.pearsonR,
      controls,
      within:
        within && within.groups > 0
          ? $localize`:Chip, in how many parent places the link has the same sign, e.g. 18 of 21 counties@@links.panel.within:Same sign in ${within.sameSign}:same: of ${within.groups}:groups: ${parentPlural}:places:`
          : null,
      change: this.changeView(k, level),
      to2d: correlationLink(k, level.level),
      datasetIds: [k.x.datasetId, k.y.datasetId],
    };
  }

  protected exportCsv(): void {
    const level = this.level();
    const links = this.filtered();
    if (!level || links.length === 0) {
      return;
    }
    const controlIds = level.controls.map((c) => c.id);
    const side = (s: LinkSide): string[] => {
      const option = this.catalog.indicatorOption({
        datasetId: s.datasetId,
        indicatorId: s.indicatorId,
      });
      return [s.datasetId, s.indicatorId, option?.indicator.name ?? s.indicatorId, s.period];
    };
    const header = [
      'x_dataset',
      'x_indicator',
      'x_name',
      'x_period',
      'y_dataset',
      'y_indicator',
      'y_name',
      'y_period',
      'n',
      'pearson_r',
      'spearman_rho',
      ...controlIds.flatMap((id) => [`partial_rho_${id}`, `verdict_${id}`]),
      'within_parent_level',
      'within_groups',
      'within_same_sign',
      'within_opposite_sign',
      'change_kind',
      'change_x_from',
      'change_y_from',
      'change_n',
      'change_spearman_rho',
      'change_verdict',
    ];
    const rows = links.map((k) => [
      ...side(k.x),
      ...side(k.y),
      k.n,
      k.pearsonR.toFixed(4),
      k.spearmanRho.toFixed(4),
      ...controlIds.flatMap((id) => {
        const c = k.controls.find((r) => r.controlId === id);
        return c
          ? [c.partialRho.toFixed(4), controlVerdict(k.spearmanRho, c.partialRho)]
          : ['', ''];
      }),
      k.within?.parentLevel ?? '',
      k.within?.groups ?? '',
      k.within?.sameSign ?? '',
      k.within?.oppositeSign ?? '',
      k.change?.kind ?? '',
      k.change?.fromX ?? '',
      k.change?.fromY ?? '',
      k.change?.n ?? '',
      k.change ? k.change.spearmanRho.toFixed(4) : '',
      k.change ? changeVerdict(k.spearmanRho, k.change.spearmanRho) : '',
    ]);
    const parts = links.flatMap((k) =>
      [k.x, k.y].map((s) => {
        const dataset = this.catalog.dataset(s.datasetId);
        return dataset
          ? datasetCredit(dataset, this.catalog.sources(dataset.sourceIds), {
              appName: this.appName,
              indicatorIds: [s.indicatorId],
              levels: [level.level as GeoLevel],
              levelName: (l) => this.catalog.levelName(l),
            })
          : null;
      }),
    );
    const traits = [
      ...new Set(
        links.flatMap((k) =>
          [k.x, k.y].flatMap((s) =>
            traitNotes(
              this.catalog.indicatorOption({
                datasetId: s.datasetId,
                indicatorId: s.indicatorId,
              })?.indicator,
            ),
          ),
        ),
      ),
    ];
    const notes = [
      this.caveat(),
      $localize`:CSV note, what the list holds; LEVEL is a level name such as county@@links.panel.csv.what:Links found by the build between published indicators, per ${this.catalog.levelName(level.level as GeoLevel)}:level:; ρ is Spearman's rank correlation, r Pearson's, n the places with a value on both sides; computed by ${this.appName}:app: from the published values, not published by the sources.`,
      this.counts(level),
      $localize`:CSV note, how the control verdicts are set@@links.panel.csv.verdicts:Control verdicts from the partial ρ given the control: holds (same sign, at least 0.3 and at least half of ρ), weakens (same sign, at least 0.3, under half of ρ), vanishes (under 0.3), flips (opposite sign, at least 0.3).`,
      $localize`:CSV note, how the change test is computed and read (ADR-0088)@@links.panel.csv.change:Change test: each side's % change, (b − a) / a × 100, from the year in change_x_from or change_y_from to the link's year, over the longest span of 3 to 10 years with at least 30 places having all four values and every earlier value above 0; change_spearman_rho is Spearman's ρ of the two changes, computed by ${this.appName}:app:. Verdicts: together (same sign as ρ, at least 0.2), none (under 0.2), opposite (the other sign, at least 0.2). Empty: no span qualified.`,
      ...controlIds.map((id) => {
        const c = level.controls.find((l) => l.id === id)!;
        const name = this.controlName(id);
        return $localize`:CSV note naming a control's indicator; NAME is Size or Wealth@@links.panel.csv.control:Control ${name}:name:: ${c.indicator.datasetId}:dataset:/${c.indicator.indicatorId}:indicator: (${c.indicator.period}:period:)`;
      }),
      ...traits,
      ...creditLines(credits(parts, this.appName)),
    ];
    downloadCsv(`links-${level.level}.csv`, header, rows, notes);
  }

  /** The fixed caveat above the list and in the download. */
  protected caveat(): string {
    return $localize`:Caveat above the links list and in its download@@links.panel.caveat:These are associations across places, not causes, and they say nothing about individuals. A link between places can differ inside each region; the chips show what the size and wealth controls and the parent places say.`;
  }
}
