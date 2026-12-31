import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { firstValueFrom } from 'rxjs';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { FreshnessStore } from '../../../core/stores/freshness-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { countOf } from '../../../core/data/observation-table';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { NewTabLinkComponent } from '../../../shared/ui/new-tab-link/new-tab-link.component';
import { CopyLinkComponent } from '../../../shared/ui/copy-link/copy-link.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header/page-header.component';
import { StatusTagComponent } from '../../../shared/ui/status-tag/status-tag.component';
import { SourceLogoComponent } from '../../../shared/ui/source-logo/source-logo.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { TabBarComponent } from '../../../shared/ui/tab-bar/tab-bar.component';
import {
  CsvPart,
  CsvSize,
  CsvValue,
  csvParts,
  csvSize,
  downloadCsv,
  downloadText,
  partFilename,
  partNote,
  rowCount,
} from '../../../shared/export/export';
import { EXCEL_ROW_LIMIT } from '../../../shared/export/export.constants';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { DatasetInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import {
  creditLines,
  credits,
  datasetCredit,
  downloadCredits,
} from '../../../core/data/download-credits';
import { DataDisclaimerComponent } from '../../../shared/ui/data-disclaimer/data-disclaimer.component';
import { flagMeaning } from '../../../shared/analytics/flag-meaning';
import { valueFlag } from '../../../shared/analytics/flags';
import {
  formatDate,
  formatNumber,
  formatPeriod,
  formatUtcDate,
  unitLabel,
} from '../../../core/i18n/format';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { frequencyName, levelSegments, periodSpan, periodTicks } from '../dataset-strips';
import { versionDate } from '../../../core/stores/whats-new';
import { appLanguage, pluralCategory, SOURCE_LANGUAGE } from '../../../core/i18n/locale';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import {
  compareLink,
  connectedAnchor,
  exploreLink,
  flagAnchor,
  FLAGS_ANCHOR,
  godsEyeLink,
  indicatorAnchor,
  sourceLink,
} from '../../../shared/url/app-links';
import { IndicatorDescriptionComponent } from '../../../shared/indicators/indicator-description/indicator-description.component';
import { PageTabsService } from '../../../core/stores/page-tabs.service';
import {
  DatasetOverviewComponent,
  OverviewQuery,
} from '../dataset-overview/dataset-overview.component';
import { DatasetConnectedComponent } from './connected/dataset-connected.component';
import { followTabChanges, openTabOfFragment } from './dataset-tab-effects';
import {
  activeTab,
  datasetPageTabs,
  datasetTabs,
  DETAILS_TAB,
  INDICATORS_TAB,
  indicatorOfFragment,
  OVERVIEW_TAB,
  SOURCES_TAB,
} from './dataset-tabs';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { OnThisPageComponent } from '../../../shared/ui/on-this-page/on-this-page.component';

const CSV_HEADER = [
  'indicator',
  'geo_id',
  'geo_name',
  'geo_level',
  'period',
  'value',
  'unit',
  'flag',
  'flag_meaning',
] as const;

/**
 * Dataset detail: tabs named in the address (`?tab=`, UX wave 3, ADR-0079): an Overview first (map, spread, highest
 * and lowest, coverage, indicator cards), then the indicators table, the sources and licences, and the metadata with
 * the provenance. The header keeps the downloads on every tab.
 */
@Component({
  selector: 'lx-dataset-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OnThisPageComponent,
    ScrollHintDirective,
    NewTabLinkComponent,
    CopyLinkComponent,
    RouterLink,
    MatButton,
    MatTableModule,
    IconComponent,
    PageHeaderComponent,
    StatusTagComponent,
    ViewStateComponent,
    DataDisclaimerComponent,
    IndicatorDescriptionComponent,
    SourceChipComponent,
    TabBarComponent,
    DatasetConnectedComponent,
    DatasetOverviewComponent,
    SourceLogoComponent,
  ],
  templateUrl: './dataset-detail.component.html',
  styleUrl: './dataset-detail.component.scss',
})
export class DatasetDetailComponent {
  /** The catalog's tags are English words with no translation: the other languages' pages leave them out. */
  protected readonly showTags = appLanguage() === SOURCE_LANGUAGE;
  protected readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly freshness = inject(FreshnessStore);
  private readonly appName = inject(APP_CONFIG).appName;
  private readonly title = inject(Title);
  protected readonly notFoundTitle = $localize`:Title of a dataset's page for an id the catalog does not have@@datasets.datasetDetail.notFoundTitle:Dataset not found`;
  protected readonly excelRowLimit = inject(EXCEL_ROW_LIMIT);

