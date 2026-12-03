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
  CorrelationUrlState,
  DEFAULT_TAB,
  isCurrent,
  PanelUrlReport,
  parseCompare,
  parseCorrelation,
  parseTab,
  toQueryParams,
} from '../../utils/analytics-url-state';

const TAB_LABELS: Record<AnalyticsTab, string> = {
  compare: 'Compare over time',
  correlation: 'Correlation',
};

/**
 * Analytics workspace: time comparison across places and cross-indicator correlation. All state is in the URL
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

  protected readonly activeTab = linkedSignal<AnalyticsTab>(
    () => parseTab(this.tab()) ?? DEFAULT_TAB,
  );
  protected readonly tabIndex = computed(() => ANALYTICS_TABS.indexOf(this.activeTab()));

  /** Latest report of each panel; only the visible panel's is used, and only while it is current. */
  private readonly compareReport = signal<PanelUrlReport<CompareUrlState> | null>(null);
  private readonly correlationReport = signal<PanelUrlReport<CorrelationUrlState> | null>(null);

  /** Parts of the URL that could not be used, kept until dismissed. */
  protected readonly notices = signal<readonly string[]>([]);

  constructor() {
    effect(() => {
      const requested = this.tab();
      if (requested && !parseTab(requested)) {
        untracked(() =>
          this.addNotices([
            `“${requested}” is not a tab of this page; showing ${TAB_LABELS[this.activeTab()]}.`,
          ]),
        );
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
      };
      // The visible panel's report must be resolved from the current parameters (after a navigation, wait for
      // the panel to resolve the new ones); the hidden panel's parameters pass through until it is shown.
      const report = tab === 'compare' ? this.compareReport() : this.correlationReport();
      if (!report || !isCurrent(report.query, query)) {
        return;
      }
      const compare = tab === 'compare' ? this.compareReport()!.state : parseCompare(query);
      const correlation =
        tab === 'correlation' ? this.correlationReport()!.state : parseCorrelation(query);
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

  protected onCorrelation(report: PanelUrlReport<CorrelationUrlState>): void {
    this.addNotices(report.notices);
    this.correlationReport.set(report);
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
