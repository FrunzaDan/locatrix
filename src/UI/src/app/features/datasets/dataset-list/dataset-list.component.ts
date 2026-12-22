import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { DatasetInfo } from '../../../interfaces/catalog';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { FreshnessStore } from '../../../core/stores/freshness-store.service';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header/page-header.component';
import { StatusTagComponent } from '../../../shared/ui/status-tag/status-tag.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { DataDisclaimerComponent } from '../../../shared/ui/data-disclaimer/data-disclaimer.component';
import { formatDate, formatNumber, formatPeriod, formatUtcDate } from '../../../core/i18n/format';
import { versionDate } from '../../../core/stores/whats-new';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { levelSegments } from '../dataset-strips';
import { navIcon } from '../../../core/config/nav-items.constants';
import { isRecentVersion } from '../dataset-freshness';
import { highlightSegments, HighlightSegment } from '../highlight';
import { fold } from '../../../core/i18n/text';
import { AppLink, datasetLink } from '../../../shared/url/app-links';
import {
  KindFilter,
  includesModelled,
  kindFilterLabel,
  matchesKind,
  parseKindFilter,
} from '../../../core/data/indicator-kind';
import { MorphLinkDirective } from '../../../shared/ui/view-transition/view-transition.directives';

/** Dataset catalog: searchable, filterable list of published datasets. */
@Component({
  selector: 'lx-dataset-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    MorphLinkDirective,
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
  /** `?level=<id>`, `?status=<status>`, `?q=<words>`: the other filters, kept in the address (UX wave). */
  readonly level = input<string | undefined>();
  readonly status = input<string | undefined>();
  readonly q = input<string | undefined>();

  constructor() {
    this.freshness.loadChecks();
  }

  /** The search words: the link's, then what is typed. */
  protected readonly query = linkedSignal(() => this.q() ?? '');

  protected search(value: string): void {
    this.query.set(value);
    this.setParam('q', value.trim() === '' ? null : value);
  }

  private setParam(name: string, value: string | null): void {
    void this.router.navigate([], {
      queryParams: { [name]: value },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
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

  /** The levels the catalog's datasets cover, in the country's order (the level filter's chips). */
  protected readonly levelOptions = computed(() => {
    const used = new Set(this.catalog.datasets().flatMap((d) => d.geoLevels as readonly string[]));
    return (this.catalog.country()?.levels ?? [])
      .filter((l) => used.has(l.id))
      .map((l) => ({ id: l.id as string, name: l.name }));
  });
  /** The level filtered on: the link's while it names a covered level, then the one picked. */
  protected readonly chosenLevel = linkedSignal<string | null>(() => {
    const id = this.level();
    return id && this.levelOptions().some((l) => l.id === id) ? id : null;
  });
  /** The statuses in the catalog (published, partial, stale), in this order. */
  protected readonly statusOptions = computed(() => {
    const present = new Set(this.catalog.datasets().map((d) => d.status as string));
    return ['published', 'partial', 'stale'].filter((s) => present.has(s));
  });
  protected readonly chosenStatus = linkedSignal<string | null>(() => {
    const id = this.status();
    return id && this.statusOptions().includes(id) ? id : null;
  });
  /** The top-level categories, the category chips. */
  protected readonly categoryChips = computed(() =>
    this.catalog.categoryOptions().filter((o) => o.depth === 0),
  );

  protected toggleCategory(id: string): void {
    // A parent's chip also stands for its children; a child picked in the select is cleared by the chip.
    this.chooseCategory(this.chosenCategory() === id ? null : id);
  }

  protected toggleLevel(id: string): void {
    const next = this.chosenLevel() === id ? null : id;
    this.chosenLevel.set(next);
    this.setParam('level', next);
  }

  protected toggleStatus(id: string): void {
    const next = this.chosenStatus() === id ? null : id;
    this.chosenStatus.set(next);
    this.setParam('status', next);
  }

  /** True while any filter or search word narrows the list. */
  protected readonly isFiltered = computed(
    () =>
      this.query().trim() !== '' ||
      !!this.chosenCategory() ||
      !!this.chosenLevel() ||
      !!this.chosenStatus() ||
      !!this.chosenKind(),
  );

  private readonly searchField = viewChild.required<ElementRef<HTMLInputElement>>('searchField');

  /** Shows every dataset again; the button goes away, so the focus goes to the search field. */
  protected clearFilters(): void {
    this.searchField().nativeElement.focus({ preventScroll: true });
    this.query.set('');
    this.chosenCategory.set(null);
    this.chosenLevel.set(null);
    this.chosenStatus.set(null);
    this.chosenKind.set(null);
    void this.router.navigate([], {
      queryParams: { q: null, category: null, level: null, status: null, kind: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** The search words, folded (case and diacritics ignored: "somaj" and "şomaj" find "Șomajul"). */
  protected readonly terms = computed(() => fold(this.query().trim()).split(/\s+/).filter(Boolean));

  /** Datasets that match every filter except the facet named (so a chip's count shows what picking it would give). */
  private matching(skip: 'category' | 'level' | 'status' | null): readonly DatasetInfo[] {
    const terms = this.terms();
    const category = skip === 'category' ? null : this.chosenCategory();
    const scope = category ? this.catalog.categoryScope(category) : null;
    const level = skip === 'level' ? null : this.chosenLevel();
    const status = skip === 'status' ? null : this.chosenStatus();
    const kind = this.chosenKind();
    return this.catalog.datasets().filter((d) => {
      if (
        (scope && !scope.includes(d.category)) ||
        (level && !(d.geoLevels as readonly string[]).includes(level)) ||
        (status && d.status !== status) ||
        !matchesKind(d, kind)
      ) {
        return false;
      }
      const haystack = [
        d.title,
        d.description,
        d.category,
        ...d.tags,
        ...d.indicators.map((i) => i.name),
      ].join(' ');
      const folded = fold(haystack);
      return terms.every((t) => folded.includes(t));
    });
  }

  protected readonly filtered = computed(() => this.matching(null));
  protected readonly categoryCounts = computed(() => {
    const rest = this.matching('category');
    return new Map(
      this.categoryChips().map((c) => {
        const scope = this.catalog.categoryScope(c.id);
        return [c.id, rest.filter((d) => scope.includes(d.category)).length] as const;
      }),
    );
  });
  protected readonly levelCounts = computed(() => {
    const rest = this.matching('level');
    return new Map(
      this.levelOptions().map(
        (l) =>
          [
            l.id,
            rest.filter((d) => (d.geoLevels as readonly string[]).includes(l.id)).length,
          ] as const,
      ),
    );
  });
  protected readonly statusCounts = computed(() => {
    const rest = this.matching('status');
    return new Map(
      this.statusOptions().map((s) => [s, rest.filter((d) => d.status === s).length] as const),
    );
  });

  protected highlight(text: string): HighlightSegment[] {
    return highlightSegments(text, this.terms());
  }

  protected link(datasetId: string): AppLink {
    return datasetLink(datasetId);
  }

  private readonly levelNamesById = computed(
    () =>
      new Map((this.catalog.country()?.levels ?? []).map((l) => [l.id as string, l.name] as const)),
  );

  protected levelNames(levels: readonly string[]): string {
    return levels.map((l) => this.levelNamesById().get(l) ?? l).join(', ');
  }

  protected sourceNames(ids: readonly string[]): string {
    // Several sources of one publisher name it once.
    return [...new Set(this.catalog.sources(ids).map((s) => s.publisher))].join(', ');
  }

  protected periodRange(periods: readonly string[]): string {
    return periods.length === 0
      ? '–'
      : `${formatPeriod(periods[0])} – ${formatPeriod(periods.at(-1))}`;
  }

  protected readonly categoryIcon = categoryIcon;
  protected readonly headerIcon = navIcon('/datasets');

  /** The country's levels with the ones a dataset covers marked (the catalog's own `geoLevels`). */
  protected segments(levels: readonly string[]) {
    return levelSegments(this.catalog.country()?.levels ?? [], levels);
  }

  /** Changes with the chips and selects (not with each typed letter): the grid is drawn again, so cards fade in. */
  protected readonly filterKey = computed(
    () =>
      `${this.chosenCategory()}|${this.chosenLevel()}|${this.chosenStatus()}|${this.chosenKind()}`,
  );

  /** A quiet dot on datasets whose version is recent (ux2 F); the words say it too. */
  protected isFresh(version: string): boolean {
    return isRecentVersion(version, new Date());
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
