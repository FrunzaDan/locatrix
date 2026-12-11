import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { BuildStepResult, IssueSeverity } from '../../interfaces/build-report';
import { RouterLink } from '@angular/router';
import { SourceChipComponent } from '../../shared/ui/source-chip/source-chip.component';
import { sourceLink, datasetLink } from '../../shared/url/app-links';
import { navIcon } from '../../core/config/nav-items.constants';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { NewTabLinkComponent } from '../../shared/ui/new-tab-link/new-tab-link.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { StatusTagComponent } from '../../shared/ui/status-tag/status-tag.component';
import { TwoSourceChecksComponent } from './two-source-checks/two-source-checks.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { formatDate, formatNumber, formatTime } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';
import { valueOf } from '../../core/stores/resource-value';
import { ScrollHintDirective } from '../../shared/ui/scroll-hint/scroll-hint.directive';

function toggled(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(set);
  if (!next.delete(id)) {
    next.add(id);
  }
  return next;
}

const SEVERITY_ORDER: Record<IssueSeverity, number> = { error: 0, warning: 1, info: 2 };

/**
 * "2 errors", "1 warning": a count of a build step's issues of one severity in the plural form of the language
 * (`pluralCategory`; Romanian one / few / other, the last with "de").
 */
function severityCount(severity: string, count: number): string {
  const n = formatNumber(count);
  const form = pluralCategory(count);
  switch (severity) {
    case 'error':
      return form === 'one'
        ? $localize`:Count of a build step's errors, plural form "one"@@datasets.admin.errorsOne:${n}:count: error`
        : form === 'few'
          ? $localize`:Count of a build step's errors, plural form "few" (Romanian 2–19; unused in English)@@datasets.admin.errorsFew:${n}:count: errors`
          : $localize`:Count of a build step's errors, plural form "other" (Romanian 20+, with "de")@@datasets.admin.errorsOther:${n}:count: errors`;
    case 'warning':
      return form === 'one'
        ? $localize`:Count of a build step's warnings, plural form "one"@@datasets.admin.warningsOne:${n}:count: warning`
        : form === 'few'
          ? $localize`:Count of a build step's warnings, plural form "few" (Romanian 2–19; unused in English)@@datasets.admin.warningsFew:${n}:count: warnings`
          : $localize`:Count of a build step's warnings, plural form "other" (Romanian 20+, with "de")@@datasets.admin.warningsOther:${n}:count: warnings`;
    case 'info':
      return form === 'one'
        ? $localize`:Count of a build step's informational messages, plural form "one"@@datasets.admin.infosOne:${n}:count: info`
        : form === 'few'
          ? $localize`:Count of a build step's informational messages, plural form "few" (Romanian 2–19; unused in English)@@datasets.admin.infosFew:${n}:count: infos`
          : $localize`:Count of a build step's informational messages, plural form "other" (Romanian 20+, with "de")@@datasets.admin.infosOther:${n}:count: infos`;
    default:
      return `${n} ${severity}`;
  }
}

/**
 * Data operations (read-only in Milestone 1): the last pipeline build report, the two-source checks (ADR-0042) and the
 * source/licence register.
 * Triggering imports needs the Milestone 2 API with authentication (ADR-0001).
 */
@Component({
  selector: 'lx-admin-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollHintDirective,
    NewTabLinkComponent,
    MatButton,
    IconComponent,
    RouterLink,
    SourceChipComponent,
    PageHeaderComponent,
    StatusTagComponent,
    TwoSourceChecksComponent,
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
  /** Groups whose open state differs from their default (see `groupOpen`). */
  private readonly flipped = signal<ReadonlySet<string>>(new Set());

  protected readonly statusCounts = computed(() =>
    this.countBy(this.steps().map((s) => s.status)).map(([status, count]) => ({ status, count })),
  );
  protected readonly severityCounts = computed(() =>
    this.countBy(this.steps().flatMap((s) => s.issues.map((i) => i.severity)))
      .sort(([a], [b]) => SEVERITY_ORDER[a as IssueSeverity] - SEVERITY_ORDER[b as IssueSeverity])
      .map(([severity, count]) => ({ severity, count })),
  );

  protected readonly sourceLink = sourceLink;
  protected readonly headerIcon = navIcon('/admin');

  /** The dataset page of a dataset step (a map layer's step has none here). */
  protected datasetOf(step: BuildStepResult) {
    return step.kind === 'dataset' && this.catalog.dataset(step.id) ? datasetLink(step.id) : null;
  }

  /** The sources of a dataset step, for the chip beside its issues. */
  protected sourcesOf(step: BuildStepResult) {
    return step.kind === 'dataset'
      ? this.catalog.sources(this.catalog.dataset(step.id)?.sourceIds ?? [])
      : [];
  }

  protected aboutLabel(source: string): string {
    return $localize`:Accessible name of the link to a source's entry on the About page@@datasetsUx.admin.aboutLabel:About the source ${source}:source:`;
  }

  protected toggle(id: string): void {
    this.expanded.update((set) => toggled(set, id));
  }

  protected issueSummary(step: BuildStepResult): string {
    return this.countBy(step.issues.map((i) => i.severity))
      .sort(([a], [b]) => SEVERITY_ORDER[a as IssueSeverity] - SEVERITY_ORDER[b as IssueSeverity])
      .map(([severity, count]) => severityCount(severity, count))
      .join(', ');
  }

  /** A step's issues grouped by severity (errors, warnings, info), each with its count. */
  protected groups(step: BuildStepResult) {
    return (['error', 'warning', 'info'] as const)
      .map((severity) => {
        const issues = step.issues.filter((i) => i.severity === severity);
        return {
          severity,
          issues,
          count: issues.length,
          label: severityCount(severity, issues.length),
        };
      })
      .filter((g) => g.count > 0);
  }

  /** Errors and warnings start open; info messages (often one per source file) start folded. */
  protected groupOpen(step: BuildStepResult, severity: string): boolean {
    return (severity !== 'info') !== this.flipped().has(`${step.id}:${severity}`);
  }

  protected toggleGroup(step: BuildStepResult, severity: string): void {
    this.flipped.update((set) => toggled(set, `${step.id}:${severity}`));
  }

  protected number(value: number): string {
    return formatNumber(value);
  }

  protected duration(ms: number): string {
    return ms < 1000 ? `${formatNumber(ms)} ms` : `${formatNumber(ms / 1000, 1)} s`;
  }

  protected date(iso: string): string {
    return formatDate(iso);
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
