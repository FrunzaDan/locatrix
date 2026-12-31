import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { ActivatedRoute, NavigationEnd, Params, Router, RouterLink } from '@angular/router';
import { catchError, filter, firstValueFrom, forkJoin, of } from 'rxjs';
import { formatNumber } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';
import { lowerFirst } from '../../core/i18n/text';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { PlaceStore } from '../../core/stores/place-store.service';
import { valueOf } from '../../core/stores/resource-value';
import { parseIndicatorKey, SourceInfo } from '../../interfaces/catalog';
import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { ValueDetailsButtonComponent } from '../../shared/value-details/value-details-button.component';
import { PlacePreviewDirective } from '../../shared/place-preview/place-preview.directive';
import { CopyLinkComponent } from '../../shared/ui/copy-link/copy-link.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { focusIfLost } from '../../shared/ui/lost-focus';
import { LinkNoticeComponent } from '../../shared/ui/link-notice/link-notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { SourceChipComponent } from '../../shared/ui/source-chip/source-chip.component';
import { ValueFlagComponent } from '../../shared/ui/value-flag/value-flag.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { compareLink, datasetLink, placeLink } from '../../shared/url/app-links';
import { PlacePickerComponent } from '../../shared/geography/place-picker/place-picker.component';
import {
  CompareSelection,
  MAX_PLACES,
  readPlaces,
  withoutPlace,
  withPlace,
} from './compare-places';
import { compareCategories, CompareRow, RowNote } from './compare-rows';
import { CompareSimilarComponent } from './start/compare-similar.component';
import { CompareStartComponent } from './start/compare-start.component';
import { CompareMapQuery, levelsInside } from './maps/compare-maps';
import { CompareMapsComponent } from './maps/compare-maps.component';
import { ScrollHintDirective } from '../../shared/ui/scroll-hint/scroll-hint.directive';
import { PlaceNames } from '../../shared/geography/place-names';
import { PointedPlace } from '../../shared/pointed-place/pointed-place.service';
import { PointsAtDirective } from '../../shared/pointed-place/points-at.directive';

/** The letter that stands for each place in the tables, in order. */
const LETTERS = ['A', 'B', 'C'] as const;

/** One chosen place as its card shows it. */
interface PlaceHead {
  readonly id: string;
  readonly letter: string;
  readonly name: string;
  /** Its name where the parent is not beside it: with the parent when another place has the same name. */
  readonly label: string;
  readonly level: string;
  readonly parent: { readonly id: string; readonly name: string } | null;
  readonly failed: boolean;
}

/**
 * Compare (`/compare?places=<id>,<id>,<id>`): up to three places of one level side by side, every published value
 * each has, by category and dataset, from the place files (ADR-0037). Only published values and ranks are shown and
 * compared, never subtracted (`compare-rows.ts`). The address holds the places; ids that cannot be used are left out
 * with a notice and the address is rewritten. README in this folder.
 */