  /** Route parameter (router input binding). */
  readonly id = input.required<string>();
  /** Query parameter `tab` (router input binding): the tab shown; none or an unknown one shows the Overview. */
  readonly tab = input<string>();
  /** Query parameters `indicator` and `level` (router input binding): what the Overview's map shows; none, its defaults. */
  readonly indicator = input<string>();
  readonly level = input<string>();

  /** The page's tabs (UX wave 3): Overview, Indicators, Sources and licences, Details and provenance. */
  protected readonly tabs = computed(() => datasetTabs());
  protected readonly active = computed(() => activeTab(this.tabs(), this.tab()));
  /** -1 when the tab shown is left of the one before, 1 when right: the side the new panel slides in from. */
  protected readonly direction = signal(0);
  protected readonly tabsLabel = $localize`:Accessible name of the tabs of a dataset's page@@datasetOverview.nav.label:Parts of this dataset’s page`;
  protected readonly overviewTab = OVERVIEW_TAB;
  protected readonly indicatorsTab = INDICATORS_TAB;
  protected readonly sourcesTab = SOURCES_TAB;
  protected readonly detailsTab = DETAILS_TAB;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fragment = toSignal(this.route.fragment);
  /** The indicator the address points at (`#indicator-<id>`, `#connected-<id>`), when the dataset has it. */
  protected readonly askedIndicator = computed(() => {
    const id = indicatorOfFragment(this.fragment());
    return this.dataset()?.indicators.some((i) => i.id === id) ? id : null;
  });
  /** The id of the connected data in the page: the asked indicator's, so a link to it is scrolled to. */
  protected readonly connectedAnchor = computed(() =>
    connectedAnchor(this.askedIndicator() ?? 'data'),
  );
  private readonly tabPanels = viewChild<ElementRef<HTMLElement>>('tabPanels');

  /** The date of the current version: when the published content last changed (ADR-0009 version). */
  protected readonly lastChanged = computed(() => {
    const date = versionDate(this.dataset()?.version);
    return date ? formatUtcDate(date) : null;
  });
  /** When `build --changed` last checked the dataset's sources (ADR-0034); null when never. */
  protected readonly lastChecked = computed(() => {
    const checked = this.freshness.lastChecked(this.id());
    return checked ? formatDate(checked) : null;
  });

  constructor() {
    // The build report (about 550 kB gzipped) only says when the sources were last checked, on the Details tab.
    effect(() => {
      if (this.active() === DETAILS_TAB) {
        untracked(() => this.freshness.loadChecks());
      }
    });
    this.catalog.loadDetails();
    // The tab, the history and a bookmark name the dataset.
    effect(() => {
      const name = this.dataset()?.title ?? (this.catalog.catalog() ? this.notFoundTitle : null);
      if (name) {
        this.title.setTitle(
          $localize`:Browser tab title of a dataset's page, e.g. Population · Clar@@datasets.datasetDetail.documentTitle:${name}:dataset: · ${this.appName}:app:`,
        );
      }
    });
    const fragment = openTabOfFragment(
      this.tab,
      this.active,
      computed(() => !!this.dataset()),
    );
    followTabChanges({
      active: this.active,
      tabs: this.tabs,
      panels: this.tabPanels,
      fragment,
      direction: this.direction,
    });
    // The search palette's "On this page" (ADR-0079).
    inject(PageTabsService).provide(
      computed(() =>
        datasetPageTabs(this.id(), this.tabs(), {
          indicator: this.indicator(),
          level: this.level(),
        }),
      ),
    );
  }

