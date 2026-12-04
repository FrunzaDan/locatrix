import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { IconComponent } from '../icon/icon.component';
import { CopyLinkComponent } from '../copy-link/copy-link.component';
import { LinkNoticeComponent } from '../link-notice/link-notice.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { ComparePanelComponent } from '../compare-panel/compare-panel.component';
import { CorrelationPanelComponent } from '../correlation-panel/correlation-panel.component';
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
} from '../../utils/analytics-url-state';

const TAB_LABELS: Record<AnalyticsTab, string> = {
  compare: $localize`:Analytics tab with the time comparison of places@@data.analytics.tabCompare:Compare over time`,
  correlation: $localize`:Analytics tab with the two-indicator scatter@@data.analytics.tabCorrelation2d:Correlation (2D)`,
  correlation3d: $localize`:Analytics tab with the three-indicator scatter@@data.analytics.tabCorrelation3d:Correlation (3D)`,
};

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
  imports: [
    CopyLinkComponent,
    MatTabsModule,
    IconComponent,
    LinkNoticeComponent,
    PageHeaderComponent,
    ComparePanelComponent,
    CorrelationPanelComponent,
  ],
  templateUrl: './analytics.component.html',
  styleUrl: './analytics.component.scss',
})
export class AnalyticsComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Query params (router input binding), see utils/analytics-url-state.ts. */
  readonly tab = input<string>();
  readonly indicator = input<string>();
  readonly places = input<string>();
  readonly x = input<string>();
  readonly xperiod = input<string>();
  readonly y = input<string>();
  readonly yperiod = input<string>();
  readonly level = input<string>();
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

  protected readonly activeTab = linkedSignal<AnalyticsTab>(
    () => parseTab(this.tab()) ?? DEFAULT_TAB,
  );
  protected readonly tabIndex = computed(() => ANALYTICS_TABS.indexOf(this.activeTab()));

  /** Latest report of each panel; only the visible panel's is used, and only while it is current. */
  private readonly compareReport = signal<PanelUrlReport<CompareUrlState> | null>(null);
  private readonly correlationReport = signal<PanelUrlReport<CorrelationView> | null>(null);
  private readonly correlation3dReport = signal<PanelUrlReport<CorrelationView> | null>(null);

  /** Parts of the URL that could not be used, kept until dismissed. */
  protected readonly notices = signal<readonly string[]>([]);

  constructor() {
    effect(() => {
      const requested = this.tab();
      if (requested && !parseTab(requested)) {
        untracked(() => this.addNotices([tabNotice(requested, TAB_LABELS[this.activeTab()])]));
      }
    });

    effect(() => {
      const tab = this.activeTab();
      const query: AnalyticsQuery = {
        indicator: this.indicator(),
        places: this.places(),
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
      // The visible panel's report must be resolved from the current parameters (after a navigation, wait for
      // the panel to resolve the new ones); the hidden panel's parameters pass through until it is shown.
      const report =
        tab === 'compare'
          ? this.compareReport()
          : tab === 'correlation'
            ? this.correlationReport()
            : this.correlation3dReport();
      if (!report || !isCurrent(report.query, query)) {
        return;
      }
      const compare = tab === 'compare' ? this.compareReport()!.state : parseCompare(query);
      const correlation =
        tab === 'compare'
          ? parseCorrelation(query)
          : (report as PanelUrlReport<CorrelationView>).state;
      untracked(() => this.writeUrl(toQueryParams(tab, compare, correlation)));
    });
  }

  protected tabLabel(tab: AnalyticsTab): string {
    return TAB_LABELS[tab];
  }

  protected selectTab(index: number): void {
    this.activeTab.set(ANALYTICS_TABS[index] ?? DEFAULT_TAB);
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
