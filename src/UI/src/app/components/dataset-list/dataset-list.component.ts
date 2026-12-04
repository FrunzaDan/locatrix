import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { CatalogStore } from '../../services/catalog-store.service';
import { FreshnessStore } from '../../services/freshness-store.service';
import { IconComponent } from '../icon/icon.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { DataDisclaimerComponent } from '../data-disclaimer/data-disclaimer.component';
import { formatDate, formatNumber, formatPeriod, formatUtcDate } from '../../utils/format';
import { versionDate } from '../../utils/whats-new';

/** Dataset catalog: searchable, filterable list of published datasets. */
@Component({
  selector: 'lx-dataset-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatFormFieldModule,
    MatInput,
    MatSelectModule,
    IconComponent,
    PageHeaderComponent,
    StatusTagComponent,
    ViewStateComponent,
    DataDisclaimerComponent,
  ],
  templateUrl: './dataset-list.component.html',
  styleUrl: './dataset-list.component.scss',
})
export class DatasetListComponent {
  protected readonly catalog = inject(CatalogStore);
  private readonly freshness = inject(FreshnessStore);

  constructor() {
    this.freshness.loadChecks();
  }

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

  /** The date of the dataset's current version: when its content last changed (ADR-0009 version). */
  protected lastChanged(version: string): string | null {
    const date = versionDate(version);
    return date ? formatUtcDate(date) : null;
  }

  /** When `build --changed` last checked the dataset's sources (ADR-0034); null when never. */
  protected lastChecked(datasetId: string): string | null {
    const checked = this.freshness.lastChecked(datasetId);
    return checked ? formatDate(checked) : null;
  }
}
