import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Router,
  RouterLink,
} from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { indicatorKey } from '../../../interfaces/catalog';
import { ClusterIndicator } from '../../../interfaces/clusters';
import { GeoLevel } from '../../../interfaces/geography';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { indicatorIcon } from '../../../shared/indicators/topic-icons';
import { isSensitive } from '../../../shared/indicators/indicator-traits';
import { AppLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { plainClick } from '../examples-fold.directive';
import { ClusterListEntry, filterClusterList } from './clusters-model';

/** Entries a page shows before "Show more". */
const PAGE = 20;

interface ListRow {
  readonly key: string;
  readonly name: string;
  readonly dataset: string;
  readonly period: string;
  readonly icon: ReturnType<typeof categoryIcon>;
  readonly moransI: string;
  readonly z: string;
  readonly p: string;
  readonly n: string;
  readonly sensitive: boolean;
  readonly active: boolean;
  readonly link: AppLink;
}

/**
 * "Most alike neighbours" (ADR-0086): the build's global Moran's I of every tested indicator at the level, most alike
 * first (by z), as the file lists them, with a search and category chips. Each row opens the tab on its indicator and
 * period (a link, so it can be opened in a new tab). Only computed numbers: no sentence says what a value means.
 */
@Component({
  selector: 'lx-clusters-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [IconComponent, MatButton, MatFormFieldModule, MatInputModule, RouterLink],
  templateUrl: './clusters-list.component.html',
  styleUrl: './clusters-list.component.scss',
  host: { '(click)': 'onClick($event)' },
})
export class ClustersListComponent {
  private readonly catalog = inject(CatalogStore);

  /** The build's entries of the level. */
  readonly indicators = input.required<readonly ClusterIndicator[]>();
  readonly level = input.required<GeoLevel>();
  /** The indicator on screen (its row is marked). */
  readonly activeKey = input<string | null>(null);

  /** A row was opened here, not in a new tab: what it changes is above the list. */
  readonly opened = output<void>();

  protected readonly query = signal('');
  protected readonly chosen = signal<readonly string[]>([]);

  private readonly entries = computed<readonly ClusterListEntry[]>(() =>
    this.indicators().flatMap((entry) => {
      const option = this.catalog.indicatorOption({
        datasetId: entry.datasetId,
        indicatorId: entry.indicatorId,
      });
      // An entry the catalog does not have (an older file) is left out.
      return option
        ? [
            {
              entry,
              key: option.key,
              name: option.indicator.name,
              dataset: option.dataset.title,
              category: option.dataset.category ?? null,
            },
          ]
        : [];
    }),
  );
  /** Categories of the listed datasets, by name, with their icons. */
  protected readonly categories = computed(() =>
    [...new Set(this.entries().flatMap((e) => (e.category ? [e.category] : [])))]
      .map((id) => ({ id, name: this.catalog.categoryName(id), icon: categoryIcon(id) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
  private readonly filtered = computed(() =>
    filterClusterList(this.entries(), { query: this.query(), categories: this.chosen() }),
  );
  private readonly shown = linkedSignal<unknown, number>({
    source: () => [this.query(), this.chosen(), this.indicators()],
    computation: () => PAGE,
  });
  protected readonly rows = computed<readonly ListRow[]>(() =>
    this.filtered()
      .slice(0, this.shown())
      .map((e) => this.row(e)),
  );
  protected readonly filteredCount = computed(() => this.filtered().length);
  protected readonly hasMore = computed(() => this.filtered().length > this.shown());
  protected readonly counts = computed(
    () =>
      $localize`:Counts line of the list of most alike neighbours; numbers of the build@@clusters.list.counts:${formatNumber(this.entries().length)}:tested: indicators tested · ${formatNumber(this.filteredCount())}:shown: shown`,
  );

  /** On the way up from the row's link, so the router has already heard it. */
  protected onClick(event: MouseEvent): void {
    if ((event.target as Element | null)?.closest?.('a.open') && plainClick(event)) {
      this.opened.emit();
    }
  }

  protected setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected toggleCategory(id: string): void {
    this.chosen.update((current) =>
      current.includes(id) ? current.filter((c) => c !== id) : [...current, id],
    );
  }

  protected selected(id: string): boolean {
    return this.chosen().includes(id);
  }

  protected showMore(): void {
    this.shown.update((n) => n + PAGE);
  }

  private row(e: ClusterListEntry): ListRow {
    const option = this.catalog.indicatorOption({
      datasetId: e.entry.datasetId,
      indicatorId: e.entry.indicatorId,
    });
    return {
      key: e.key,
      name: e.name,
      dataset: e.dataset,
      period: formatPeriod(e.entry.period),
      icon: indicatorIcon(e.entry.indicatorId, e.category, e.entry.datasetId),
      moransI: formatNumber(e.entry.moransI, 2),
      z: formatNumber(e.entry.zScore, 1),
      p: pText(e.entry.pValue),
      n: formatNumber(e.entry.n),
      sensitive: isSensitive(option?.indicator),
      active: e.key === this.activeKey(),
      link: {
        commands: ['/analytics'],
        queryParams: {
          tab: 'clusters',
          clind: indicatorKey({ datasetId: e.entry.datasetId, indicatorId: e.entry.indicatorId }),
          cllevel: this.level(),
          clperiod: e.entry.period,
        },
      },
    };
  }
}

/** Waits for the navigation under way, if any, however it ends. */
export async function navigationDone(router: Router): Promise<void> {
  if (router.currentNavigation()) {
    const ends = [NavigationEnd, NavigationCancel, NavigationError, NavigationSkipped];
    await firstValueFrom(router.events.pipe(filter((e) => ends.some((end) => e instanceof end))));
  }
}

/** A p-value as shown: "< 0.0001" below the file's four decimals, else up to four decimals. */
export function pText(p: number): string {
  return p < 0.0001 ? `< ${formatNumber(0.0001, 4)}` : formatNumber(p, p < 0.01 ? 4 : 3);
}
