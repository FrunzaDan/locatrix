import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { BuildIssue, BuildReport, BuildStepResult } from '../../interfaces/build-report';
import { RouterLink } from '@angular/router';
import { SourceChipComponent } from '../../shared/ui/source-chip/source-chip.component';
import { sourceLink, datasetLink } from '../../shared/url/app-links';
import { navIcon } from '../../core/config/nav-items.constants';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { NewTabLinkComponent } from '../../shared/ui/new-tab-link/new-tab-link.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { StatusTagComponent } from '../../shared/ui/status-tag/status-tag.component';
import { IconGallerySectionComponent } from './icon-gallery/icon-gallery-section.component';
import { TwoSourceChecksComponent } from './two-source-checks/two-source-checks.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { formatDate, formatNumber, formatTime } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';
import { valueOf } from '../../core/stores/resource-value';
import { ScrollHintDirective } from '../../shared/ui/scroll-hint/scroll-hint.directive';
import {
  checkedIssues,
  issueGroups,
  issueTotal,
  SEVERITIES,
  severityCounts,
  stepIssuesUrl,
} from './step-issues';

/** A step's issues as the expanded row shows them: listed in the report, or loaded from the step's own file. */
export type StepIssues =
  | { readonly state: 'loading' }
  | { readonly state: 'error' }
  | { readonly state: 'ready'; readonly issues: readonly BuildIssue[] };

function toggled(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(set);
  if (!next.delete(id)) {
    next.add(id);
  }
  return next;
}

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
        ? $localize`:Count of a build step's informational messages, plural form "one"@@datasets.admin.infosOne:${n}:count: note`
        : form === 'few'
          ? $localize`:Count of a build step's informational messages, plural form "few" (Romanian 2–19; unused in English)@@datasets.admin.infosFew:${n}:count: notes`
          : $localize`:Count of a build step's informational messages, plural form "other" (Romanian 20+, with "de")@@datasets.admin.infosOther:${n}:count: notes`;
    default:
      return `${n} ${severity}`;
  }
}

/**
 * Data operations (read-only in Milestone 1): the last pipeline build report, the two-source checks (ADR-0042) and the
 * source/licence register, and the icon gallery (loaded when opened).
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
    IconGallerySectionComponent,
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
  private readonly destroyRef = inject(DestroyRef);

  protected readonly report = rxResource({ stream: () => this.dataSource.buildReport() });
  protected readonly reportValue = computed(() => valueOf(this.report));
  protected readonly steps = computed(() => this.reportValue()?.steps ?? []);
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  /** Groups whose open state differs from their default (see `groupOpen`). */
  private readonly flipped = signal<ReadonlySet<string>>(new Set());
  /**
   * The issues of steps with many, which the report keeps in a file per step (`issuesFile`), by step id: fetched when
   * the step is first opened.
   */
  private readonly loaded = signal<ReadonlyMap<string, StepIssues>>(new Map());

  protected readonly statusCounts = computed(() =>
    this.countBy(this.steps().map((s) => s.status)).map(([status, count]) => ({ status, count })),
  );
  protected readonly severityCounts = computed(() =>
    SEVERITIES.map((severity) => ({
      severity,
      count: this.steps().reduce((sum, s) => sum + (severityCounts(s).get(severity) ?? 0), 0),
    })).filter((s) => s.count > 0),
  );
  protected readonly issueTotal = issueTotal;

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

  protected toggle(step: BuildStepResult): void {
    this.expanded.update((set) => toggled(set, step.id));
    const report = this.reportValue();
    const state = this.loaded().get(step.id)?.state;
    if (
      !this.expanded().has(step.id) ||
      !report ||
      !step.issuesFile ||
      state === 'loading' ||
      state === 'ready'
    ) {
      return;
    }
    this.load(step, report);
  }

  /** The issues the expanded row of a step lists: the report's own, or those of the step's file once loaded. */
  protected issuesOf(step: BuildStepResult): StepIssues {
    return step.issuesFile
      ? (this.loaded().get(step.id) ?? { state: 'loading' })
      : { state: 'ready', issues: step.issues };
  }

  protected issueSummary(step: BuildStepResult): string {
    const counts = severityCounts(step);
    return SEVERITIES.filter((s) => counts.has(s))
      .map((severity) => severityCount(severity, counts.get(severity)!))
      .join(', ');
  }

  /** A step's issues grouped by severity (errors, warnings, info), each with its count. */
  protected groups(issues: readonly BuildIssue[]) {
    return issueGroups(issues).map((g) => ({
      ...g,
      count: g.issues.length,
      label: severityCount(g.severity, g.issues.length),
    }));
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

  /** Fetches a step's issues file; a failure (or a file of another build) shows an error in the row, and opening it again retries. */
  private load(step: BuildStepResult, report: BuildReport): void {
    const set = (state: StepIssues) =>
      this.loaded.update((map) => new Map(map).set(step.id, state));
    set({ state: 'loading' });
    this.dataSource
      .buildStepIssues(stepIssuesUrl(step, report)!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (file) => {
          try {
            set({ state: 'ready', issues: checkedIssues(step, report, file) });
          } catch {
            set({ state: 'error' });
          }
        },
        error: () => set({ state: 'error' }),
      });
  }

  private countBy(values: readonly string[]): [string, number][] {
    const counts = new Map<string, number>();
    for (const v of values) {
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return [...counts];
  }
}
