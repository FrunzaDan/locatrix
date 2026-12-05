import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { CatalogStore } from '../../services/catalog-store.service';
import { FreshnessStore } from '../../services/freshness-store.service';
import { IconComponent } from '../icon/icon.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { DataDisclaimerComponent } from '../data-disclaimer/data-disclaimer.component';
import { formatDate, formatNumber, formatPeriod, formatUtcDate } from '../../utils/format';
import { versionDate } from '../../utils/whats-new';
import {
  KindFilter,
  includesModelled,
  kindFilterLabel,
  matchesKind,
  parseKindFilter,
} from '../../utils/indicator-kind';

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
  private readonly router = inject(Router);

  /** `?category=<id>` (the dashboard's category tiles link here); an id the catalog does not list shows them all. */
  readonly category = input<string | undefined>();
  /** `?kind=observed|modelled` (ADR-0041); absent or anything else: every dataset. */
  readonly kind = input<string | undefined>();

  constructor() {
    this.freshness.loadChecks();
  }

  protected readonly query = signal('');
  /** The category filtered on: the link's while it names a catalog category, then the one picked. */
  protected readonly chosenCategory = linkedSignal<string | null>(() => {
    return this.catalog.resolveCategory(this.category());
  });

  protected chooseCategory(category: string | null): void {
    this.chosenCategory.set(category);
    void this.router.navigate([], {
      queryParams: { category },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** The kind filter is offered only when the catalog holds a modelled indicator (ADR-0041). */
  protected readonly hasModelled = computed(() =>
    includesModelled(this.catalog.datasets().flatMap((d) => d.indicators)),
  );
  protected readonly kindOptions: readonly { value: KindFilter; label: string }[] = (
    ['observed', 'modelled'] as const
  ).map((value) => ({ value, label: kindFilterLabel(value) }));
  /** The kind filtered on: the link's, then the one picked; none while the catalog has no modelled indicator. */
  protected readonly chosenKind = linkedSignal<KindFilter | null>(() =>
    this.hasModelled() ? parseKindFilter(this.kind()) : null,
  );

  protected chooseKind(kind: KindFilter | null): void {
    this.chosenKind.set(kind);
    void this.router.navigate([], {
      queryParams: { kind },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected readonly filtered = computed(() => {
    const terms = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const category = this.chosenCategory();
    const scope = category ? this.catalog.categoryScope(category) : null;
    const kind = this.chosenKind();
    return this.catalog.datasets().filter((d) => {
      if ((scope && !scope.includes(d.category)) || !matchesKind(d, kind)) {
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
