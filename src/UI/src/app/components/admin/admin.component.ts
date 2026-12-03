import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { CatalogStore } from '../../services/catalog-store.service';
import { LocatrixDataSource } from '../../services/data-source.service';
import { BuildStepResult, IssueSeverity } from '../../interfaces/build-report';
import { IconComponent } from '../icon/icon.component';
import { NewTabLinkComponent } from '../new-tab-link/new-tab-link.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { formatDate, formatNumber, formatTime } from '../../utils/format';
import { valueOf } from '../../utils/resource-value';

function toggled(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(set);
  if (!next.delete(id)) {
    next.add(id);
  }
  return next;
}

const SEVERITY_ORDER: Record<IssueSeverity, number> = { error: 0, warning: 1, info: 2 };

/**
 * Data operations (read-only in Milestone 1): the last pipeline build report and the source/licence register.
 * Triggering imports needs the Milestone 2 API with authentication (ADR-0001).
 */
@Component({
  selector: 'lx-admin-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NewTabLinkComponent,
    MatButton,
    IconComponent,
    PageHeaderComponent,
    StatusTagComponent,
    ViewStateComponent,
  ],
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
})
export class AdminComponent {
  protected readonly catalog = inject(CatalogStore);
  private readonly dataSource = inject(LocatrixDataSource);

  protected readonly report = rxResource({ stream: () => this.dataSource.buildReport() });
  protected readonly reportValue = computed(() => valueOf(this.report));
  protected readonly steps = computed(() => this.reportValue()?.steps ?? []);
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly showInfo = signal<ReadonlySet<string>>(new Set());

  protected readonly statusCounts = computed(() =>
    this.countBy(this.steps().map((s) => s.status)).map(([status, count]) => ({ status, count })),
  );
  protected readonly severityCounts = computed(() =>
    this.countBy(this.steps().flatMap((s) => s.issues.map((i) => i.severity)))
      .sort(([a], [b]) => SEVERITY_ORDER[a as IssueSeverity] - SEVERITY_ORDER[b as IssueSeverity])
      .map(([severity, count]) => ({ severity, count })),
  );

  protected toggle(id: string): void {
    this.expanded.update((set) => toggled(set, id));
  }

  protected issueSummary(step: BuildStepResult): string {
    return this.countBy(step.issues.map((i) => i.severity))
      .sort(([a], [b]) => SEVERITY_ORDER[a as IssueSeverity] - SEVERITY_ORDER[b as IssueSeverity])
      .map(([severity, count]) => `${count} ${severity}${count === 1 ? '' : 's'}`)
      .join(', ');
  }

  /** Warnings and errors always; info messages (often one per source file) only on request. */
  protected visibleIssues(step: BuildStepResult) {
    const all = this.showInfo().has(step.id);
    return step.issues
      .filter((i) => all || i.severity !== 'info')
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  }

  protected infoCount(step: BuildStepResult): number {
    return step.issues.filter((i) => i.severity === 'info').length;
  }

  protected toggleInfo(id: string): void {
    this.showInfo.update((set) => toggled(set, id));
  }

  protected number(value: number): string {
    return formatNumber(value);
  }

  protected duration(ms: number): string {
    return ms < 1000 ? `${ms} ms` : `${formatNumber(ms / 1000, 1)} s`;
  }

  protected dateTime(iso: string): string {
    return `${formatDate(iso)} ${formatTime(iso)}`;
  }

  private countBy(values: readonly string[]): [string, number][] {
    const counts = new Map<string, number>();
    for (const v of values) {
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return [...counts];
  }
}
