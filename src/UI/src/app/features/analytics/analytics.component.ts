import { FORM_FIELD_DEFAULTS } from '../../core/config/form-field-defaults';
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
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { tabEnterClass, tabTravel } from './compare/compare-motion';
import { MatTabGroup, MatTabsModule } from '@angular/material/tabs';
import { bringStartIntoView, TOP_BAR } from '../../shared/ui/tab-bar/tab-start';
import { TabInViewDirective } from '../../shared/ui/tab-in-view/tab-in-view.directive';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { ContentStore } from '../../core/stores/content-store.service';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { valueOf } from '../../core/stores/resource-value';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { CopyLinkComponent } from '../../shared/ui/copy-link/copy-link.component';
import { SaveViewComponent } from '../../shared/ui/save-view/save-view.component';
import { leavingPage } from '../../shared/url/leaving-page';
import { LinkNoticeComponent } from '../../shared/ui/link-notice/link-notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { ComparePanelComponent } from './compare/compare-panel.component';
import { TimeChartsComponent } from './compare/time-charts.component';
import { CorrelationPanelComponent } from './correlation/correlation-panel.component';
import { GroupsPanelComponent } from './groups/groups-panel.component';
import { distanceOffer } from './distance/distance-offer';
import { DistancePanelComponent } from './distance/distance-panel.component';
import { DistanceUrlState, parseDistance } from './distance-url-state';
import { LinksPanelComponent } from './links/links-panel.component';
import { GapsPanelComponent } from './gaps/gaps-panel.component';
import { GapsUrlState, parseGaps } from './gaps-url-state';
import { ClustersPanelComponent } from './clusters/clusters-panel.component';
import { StandoutsPanelComponent } from './standouts/standouts-panel.component';
import { RelationsPanelComponent } from './relations/relations-panel.component';
import { parseRelations, RelationsUrlState } from './relations-url-state';
import { ClustersUrlState, parseClusters } from './clusters-url-state';
import { StandoutsUrlState, parseStandouts } from './standouts-url-state';
import { GroupsUrlState, parseGroups } from './groups-url-state';
import { LinksUrlState, parseLinks } from './links-url-state';
import { MatrixPanelComponent } from './correlation/matrix/matrix-panel.component';
import { MatrixViewSwitchComponent } from './correlation/matrix/matrix-view-switch.component';
import { MATRIX_VIEW, MatrixUrlState, parseMatrix } from './correlation/matrix/matrix-url-state';
import {
  AnalyticsQuery,
  AnalyticsTab,
  ANALYTICS_TABS,
  CompareUrlState,
  CorrelationView,
  DEFAULT_TAB,
  isCurrent,
  PanelUrlReport,
  parseCompare,
  parseCorrelation,
  parseTab,
  toQueryParams,
} from './analytics-url-state';

const TAB_LABELS: Record<AnalyticsTab, string> = {
  compare: $localize`:Analytics tab with the time comparison of places@@data.analytics.tabCompare:Over time`,
  correlation: $localize`:Analytics tab with the two-indicator scatter@@data.analytics.tabCorrelation2d:Correlation (2D)`,
  correlation3d: $localize`:Analytics tab with the three-indicator scatter@@data.analytics.tabCorrelation3d:Correlation (3D)`,
  groups: $localize`:Analytics tab that splits the places into groups (region, size, mayor's party) and compares one indicator across them@@analyticsTabs.analytics.tabGroups:Groups`,
  distance: $localize`:Analytics tab on one indicator by the distance from the nearest large city (ADR-0146)@@distance.analytics.tabDistance:Distance`,
  links: $localize`:Analytics tab listing the strongest links between indicators found in the data@@analyticsTabs.analytics.tabLinks:Links found`,
  gaps: $localize`:Analytics tab on how far apart places are on one indicator over time (Gini, top and bottom fifths, catching up)@@gaps.analytics.tabGaps:Gaps`,
  clusters: $localize`:Analytics tab on whether neighbouring places are alike on one indicator (Moran's I, local clusters; ADR-0086)@@clusters.analytics.tabClusters:Clusters`,
  relations: $localize`:Analytics tab that sets any indicator against every other one, or an outcome against several at once (ADR-0090)@@relations.analytics.tabRelations:Relations`,
  standouts: $localize`:Analytics tab on the places far from what their size and wealth predict on one indicator (ADR-0087)@@standouts.analytics.tabStandouts:Stand-outs`,
};