  /** Puts what the reader chose on the Overview in the address, so Back, a reload and a copied link keep it. */
  protected setView(query: Partial<OverviewQuery>): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: query,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected readonly dataset = computed(() => this.catalog.dataset(this.id()));
  /** The category (and its parent) the dataset sits in, for the breadcrumb: parent first. */
  protected readonly crumbs = computed(() => {
    const category = this.dataset()?.category;
    if (!category) {
      return [];
    }
    const info = this.catalog.categoryInfos().find((c) => c.id === category);
    const ids = info?.parent ? [info.parent, category] : [category];
    return ids.map((id) => ({ id, name: this.catalog.categoryName(id) }));
  });
  protected readonly sourceLink = sourceLink;
  protected readonly anchor = indicatorAnchor;
  protected exploreOf(indicatorId: string) {
    return exploreLink({ datasetId: this.id(), indicatorId });
  }
  protected godsEyeOf(indicatorId: string) {
    return godsEyeLink({ datasetId: this.id(), indicatorId });
  }
  protected compareOf(indicatorId: string) {
    return compareLink({ datasetId: this.id(), indicatorId });
  }
  protected exploreLabel(indicator: string): string {
    return $localize`:Accessible name of the link that shows an indicator on the Explore map, starting with its visible word@@datasetsUx.detail.exploreLabel:Explore ${indicator}:indicator:`;
  }
  protected godsEyeLabel(indicator: string): string {
    return $localize`:Accessible name of the link that shows an indicator in God's Eye@@datasetsUx.detail.godsEyeLabel:God's Eye ${indicator}:indicator:`;
  }
  protected compareLabel(indicator: string): string {
    return $localize`:Accessible name of the link that compares an indicator across places@@datasetsUx.detail.compareLabel:${indicator}:indicator: over time`;
  }
  protected aboutSourceLabel(source: string): string {
    return $localize`:Accessible name of the link to a source's entry on the About page@@datasetsUx.detail.aboutSourceLabel:About this source: ${source}:source:`;
  }

  protected readonly sources = computed(() =>
    this.catalog.sources(this.dataset()?.sourceIds ?? []),
  );
  protected readonly firstIndicator = computed(() => {
    const d = this.dataset();
    // Only offer the map when the dataset has a level that the map can draw.
    return d && d.geoLevels.some((l) => this.catalog.country()?.boundaries[l])
      ? d.indicators[0]?.id
      : undefined;
  });
  /** What the downloads must say about their sources and licences: what the Sources and licences card shows. */
  private readonly credits = computed(() => {
    const d = this.dataset();
    return d
      ? credits(
          [
            datasetCredit(d, this.sources(), {
              appName: this.appName,
              levelName: (l: GeoLevel) => this.levelList([l]),
            }),
          ],
          this.appName,
        )
      : null;
  });
  protected readonly indicatorColumns = ['name', 'unit', 'aggregation', 'derived', 'map'];
  protected readonly categoryIcon = categoryIcon;
  protected readonly ticks = computed(() => periodTicks(this.dataset()?.periods ?? []));
  protected readonly segments = computed(() =>
    levelSegments(this.catalog.country()?.levels ?? [], this.dataset()?.geoLevels ?? []),
  );
  protected readonly levelNames = computed(() => this.levelList(this.dataset()?.geoLevels ?? []));

  /** The dataset's notes and source URLs: in the catalog's details, loaded with the page (ADR-0044). */
  private readonly details = computed(() => this.catalog.datasetDetails(this.id()));
  protected readonly notes = computed(() => this.details()?.notes ?? []);
  protected readonly sourceUrls = computed(() => this.details()?.sourceUrls ?? []);
  protected readonly showAllUrls = linkedSignal({ source: this.id, computation: () => false });
  protected readonly visibleUrls = computed(() => {
    const urls = this.sourceUrls();
    return this.showAllUrls() ? urls : urls.slice(0, 5);
  });

  /**
   * When the whole CSV has more rows than Excel opens (the catalog's observation count + header + notes), the page
   * says so next to the button and offers Excel-sized parts that each carry the notes (ADR-0025 amendment).
   */
  protected readonly excelPlan = computed(() => {
    const d = this.dataset();
    const credited = this.credits();
    if (!d || !credited) {
      return null;
    }
    const notes = creditLines(credited).length;
    const size = csvSize(d.observationCount, notes, this.excelRowLimit);
    return size.fitsExcel
      ? null
      : { size, parts: csvParts(d.observationCount, notes, this.excelRowLimit) };
  });

