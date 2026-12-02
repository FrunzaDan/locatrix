import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { CatalogStore } from '../../data-access/catalog-store';
import { LocatrixDataSource } from '../../data-access/data-source';
import { BuildStepResult, IssueSeverity } from '../../domain/models/build-report';
import { Icon } from '../../shared/ui/icon';
import { PageHeader } from '../../shared/ui/page-header';
import { StatusTag } from '../../shared/ui/status-tag';
import { ViewState } from '../../shared/ui/view-state';
import { formatDate, formatNumber } from '../../shared/util/format';
import { valueOf } from '../../data-access/resource-value';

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
  imports: [MatButton, Icon, PageHeader, StatusTag, ViewState],
  template: `
    <lx-page-header
      eyebrow="Data operations"
      title="Pipeline and sources"
      subtitle="Result of the last data pipeline build and the licence of every source. Read-only: imports run from the command line in Milestone 1."
    />

    <section class="lx-card">
      <div class="section-head">
        <h2>Last build</h2>
        @if (reportValue(); as r) {
          <span class="lx-muted">Generated {{ dateTime(r.generatedAt) }}</span>
        }
      </div>
      @if (report.error()) {
        <lx-view-state
          kind="error"
          message="build-report.json could not be loaded. Run the pipeline to generate it."
        />
      } @else if (report.isLoading()) {
        <lx-view-state kind="loading" message="Loading build report…" />
      } @else {
        <div class="summary">
          @for (s of statusCounts(); track s.status) {
            <span class="count"><lx-status-tag [status]="s.status" /> × {{ s.count }}</span>
          }
          @for (s of severityCounts(); track s.severity) {
            <span class="count"><lx-status-tag [status]="s.severity" /> × {{ s.count }}</span>
          }
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">Kind</th>
                <th scope="col">Status</th>
                <th scope="col" class="num">Rows read</th>
                <th scope="col" class="num">Rows published</th>
                <th scope="col" class="num">Duration</th>
                <th scope="col">Issues</th>
              </tr>
            </thead>
            <tbody>
              @for (step of steps(); track step.id) {
                <tr>
                  <th scope="row">
                    <code>{{ step.id }}</code>
                  </th>
                  <td>{{ step.kind }}</td>
                  <td><lx-status-tag [status]="step.status" /></td>
                  <td class="num lx-num">{{ number(step.rowsRead) }}</td>
                  <td class="num lx-num">{{ number(step.rowsPublished) }}</td>
                  <td class="num lx-num">{{ duration(step.durationMs) }}</td>
                  <td>
                    @if (step.issues.length) {
                      <button
                        matButton
                        type="button"
                        (click)="toggle(step.id)"
                        [attr.aria-expanded]="expanded().has(step.id)"
                      >
                        <lx-icon
                          [name]="expanded().has(step.id) ? 'expand_more' : 'chevron_right'"
                          matButtonIcon
                        />
                        {{ issueSummary(step) }}
                      </button>
                    } @else {
                      <span class="lx-muted">None</span>
                    }
                  </td>
                </tr>
                @if (expanded().has(step.id)) {
                  <tr class="issues-row">
                    <td colspan="7">
                      <ul class="issues">
                        @for (issue of visibleIssues(step); track $index) {
                          <li>
                            <lx-status-tag [status]="issue.severity" />
                            <code>{{ issue.code }}</code>
                            <span>{{ issue.message }}</span>
                            @if (issue.context) {
                              <span class="context">{{ issue.context }}</span>
                            }
                          </li>
                        }
                      </ul>
                      @if (infoCount(step) > 0) {
                        <button matButton type="button" class="more" (click)="toggleInfo(step.id)">
                          {{ showInfo().has(step.id) ? 'Hide' : 'Show' }} {{ infoCount(step) }} info
                          message{{ infoCount(step) === 1 ? '' : 's' }}
                        </button>
                      }
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      }
    </section>

    <section class="lx-card">
      <h2>Sources and licences</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col">Publisher</th>
              <th scope="col">Licence</th>
              <th scope="col">Commercial use</th>
              <th scope="col">Required attribution</th>
            </tr>
          </thead>
          <tbody>
            @for (s of catalog.catalog()?.sources ?? []; track s.id) {
              <tr>
                <th scope="row">
                  <a [href]="s.url" target="_blank" rel="noopener">{{ s.name }}</a>
                </th>
                <td>{{ s.publisher }}</td>
                <td>
                  <a [href]="s.licence.url" target="_blank" rel="noopener">{{ s.licence.name }}</a>
                </td>
                <td><lx-status-tag [status]="s.licence.commercialUse" /></td>
                <td class="attribution">{{ s.attribution }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    h2 {
      margin: 0 0 12px;
      font-size: 16px;
    }
    .section-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
    }
    .summary {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      margin-bottom: 12px;
      font-size: 13px;
    }
    .count {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      border-collapse: collapse;
      width: 100%;
      font-size: 13px;
    }
    th,
    td {
      padding: 8px 10px;
      border-bottom: 1px solid var(--lx-border);
      text-align: left;
      vertical-align: middle;
    }
    thead th {
      font-weight: 600;
      color: var(--lx-text-secondary);
      font-size: 12px;
    }
    tbody th {
      font-weight: 500;
    }
    .num {
      text-align: right;
    }
    .issues-row td {
      background: var(--lx-bg);
    }
    .issues {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .issues li {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 10px;
      align-items: center;
    }
    .more {
      margin-top: 8px;
    }
    .context {
      flex-basis: 100%;
      font-size: 12px;
      color: var(--lx-text-secondary);
      word-break: break-all;
    }
    .attribution {
      font-size: 12px;
    }
  `,
})
export class AdminPage {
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
    return `${formatDate(iso)} ${new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  }

  private countBy(values: readonly string[]): [string, number][] {
    const counts = new Map<string, number>();
    for (const v of values) {
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return [...counts];
  }
}