/** The build looks for twins only at a level of at least this many places (ai_docs/pipeline/twins.md). */
const MIN_TWIN_PLACES = 10;

/** "“map” is not a tab of this page; showing Compare over time." */
function tabNotice(requested: string, shown: string): string {
  return $localize`:Analytics link notice; the tab of the link does not exist. shown is the tab label shown instead@@data.analytics.unknownTab:“${requested}:requested:” is not a tab of this page; showing ${shown}:shown:.`;
}

/**
 * Analytics workspace: time comparison across places and cross-indicator correlation, of two indicators (2D) or three
 * (3D, ADR-0028; the two correlation tabs share X, Y and the level). All state is in the URL
 * (utils/analytics-url-state.ts): the page reads the query parameters, each panel resolves its own against the
 * data and reports back, and the page rewrites the URL in place (no new history entry).
 */
@Component({
  selector: 'lx-analytics-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // For the compare and standouts panels, which draw form fields and are used only here.
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    TabInViewDirective,
    CopyLinkComponent,
    SaveViewComponent,
    MatTabsModule,
    IconComponent,
    LinkNoticeComponent,
    PageHeaderComponent,
    ComparePanelComponent,
    TimeChartsComponent,
    CorrelationPanelComponent,
    GroupsPanelComponent,
    DistancePanelComponent,
    LinksPanelComponent,
    MatrixPanelComponent,
    MatrixViewSwitchComponent,
    GapsPanelComponent,
    ClustersPanelComponent,
    StandoutsPanelComponent,
    RelationsPanelComponent,
    NgTemplateOutlet,
    RouterLink,
    ViewStateComponent,
  ],
  templateUrl: './analytics.component.html',
  styleUrl: './analytics.component.scss',
})
export class AnalyticsComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly leaving = leavingPage();
  private readonly geography = inject(GeographyStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);

  /** Query params (router input binding), see utils/analytics-url-state.ts. */
  readonly tab = input<string>();
  readonly indicator = input<string>();
  readonly places = input<string>();
  readonly others = input<string>();
  readonly x = input<string>();
  readonly xperiod = input<string>();
  readonly y = input<string>();
  readonly yperiod = input<string>();
  readonly level = input<string>();
  readonly cplace = input<string>();
  readonly z = input<string>();
  readonly zperiod = input<string>();
  readonly xfrom = input<string>();
  readonly yfrom = input<string>();
  readonly zfrom = input<string>();
  readonly lag = input<string>();
  readonly logx = input<string>();
  readonly logy = input<string>();
  readonly logz = input<string>();
  readonly size = input<string>();
  /** A computed axis (ADR-0092; `correlation-panel`). */
  readonly xop = input<string>();
  readonly xwith = input<string>();
  readonly xwithperiod = input<string>();
  readonly yop = input<string>();
  readonly ywith = input<string>();
  readonly ywithperiod = input<string>();
  readonly zop = input<string>();
  readonly zwith = input<string>();
  readonly zwithperiod = input<string>();
  // Wave 19: the Groups and Links tabs' keys (utils/groups-url-state.ts, utils/links-url-state.ts).
  readonly gind = input<string>();
  readonly gperiod = input<string>();
  readonly glevel = input<string>();
  readonly gby = input<string>();
  readonly gbyperiod = input<string>();
  readonly gvalues = input<string>();
  readonly gwithin = input<string>();
  readonly gmatch = input<string>();
  // The Distance tab's keys (distance-url-state.ts, ADR-0146).
  readonly diind = input<string>();
  readonly diperiod = input<string>();
  readonly difrom = input<string>();
  readonly dishow = input<string>();
  readonly dicity = input<string>();
  readonly ditowns = input<string>();
  readonly llevel = input<string>();
  readonly lcat = input<string>();
  readonly lsurvive = input<string>();
  readonly lwithin = input<string>();
  readonly lchange = input<string>();
  readonly lsort = input<string>();
  // Wave 20b: the correlation matrix's keys (correlation/matrix/matrix-url-state.ts).
  readonly cview = input<string>();
  readonly mcat = input<string>();
  readonly mind = input<string>();
  readonly mlevel = input<string>();
  readonly mperiod = input<string>();
  // Wave 20b: the Gaps tab's keys (gaps-url-state.ts).
  readonly gapind = input<string>();
  readonly gaplevel = input<string>();
  readonly gapmeasure = input<string>();
  readonly gapperiod = input<string>();
  readonly gapcatch = input<string>();
  readonly gapfrom = input<string>();
  readonly gapchange = input<string>();
  readonly gapw = input<string>();
  readonly gtheme = input<string>();
  // Analytics wave 2026-12-11c: the Clusters (ADR-0086) and Stand-outs (ADR-0087) tabs' keys.
  readonly clind = input<string>();
  readonly cllevel = input<string>();
  readonly clperiod = input<string>();
  readonly clp = input<string>();
  readonly soind = input<string>();
  readonly solevel = input<string>();
  readonly soperiod = input<string>();
  readonly sodir = input<string>();
  readonly soplace = input<string>();
  // Relations wave 2026-12-17: the Relations tab's keys (relations-url-state.ts, ADR-0090).
  readonly rmode = input<string>();
  readonly rlevel = input<string>();
  readonly rind = input<string>();
  readonly rcat = input<string>();
  readonly rgrade = input<string>();
  readonly rsort = input<string>();
  readonly ry = input<string>();
  readonly rx = input<string>();
  readonly rwithin = input<string>();
  readonly rctl = input<string>();

  private readonly requestedTab = computed(() => parseTab(this.tab()));
  /** Whether the country publishes the distances; while that is not known yet, only a link that asks for them has the tab. */
  protected readonly hasDistance = computed(() => {
    const offer = distanceOffer(this.content, this.catalog);
    return offer === undefined ? this.requestedTab() === 'distance' : offer !== null;
  });
  private readonly tabs = computed(() =>
    ANALYTICS_TABS.filter((t) => t !== 'distance' || this.hasDistance()),
  );
  /** The link's tab when the page has it (a computed: a tab that joins the others later does not undo the reader's choice). */
  private readonly linkedTab = computed(() => {
    const tab = this.requestedTab();
    return tab && this.tabs().includes(tab) ? tab : null;
  });
  protected readonly activeTab = linkedSignal<AnalyticsTab>(() => this.linkedTab() ?? DEFAULT_TAB);
  protected readonly tabIndex = computed(() => this.tabs().indexOf(this.activeTab()));

  /** Latest report of each panel; only the visible panel's is used, and only while it is current. */
  private readonly compareReport = signal<PanelUrlReport<CompareUrlState> | null>(null);
  private readonly correlationReport = signal<PanelUrlReport<CorrelationView> | null>(null);
  private readonly correlation3dReport = signal<PanelUrlReport<CorrelationView> | null>(null);
  private readonly groupsReport = signal<PanelUrlReport<GroupsUrlState> | null>(null);
  private readonly distanceReport = signal<PanelUrlReport<DistanceUrlState> | null>(null);
  private readonly linksReport = signal<PanelUrlReport<LinksUrlState> | null>(null);
  private readonly matrixReport = signal<PanelUrlReport<MatrixUrlState> | null>(null);

  /** Whether the Correlation (2D) tab shows the matrix instead of the two-indicator chart. */
  protected readonly matrixOn = computed(() => this.cview() === MATRIX_VIEW);
  private readonly gapsReport = signal<PanelUrlReport<GapsUrlState> | null>(null);
  private readonly clustersReport = signal<PanelUrlReport<ClustersUrlState> | null>(null);
  private readonly standoutsReport = signal<PanelUrlReport<StandoutsUrlState> | null>(null);
  private readonly relationsReport = signal<PanelUrlReport<RelationsUrlState> | null>(null);

  /** The first place compared, on the Compare tab only: the one the twins link is about (ADR-0066). */
  private readonly firstPlace = computed(() => {
    const id = this.activeTab() === 'compare' ? this.places()?.split(',')[0] : undefined;
    return id ? this.geography.entity(id) : undefined;
  });
  /** The twins of its level; a level of too few places (the country, the regions) has none and is not asked for. */
  private readonly twins = rxResource({
    params: () => {
      const level = this.firstPlace()?.level;
      const places = this.geography.entities().filter((e) => e.level === level).length;
      return level && places >= MIN_TWIN_PLACES ? level : undefined;
    },
    stream: ({ params }) => this.dataSource.twins(this.countryCode, params),
  });
  /** The place whose page has "Places that started alike", or null: no link where it would lead to nothing. */
  protected readonly twinsPlace = computed(() =>
    valueOf(this.twins) ? (this.firstPlace()?.id ?? null) : null,
  );

  /** Parts of the URL that could not be used, kept until dismissed. */
  protected readonly notices = signal<readonly string[]>([]);

  private readonly tabGroup = viewChild(MatTabGroup, { read: ElementRef<HTMLElement> });

  constructor() {
    this.showViewFromItsStart();
    effect(() => {
      const requested = this.tab();
      if (requested && !this.linkedTab()) {
        untracked(() => this.addNotices([tabNotice(requested, TAB_LABELS[this.activeTab()])]));
      }
    });

    effect(() => {
      const tab = this.activeTab();
      const query: AnalyticsQuery = {
        indicator: this.indicator(),
        places: this.places(),
        others: this.others(),
        x: this.x(),
        xperiod: this.xperiod(),
        y: this.y(),
        yperiod: this.yperiod(),
        level: this.level(),
        cplace: this.cplace(),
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
        xop: this.xop(),
        xwith: this.xwith(),
        xwithperiod: this.xwithperiod(),
        yop: this.yop(),
        ywith: this.ywith(),
        ywithperiod: this.ywithperiod(),
        zop: this.zop(),
        zwith: this.zwith(),
        zwithperiod: this.zwithperiod(),
        gind: this.gind(),
        gperiod: this.gperiod(),
        glevel: this.glevel(),
        gby: this.gby(),
        gbyperiod: this.gbyperiod(),
        gvalues: this.gvalues(),
        gwithin: this.gwithin(),
        gmatch: this.gmatch(),
        diind: this.diind(),
        diperiod: this.diperiod(),
        difrom: this.difrom(),
        dishow: this.dishow(),
        dicity: this.dicity(),
        ditowns: this.ditowns(),
        llevel: this.llevel(),
        lcat: this.lcat(),
        lsurvive: this.lsurvive(),
        lwithin: this.lwithin(),
        lchange: this.lchange(),
        lsort: this.lsort(),
        cview: this.cview(),
        mcat: this.mcat(),
        mind: this.mind(),
        mlevel: this.mlevel(),
        mperiod: this.mperiod(),
        gapind: this.gapind(),
        gaplevel: this.gaplevel(),
        gapmeasure: this.gapmeasure(),
        gapperiod: this.gapperiod(),
        gapcatch: this.gapcatch(),
        gapfrom: this.gapfrom(),
        gapchange: this.gapchange(),
        gapw: this.gapw(),
        gtheme: this.gtheme(),
        clind: this.clind(),
        cllevel: this.cllevel(),
        clperiod: this.clperiod(),
        clp: this.clp(),
        soind: this.soind(),
        solevel: this.solevel(),
        soperiod: this.soperiod(),
        sodir: this.sodir(),
        soplace: this.soplace(),
        rmode: this.rmode(),
        rlevel: this.rlevel(),
        rind: this.rind(),
        rcat: this.rcat(),
        rgrade: this.rgrade(),
        rsort: this.rsort(),
        ry: this.ry(),
        rx: this.rx(),
        rwithin: this.rwithin(),
        rctl: this.rctl(),
      };
      // The visible panel's report must be resolved from the current parameters (after a navigation, wait for
      // the panel to resolve the new ones); the hidden panel's parameters pass through until it is shown.
      const reports = {
        compare: this.compareReport(),
        correlation: this.correlationReport(),
        correlation3d: this.correlation3dReport(),
        groups: this.groupsReport(),
        distance: this.distanceReport(),
        links: this.linksReport(),
        gaps: this.gapsReport(),
        clusters: this.clustersReport(),
        standouts: this.standoutsReport(),
        relations: this.relationsReport(),
      };
      const matrixShown = tab === 'correlation' && this.matrixOn();
      const report = matrixShown ? this.matrixReport() : reports[tab];
      if (!report || !isCurrent(report.query, query)) {
        return;
      }
      // A tab that resolves while the visitor goes Back or follows a link must not call them back here.
      if (this.leaving()) {
        return;
      }
      const compare = tab === 'compare' ? reports.compare!.state : parseCompare(query);
      const correlation =
        (tab === 'correlation' && !matrixShown) || tab === 'correlation3d'
          ? (report as PanelUrlReport<CorrelationView>).state
          : parseCorrelation(query);
      const groups = tab === 'groups' ? reports.groups!.state : parseGroups(query);
      const links = tab === 'links' ? reports.links!.state : parseLinks(query);
      const matrix = matrixShown ? this.matrixReport()!.state : parseMatrix(query);
      const gaps = tab === 'gaps' ? reports.gaps!.state : parseGaps(query);
      const clusters = tab === 'clusters' ? reports.clusters!.state : parseClusters(query);
      const standouts = tab === 'standouts' ? reports.standouts!.state : parseStandouts(query);
      const distance = tab === 'distance' ? reports.distance!.state : parseDistance(query);
      const relations = tab === 'relations' ? reports.relations!.state : parseRelations(query);
      untracked(() =>
        this.writeUrl(
          toQueryParams(
            tab,
            compare,
            correlation,
            groups,
            links,
            matrix,
            gaps,
            clusters,
            standouts,
            relations,
            distance,
          ),
        ),
      );
    });
  }

  /**
   * A link far down one tab that opens another (a Relations row's "Open in Correlation (2D)", a matrix cell's chart)
   * shows it from its tabs down: a change of query alone leaves the page where it was scrolled.
   */
  private showViewFromItsStart(): void {
    const injector = inject(Injector);
    let previous: string | null = null;
    effect(() => {
      const shown = `${this.activeTab()}/${this.matrixOn()}`;
      if (previous !== null && previous !== shown) {
        afterNextRender(
          () => {
            const tabs = untracked(this.tabGroup)?.nativeElement;
            if (tabs) {
              bringStartIntoView(tabs, TOP_BAR);
            }
          },
          { injector },
        );
      }
      previous = shown;
    });
  }

  protected tabLabel(tab: AnalyticsTab): string {
    return TAB_LABELS[tab];
  }

  /** Which way the content slides in: the way the tab was chosen from (none on the first show). */
  protected readonly enterClass = signal(tabEnterClass('none'));

  protected selectTab(index: number): void {
    this.enterClass.set(tabEnterClass(tabTravel(this.tabIndex(), index)));
    this.activeTab.set(this.tabs()[index] ?? DEFAULT_TAB);
  }

  protected onCompare(report: PanelUrlReport<CompareUrlState>): void {
    this.addNotices(report.notices);
    this.compareReport.set(report);
  }

  protected onCorrelation(report: PanelUrlReport<CorrelationView>): void {
    this.addNotices(report.notices);
    this.correlationReport.set(report);
  }

  protected onCorrelation3d(report: PanelUrlReport<CorrelationView>): void {
    this.addNotices(report.notices);
    this.correlation3dReport.set(report);
  }

  protected onGroups(report: PanelUrlReport<GroupsUrlState>): void {
    this.addNotices(report.notices);
    this.groupsReport.set(report);
  }

  protected onDistance(report: PanelUrlReport<DistanceUrlState>): void {
    this.addNotices(report.notices);
    this.distanceReport.set(report);
  }

  protected onMatrix(report: PanelUrlReport<MatrixUrlState>): void {
    this.addNotices(report.notices);
    this.matrixReport.set(report);
  }

  /** Switches the Correlation (2D) tab between the chart and the matrix; every other key stays. */
  protected setCorrelationView(matrix: boolean): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { cview: matrix ? MATRIX_VIEW : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onLinks(report: PanelUrlReport<LinksUrlState>): void {
    this.addNotices(report.notices);
    this.linksReport.set(report);
  }

  protected onGaps(report: PanelUrlReport<GapsUrlState>): void {
    this.addNotices(report.notices);
    this.gapsReport.set(report);
  }

  protected onClusters(report: PanelUrlReport<ClustersUrlState>): void {
    this.addNotices(report.notices);
    this.clustersReport.set(report);
  }

  protected onStandouts(report: PanelUrlReport<StandoutsUrlState>): void {
    this.addNotices(report.notices);
    this.standoutsReport.set(report);
  }

  protected onRelations(report: PanelUrlReport<RelationsUrlState>): void {
    this.addNotices(report.notices);
    this.relationsReport.set(report);
  }

  protected dismissNotices(): void {
    this.notices.set([]);
  }

  private addNotices(notices: readonly string[]): void {
    if (notices.length > 0) {
      this.notices.update((current) => [...new Set([...current, ...notices])]);
    }
  }

  private writeUrl(params: Params): void {
    const current = this.route.snapshot.queryParamMap;
    const changed =
      current.keys.some((key) => !(key in params)) ||
      Object.entries(params).some(([key, value]) => (current.get(key) ?? null) !== (value ?? null));
    if (changed) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: params,
        replaceUrl: true,
      });
    }
  }
}