  // The downloads of the dataset shown: another one's page starts afresh (`stillShown`).
  protected readonly csvBusy = linkedSignal({ source: this.id, computation: () => false });
  protected readonly jsonBusy = linkedSignal({ source: this.id, computation: () => false });
  protected readonly csvError = linkedSignal<string, string | null>({
    source: this.id,
    computation: () => null,
  });
  /** Whether the page still shows the dataset a download began on; if not, its end says nothing here. */
  private stillShown(): () => boolean {
    const id = this.id();
    return () => this.id() === id;
  }

  /**
   * The observations as one JSON file, as published or, for a dataset published per year, joined from its yearly
   * files (ADR-0009, 2026-12-03 amendment), so a download never gives only the list of parts. Its sources, licences
   * and disclaimer are top-level members before the rows: the file's own (ADR-0025, 2026-12-04 amendment), or the
   * app's in the page's language (`downloadCredits`).
   */
  protected async downloadJson(): Promise<void> {
    const d = this.dataset();
    const credited = this.credits();
    if (!d || !credited) {
      return;
    }
    const shown = this.stillShown();
    this.jsonBusy.set(true);
    this.csvError.set(null);
    try {
      const index = await firstValueFrom(this.observations.index(d.id));
      const { datasetId, version, columns, rows } = index.artifact;
      const file = {
        datasetId,
        version,
        title: d.title,
        ...downloadCredits(index.artifact, credited),
        columns,
        rows,
      };
      downloadText(`${d.id}-${d.version}.json`, JSON.stringify(file), 'application/json');
    } catch {
      if (shown()) {
        this.csvError.set(
          $localize`:Error when the JSON download failed to load the data@@datasets.datasetDetail.jsonError:The values could not be loaded, so the JSON was not created.`,
        );
      }
    } finally {
      if (shown()) {
        this.jsonBusy.set(false);
      }
    }
  }

  /**
   * CSV in long format with entity names and units, then the sources, licences and disclaimer as note rows. Always the
   * whole table in one file (pandas and R read it all); `excelPlan` warns when Excel cannot.
   */
  protected async downloadCsv(): Promise<void> {
    await this.writeCsv((d, index, notes) => {
      downloadCsv(csvName(d), CSV_HEADER, this.csvRows(d, index), notes, { split: false });
    });
  }

  /** One Excel-sized part of the CSV, with the part's note and all the credits (`csvParts`). */
  protected async downloadCsvPart(planned: CsvPart): Promise<void> {
    await this.writeCsv((d, index, notes) => {
      const rows = countOf(index.artifact);
      const p = csvParts(rows, notes.length, this.excelRowLimit)[planned.part - 1];
      if (!p || p.parts !== planned.parts) {
        // The catalog's count planned other parts than the loaded rows give: say so instead of a wrong file.
        throw new Error(
          $localize`:Error when the loaded rows differ from the catalog's count; LOADED is a count of rows, e.g. "1,048,700 rows"@@datasets.datasetDetail.partsMismatch:The dataset has ${rowCount(rows)}:loaded:, not the ${formatNumber(planned.total)}:listed: the catalog lists, so the parts no longer match. Download the whole CSV or the JSON instead.`,
        );
      }
      downloadCsv(
        partFilename(csvName(d), p),
        CSV_HEADER,
        this.csvRows(d, index, p.from, p.to),
        [partNote(p, this.excelRowLimit), ...notes],
        { split: false },
      );
    });
  }

  /** Loads the values and hands them to `write` with the dataset asked for: the page may show another one by then. */
  private async writeCsv(
    write: (d: DatasetInfo, index: ObservationIndex, notes: readonly string[]) => void,
  ): Promise<void> {
    const credited = this.credits();
    const d = this.dataset();
    if (!d || !credited) {
      return;
    }
    const shown = this.stillShown();
    this.csvBusy.set(true);
    this.csvError.set(null);
    let index: ObservationIndex;
    try {
      index = await firstValueFrom(this.observations.index(d.id));
    } catch {
      if (shown()) {
        this.csvError.set(
          $localize`:Error when the CSV download failed to load the data@@datasets.datasetDetail.csvLoadError:The values could not be loaded, so the CSV was not created.`,
        );
        this.csvBusy.set(false);
      }
      return;
    }
    try {
      write(d, index, creditLines(credited));
    } catch (e) {
      if (shown()) {
        this.csvError.set(
          e instanceof Error
            ? e.message
            : $localize`:Error when the CSV could not be written@@datasets.datasetDetail.csvError:The CSV could not be created.`,
        );
      }
    } finally {
      if (shown()) {
        this.csvBusy.set(false);
      }
    }
  }