@Component({
  selector: 'lx-compare-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PointsAtDirective,
    CompareMapsComponent,
    CompareSimilarComponent,
    CompareStartComponent,
    CopyLinkComponent,
    ScrollHintDirective,
    PlacePickerComponent,
    IconComponent,
    ValueDetailsButtonComponent,
    LinkNoticeComponent,
    MatButtonModule,
    MatSlideToggle,
    PageHeaderComponent,
    PlacePreviewDirective,
    RouterLink,
    SourceChipComponent,
    ValueFlagComponent,
    ViewStateComponent,
  ],
  providers: [PointedPlace],
  templateUrl: './compare-page.component.html',
  styleUrl: './compare-page.component.scss',
})
export class ComparePageComponent {
  /** `?places=`: the places' ids, joined with commas. */
  readonly places = input<string>();
  /** The maps (`maps/compare-maps.ts`): `?map=<dataset>/<indicator>&mlevel=&mperiod=`. */
  readonly map = input<string>();
  readonly mlevel = input<string>();
  readonly mperiod = input<string>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly placeStore = inject(PlaceStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly max = MAX_PLACES;
  protected readonly ready = computed(
    () => !!this.catalog.catalog() && this.geography.entities().length > 0,
  );
  protected readonly failed = computed(
    () => !!this.catalog.error() || !!this.geography.resource.error(),
  );

  /** The levels with a place file for every place, the country's own level left out (one place, nothing beside it). */
  protected readonly comparableLevels = computed<readonly GeoLevel[]>(() => {
    const country = this.geography.country();
    return (this.catalog.country()?.places?.levels ?? []).filter((l) => l !== country?.level);
  });

  private readonly selection = computed(() => {
    if (!this.ready()) {
      return null;
    }
    const levels = this.comparableLevels();
    return readPlaces(this.places(), {
      entity: (id) => this.geography.entity(this.geography.currentId(id)),
      comparable: (p) => levels.includes(p.level),
      levelName: (l) => lowerFirst(this.catalog.levelName(l)),
      name: (id) => this.placeNames.name(id),
    });
  });
  /** What the address asked for and could not be used, until dismissed or the places change (not by `rewrite`). */
  protected readonly notices = linkedSignal<CompareSelection | null, readonly string[]>({
    source: this.selection,
    computation: (now, previous) => {
      const cleaned = now?.notices.length === 0 && previous?.source?.query === now.query;
      return cleaned ? previous.value : (now?.notices ?? []);
    },
  });
  protected readonly chosen = computed<readonly GeoEntity[]>(() => this.selection()?.places ?? []);
  protected readonly chosenIds = computed(() => this.chosen().map((p) => p.id));

  /** The address says what is shown: ids left out or former ids are rewritten in place. */
  private readonly rewrite = effect(() => {
    const s = this.selection();
    const raw = this.places()?.trim() || null;
    if (s && s.query !== raw) {
      untracked(() => void this.go(s.query, true));
    }
  });

  /** Whether the places can be drawn: two or more, of a level with boundaries. */
  protected readonly mapped = computed(() => {
    const [first, second] = this.chosen();
    return !!second && this.catalog.boundaryLevels().includes(first.level);
  });
  /** Writes what the reader chose for the maps to the address. */
  protected setMap(query: Partial<CompareMapQuery>): void {
    void this.write(query, true);
  }

  /** The levels the picker searches: the chosen places' level, or every comparable level. */
  protected readonly pickerLevels = computed<readonly GeoLevel[]>(() => {
    const first = this.chosen()[0];
    return first ? [first.level] : this.comparableLevels();
  });

  private readonly files = rxResource({
    params: () => {
      const places = this.chosen();
      return places.length > 0 ? places.map((p) => ({ id: p.id, level: p.level })) : undefined;
    },
    stream: ({ params }) =>
      forkJoin(
        params.map((p) => this.placeStore.place(p.level, p.id).pipe(catchError(() => of(null)))),
      ),
  });
  protected readonly loading = this.files.isLoading;
  private readonly loaded = computed(() => valueOf(this.files) ?? []);

  protected readonly heads = computed<PlaceHead[]>(() => {
    const files = this.loaded();
    const done = !this.loading();
    return this.chosen().map((p, i) => {
      const parent = this.geography.entity(p.parentId);
      return {
        id: p.id,
        letter: LETTERS[i] ?? String(i + 1),
        name: p.name,
        label: this.placeNames.name(p.id),
        level: this.catalog.levelName(p.level),
        parent:
          parent && parent.id !== this.geography.country()?.id
            ? { id: parent.id, name: parent.name }
            : null,
        failed: done && files.length === this.chosen().length && !files[i],
      };
    });
  });

  /** Text the rows are filtered by. */
  protected readonly filter = signal('');
  /** Only rows where every place has a value. */
  protected readonly sharedOnly = signal(false);

  protected readonly categories = computed(() => {
    const files = this.loaded();
    if (this.chosen().length === 0 || files.length !== this.chosen().length) {
      return [];
    }
    return compareCategories({
      files,
      datasets: this.catalog.datasets(),
      categories: this.catalog.categoryInfos(),
      categoryName: (id) => this.catalog.categoryName(id),
      filter: this.filter(),
      sharedOnly: this.sharedOnly(),
    });
  });
  protected readonly rowCount = computed(() =>
    this.categories().reduce((n, c) => n + c.rowCount, 0),
  );
  protected readonly rowCountText = computed(() => {
    const n = this.rowCount();
    const count = formatNumber(n);
    switch (pluralCategory(n)) {
      case 'one':
        return $localize`:Summary of the Compare page when one value is shown@@comparePage.tools.countOne:${count}:count: value shown.`;
      case 'few':
        return $localize`:How many values the Compare page shows (Romanian few form, 2 to 19)@@comparePage.tools.countFew:${count}:count: values shown.`;
      default:
        return $localize`:How many values the Compare page shows@@comparePage.tools.countOther:${count}:count: values shown.`;
    }
  });
  /** Per place, the rows where it has the best rank, over every category shown. */
  protected readonly bestTotals = computed(() =>
    this.chosen().map((_, i) => this.categories().reduce((n, c) => n + (c.best[i] ?? 0), 0)),
  );
  protected readonly comparedTotal = computed(() =>
    this.categories().reduce((n, c) => n + c.compared, 0),
  );

  private readonly firstCategory = computed(() => this.categories()[0]?.id ?? null);
  /** The open categories while no filter is typed: the first one at the start. */
  private readonly opened = linkedSignal<string | null, readonly string[]>({
    source: this.firstCategory,
    computation: (first, previous) =>
      previous && previous.value.length > 0 ? previous.value : first ? [first] : [],
  });
  private readonly filtering = computed(() => this.filter().trim());
  /** The categories the reader closed under the filter typed: a filter opens every one, a new filter again. */
  private readonly closedInFilter = linkedSignal<string, readonly string[]>({
    source: this.filtering,
    computation: () => [],
  });
  protected isOpen(id: string): boolean {
    return this.filtering() ? !this.closedInFilter().includes(id) : this.opened().includes(id);
  }
  protected toggle(id: string): void {
    (this.filtering() ? this.closedInFilter : this.opened).update((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    );
  }
  protected openAll(open: boolean): void {
    const all = this.categories().map((c) => c.id);
    if (this.filtering()) {
      this.closedInFilter.set(open ? [] : all);
    } else {
      this.opened.set(open ? all : []);
    }
  }

  /** Each dataset's sources, for the chips. */
  protected readonly sources = computed(() => {
    const map = new Map<string, readonly SourceInfo[]>();
    for (const c of this.categories()) {
      for (const d of c.datasets) {
        map.set(d.dataset.id, this.catalog.sources(d.dataset.sourceIds));
      }
    }
    return map;
  });

  protected readonly placeLink = placeLink;
  protected readonly datasetLink = datasetLink;

  /** The level of the places when one was last taken out: what the address's maps were chosen for. */
  private emptiedLevel: GeoLevel | null = null;

  /**
   * What a first place changes in the address's maps: at another level than before, their own level and period go, and
   * so does an indicator without values there. The reader chose none of it for these places.
   */
  private mapsFor(id: string): Partial<CompareMapQuery> {
    const level = this.geography.entity(id)?.level;
    if (!level || this.chosen().length > 0 || level === this.emptiedLevel) {
      return {};
    }
    const inside = levelsInside(level, this.catalog.boundaryLevels());
    const option = this.catalog.indicatorOption(parseIndicatorKey(this.map() ?? ''));
    const offered = option?.dataset.geoLevels.some((l) => inside.includes(l));
    return { mlevel: null, mperiod: null, ...(offered ? {} : { map: null }) };
  }

  protected add(id: string): void {
    const added = this.write(
      { places: withPlace(this.chosenIds(), id), ...this.mapsFor(id) },
      false,
    );
    // The picker is gone once the last place is added: its card's button then.
    this.focusAfter(added, () => this.pickerField() ?? this.removeButtons().at(-1));
  }
  /** A ready pair was followed, and its card is gone: on to the first place chosen. */
  protected started(): void {
    const arrived = firstValueFrom(
      this.router.events.pipe(filter((e) => e instanceof NavigationEnd)),
    );
    this.focusAfter(arrived, () => this.host.querySelector<HTMLElement>('.place .name'));
  }
  protected remove(id: string): void {
    const at = this.chosenIds().indexOf(id);
    this.emptiedLevel = this.chosen()[0]?.level ?? null;
    const removed = this.go(withoutPlace(this.chosenIds(), id), false);
    this.focusAfter(removed, () => {
      const left = this.removeButtons();
      return left[Math.min(at, left.length - 1)] ?? this.pickerField();
    });
  }

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private pickerField(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>('lx-place-picker input');
  }
  private removeButtons(): HTMLElement[] {
    return [...this.host.querySelectorAll<HTMLElement>('.place .remove')];
  }
  private focusAfter(change: Promise<unknown>, target: () => HTMLElement | null | undefined): void {
    void focusIfLost(change, target, this.injector);
  }

  /** Analytics → Compare with the places, for the row's indicator over time. */
  protected overTime(row: CompareRow) {
    return compareLink(
      { datasetId: row.dataset.id, indicatorId: row.indicator.id },
      this.chosenIds(),
    );
  }
  protected overTimeLabel(row: CompareRow): string {
    const name = row.indicator.name;
    return $localize`:Accessible name of the link that opens an indicator of the Compare page over time in Analytics; NAME is the indicator@@comparePage.row.overTime:${name}:indicator: over time, in Analytics`;
  }
  protected removeLabel(name: string): string {
    return $localize`:Accessible name of the button that takes a place out of the comparison; NAME is the place@@comparePage.place.remove:Remove ${name}:name: from the comparison`;
  }
  protected bestLabel(name: string): string {
    return $localize`:Tooltip under a value in the Compare page's table when this place has the best rank of the places compared; NAME is the place@@comparePage.cell.best:Best rank of these places: ${name}:name:`;
  }

  protected noteText(note: RowNote): string | null {
    switch (note) {
      case 'unranked':
        return $localize`:Under a row of the Compare page with sensitive or categorical values, which are shown but never compared@@comparePage.note.unranked:Shown as published, not ranked or compared.`;
      case 'gap':
        return $localize`:Under a row of the Compare page when a value is a coverage gap, so the values are not compared@@comparePage.note.gap:A value is a coverage gap, so they are not compared.`;
      case 'small':
        return $localize`:Under a row of the Compare page when a value is a share or rate of too few people or firms, so the values are not compared@@smallGroups.compare.note:One of the values is about too few people or firms, so the values are not compared.`;
      case 'periods':
        return $localize`:Under a row of the Compare page when the places' latest periods differ@@comparePage.note.periods:The latest periods differ, so they are not compared.`;
      default:
        return null;
    }
  }

  /** "Best rank in 12 of 40 rows: A 7 · B 3 · C 2" (counts of the rows shown, nothing else). */
  protected bestSummary(best: readonly number[], compared: number): string {
    const heads = this.heads();
    const parts = best.map((n, i) => `${heads[i]?.letter ?? ''} ${formatNumber(n)}`).join(' · ');
    const count = formatNumber(compared);
    switch (pluralCategory(compared)) {
      case 'one':
        return $localize`:Summary of a category of the Compare page when one of its rows names a best rank, then per place (letter and count) how many it has; PARTS e.g. A 1 · B 0@@comparePage.category.bestOne:Best rank in ${count}:count: row: ${parts}:parts:`;
      case 'few':
        return $localize`:Summary of a category of the Compare page, how many of its rows name a best rank (Romanian few form, 2 to 19), then per place (letter and count) how many it has; PARTS e.g. A 7 · B 3@@comparePage.category.bestFew:Best rank in ${count}:count: rows: ${parts}:parts:`;
      default:
        return $localize`:Summary of a category of the Compare page, how many of its rows name a best rank, then per place (letter and count) how many it has; COUNT is the number of rows, PARTS e.g. A 7 · B 3@@comparePage.category.best:Best rank in ${count}:count: rows: ${parts}:parts:`;
    }
  }

  protected onFilter(event: Event): void {
    this.filter.set((event.target as HTMLInputElement).value);
  }

  private go(places: string | null, replaceUrl: boolean): Promise<boolean> {
    return this.write({ places }, replaceUrl);
  }

  private write(queryParams: Params, replaceUrl: boolean): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }
}
