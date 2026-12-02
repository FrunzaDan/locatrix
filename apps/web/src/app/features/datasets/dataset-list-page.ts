import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { CatalogStore } from '../../data-access/catalog-store';
import { Icon } from '../../shared/ui/icon';
import { PageHeader } from '../../shared/ui/page-header';
import { StatusTag } from '../../shared/ui/status-tag';
import { ViewState } from '../../shared/ui/view-state';
import { formatDate, formatNumber, formatPeriod } from '../../shared/util/format';

/** Dataset catalog: searchable, filterable list of published datasets. */
@Component({
  selector: 'lx-dataset-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatFormFieldModule,
    MatInput,
    MatSelectModule,
    Icon,
    PageHeader,
    StatusTag,
    ViewState,
  ],
  template: `
    <lx-page-header
      eyebrow="Catalog"
      title="Datasets"
      subtitle="Every dataset published by the Locatrix data pipeline, with its source, licence, coverage and freshness."
    />

    <section class="filters" aria-label="Filters">
      <mat-form-field class="search">
        <mat-label>Search datasets, indicators, tags</mat-label>
        <lx-icon name="search" matPrefix class="prefix" />
        <input
          matInput
          type="search"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
      </mat-form-field>
      <mat-form-field>
        <mat-label>Category</mat-label>
        <mat-select [value]="category()" (valueChange)="category.set($event)">
          <mat-option [value]="null">All categories</mat-option>
          @for (c of catalog.categories(); track c) {
            <mat-option [value]="c">{{ c }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      <span class="lx-muted count"
        >{{ filtered().length }} of {{ catalog.datasets().length }} datasets</span
      >
    </section>

    @if (catalog.error()) {
      <lx-view-state kind="error" message="The dataset catalog could not be loaded." />
    } @else if (catalog.isLoading()) {
      <lx-view-state kind="loading" message="Loading catalog…" />
    } @else if (filtered().length === 0) {
      <lx-view-state kind="empty" message="No datasets match your search." />
    } @else {
      <div class="grid">
        @for (d of filtered(); track d.id) {
          <a class="card lx-card" [routerLink]="['/datasets', d.id]">
            <div class="top">
              <span class="category">{{ d.category }}</span>
              <lx-status-tag [status]="d.status" />
            </div>
            <h2>{{ d.title }}</h2>
            <p class="lx-muted description">{{ d.description }}</p>
            <dl>
              <div>
                <dt>Coverage</dt>
                <dd>{{ periodRange(d.periods) }}</dd>
              </div>
              <div>
                <dt>Levels</dt>
                <dd>{{ levelNames(d.geoLevels) }}</dd>
              </div>
              <div>
                <dt>Indicators</dt>
                <dd>{{ d.indicators.length }}</dd>
              </div>
              <div>
                <dt>Observations</dt>
                <dd class="lx-num">{{ number(d.observationCount) }}</dd>
              </div>
            </dl>
            <div class="footer lx-muted">
              <span>{{ sourceNames(d.sourceIds) }}</span>
              <span>Retrieved {{ date(d.provenance.retrievedAt) }}</span>
            </div>
          </a>
        }
      </div>
    }
  `,
  styles: `
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-bottom: 20px;
    }
    .filters .search {
      flex: 1 1 320px;
      max-width: 480px;
    }
    .prefix {
      margin: 0 4px 0 12px;
      color: var(--lx-text-secondary);
    }
    .count {
      margin-left: auto;
      font-size: 13px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
      gap: 16px;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      color: inherit;
      text-decoration: none;
      transition:
        border-color 0.15s,
        box-shadow 0.15s;
    }
    .card:hover,
    .card:focus-visible {
      border-color: var(--lx-accent);
      box-shadow: 0 4px 16px rgba(79, 70, 229, 0.08);
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .category {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-weight: 600;
      color: var(--lx-accent);
    }
    h2 {
      margin: 0;
      font-size: 17px;
    }
    .description {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    dl {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 16px;
      margin: 8px 0;
    }
    dt {
      font-size: 11px;
      color: var(--lx-text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    dd {
      margin: 0;
      font-size: 14px;
      font-weight: 500;
    }
    .footer {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      margin-top: auto;
      padding-top: 8px;
      border-top: 1px solid var(--lx-border);
    }
  `,
})
export class DatasetListPage {
  protected readonly catalog = inject(CatalogStore);

  protected readonly query = signal('');
  protected readonly category = signal<string | null>(null);

  protected readonly filtered = computed(() => {
    const terms = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const category = this.category();
    return this.catalog.datasets().filter((d) => {
      if (category && d.category !== category) {
        return false;
      }
      const haystack = [
        d.title,
        d.description,
        d.category,
        ...d.tags,
        ...d.indicators.map((i) => i.name),
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  });

  private readonly levelNamesById = computed(
    () =>
      new Map((this.catalog.country()?.levels ?? []).map((l) => [l.id as string, l.name] as const)),
  );

  protected levelNames(levels: readonly string[]): string {
    return levels.map((l) => this.levelNamesById().get(l) ?? l).join(', ');
  }

  protected sourceNames(ids: readonly string[]): string {
    return this.catalog
      .sources(ids)
      .map((s) => s.publisher)
      .join(', ');
  }

  protected periodRange(periods: readonly string[]): string {
    return periods.length === 0
      ? '–'
      : `${formatPeriod(periods[0])} – ${formatPeriod(periods.at(-1))}`;
  }

  protected number(value: number): string {
    return formatNumber(value);
  }

  protected date(iso: string): string {
    return formatDate(iso);
  }
}