  protected readonly flagsAnchor = FLAGS_ANCHOR;
  protected readonly flagAnchor = flagAnchor;
  protected readonly flagMeaning = flagMeaning;

  private csvRows(d: DatasetInfo, index: ObservationIndex, from = 0, to?: number): CsvValue[][] {
    const indicators = new Map(d.indicators.map((i) => [i.id, i] as const));
    return index.artifact.rows.slice(from, to).map(([indicator, geo, period, value, code]) => {
      const entity = this.geography.entity(geo);
      const flag = valueFlag(d, code);
      return [
        indicator,
        geo,
        entity?.name ?? '',
        entity?.level ?? '',
        period,
        value,
        indicators.get(indicator)?.unit ?? '',
        flag?.code ?? '',
        flag?.described ? flag.label : '',
      ];
    });
  }

  /** The warning next to the CSV button when Excel cannot open the whole file (`excelPlan`). */
  protected excelWarning(size: CsvSize): string {
    return $localize`:Warning next to the CSV button; ROWS and LIMIT are counts of rows, e.g. "1,048,576 rows"@@datasets.datasetDetail.excelWarning:The CSV has ${rowCount(size.rows)}:rows: with its header and notes. Excel opens at most ${rowCount(size.limit)}:limit: and drops the rest without saying so: part of the data and the sources, licences and disclaimer at the end. Pandas and R read the whole file; the JSON has the credits at the top.`;
  }

  /** What the part buttons offer: "For Excel, download it in 2 parts…" (plural forms of the language). */
  protected excelParts(parts: number): string {
    const n = formatNumber(parts);
    switch (pluralCategory(parts)) {
      case 'one':
        return $localize`:Before the buttons of a split CSV, plural form "one" (unused in practice)@@datasets.datasetDetail.excelPartsOne:For Excel, download it in ${n}:count: part; it has the header and all the notes.`;
      case 'few':
        return $localize`:Before the buttons of a split CSV, plural form "few" (Romanian 2–19; unused in English)@@datasets.datasetDetail.excelPartsFew:For Excel, download it in ${n}:count: parts; each has the header and all the notes.`;
      default:
        return $localize`:Before the buttons of a split CSV, plural form "other" (English 2+; Romanian 20+, with "de")@@datasets.datasetDetail.excelPartsOther:For Excel, download it in ${n}:count: parts; each has the header and all the notes.`;
    }
  }

  /** Accessible name of a part's button: "CSV part 1 of 2, rows 1 to 1,048,000". */
  protected partLabel(p: CsvPart): string {
    return $localize`:Accessible name of the button that downloads one part of a split CSV@@datasets.datasetDetail.partLabel:CSV part ${formatNumber(p.part)}:part: of ${formatNumber(p.parts)}:parts:, rows ${formatNumber(p.from + 1)}:from: to ${formatNumber(p.to)}:to:`;
  }

  /** Accessible name of an indicator's map link: "Map Population". */
  protected mapLabel(indicator: string): string {
    return $localize`:Accessible name of the link that shows an indicator on the Explore map@@datasets.datasetDetail.mapLabel:Map ${indicator}:indicator:`;
  }

  protected levelList(levels: readonly string[]): string {
    const names = new Map(
      (this.catalog.country()?.levels ?? []).map((l) => [l.id as string, l.name] as const),
    );
    return levels.map((l) => names.get(l) ?? l).join(', ');
  }

  protected readonly periodSpan = periodSpan;
  protected readonly frequency = frequencyName;

  protected period(p: string | undefined): string {
    return formatPeriod(p);
  }

  protected number(value: number): string {
    return formatNumber(value);
  }

  protected date(iso: string): string {
    return formatDate(iso);
  }

  protected unit(u: string): string {
    return unitLabel(u);
  }
}

function csvName(d: DatasetInfo): string {
  return `${d.id}-${d.version}.csv`;
}
