import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { formatNumber, formatValue } from '../../../core/i18n/format';
import { ContentStore } from '../../../core/stores/content-store.service';
import { downloadCsv } from '../../../shared/export/export';
import { joinPlaceNames, PlaceNames } from '../../../shared/geography/place-names';
import { PlacePreviewDirective } from '../../../shared/place-preview/place-preview.directive';
import { focusIfLost } from '../../../shared/ui/lost-focus';
import { settle } from '../../../shared/ui/motion';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ValueFlagComponent } from '../../../shared/ui/value-flag/value-flag.component';
import { comparePlacesLink, placeLink } from '../../../shared/url/app-links';
import { FindSortKey, sortRows } from '../find-conditions';
import { COMPARED_AT_MOST, FindColumn, findCsv, FindRow, ROWS_PER_PAGE } from './find-table';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { PointsAtDirective } from '../../../shared/pointed-place/points-at.directive';

let nextId = 0;

/**
 * The table of the places meeting a search (UX wave 7, ADR-0080): the place (a link with its preview card), its parent,
 * and each condition's published value with its unit and source flag (and the parent's value for a test against it).
 * For a search around a
 * place, the distance too. Sortable by any column (a button in each heading, `aria-sort`), 50 rows at a time, and a CSV of every row with the
 * search in words and the credits as `#` notes. Up to three rows can be ticked and opened on the Compare page.
 */
@Component({
  selector: 'lx-find-results',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PointsAtDirective,
    ScrollHintDirective,
    IconComponent,
    MatButtonModule,
    NgTemplateOutlet,
    PlacePreviewDirective,
    RouterLink,
    ValueFlagComponent,
  ],
  templateUrl: './find-results.component.html',
  styleUrl: './find-results.component.scss',
})
export class FindResultsComponent {
  readonly rows = input.required<readonly FindRow[]>();
  readonly columns = input.required<readonly FindColumn[]>();
  /** The heading of the parent column ("County"); empty: no parent column. */
  readonly parentHeading = input('');
  /** The CSV's file name and its `#` notes (the search in words, the credits). */
  readonly filename = input.required<string>();
  readonly notes = input.required<readonly string[]>();
  /** Whether the search is around a place: a distance column, and the nearest first. */
  readonly distance = input(false);
  /** The places a missing value leaves open, instead of those meeting the search: no download of its own. */
  readonly unknown = input(false);
  /** Whether the Compare page takes places of the level searched: rows can then be ticked. */
  readonly comparable = input(false);

  private readonly content = inject(ContentStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly injector = inject(Injector);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');

  protected readonly sortKey = linkedSignal<FindSortKey>(() =>
    this.distance() ? 'distance' : 'name',
  );
  protected readonly descending = linkedSignal({ source: this.distance, computation: () => false });
  /** How many rows are drawn; back to one page when the rows change. */
  protected readonly shown = linkedSignal({ source: this.rows, computation: () => ROWS_PER_PAGE });

  protected readonly sorted = computed(() =>
    sortRows(this.rows(), this.sortKey(), this.descending(), this.content.byName()),
  );
  protected readonly visible = computed(() => this.sorted().slice(0, this.shown()));
  protected readonly more = computed(() =>
    Math.min(ROWS_PER_PAGE, this.rows().length - this.shown()),
  );
  protected readonly moreLabel = computed(() => {
    const count = formatNumber(this.more());
    return $localize`:Button under the results table that draws more rows; count how many@@placeFinder.results.more:Show ${count}:count: more`;
  });
  /** A search by one condition opens a place at that value; by several, or none, at its Overview. */
  protected readonly link = (id: string) =>
    placeLink(id, this.columns().length === 1 ? this.columns()[0] : null);
  protected readonly regionLabel = computed(() =>
    this.unknown()
      ? $localize`:Accessible name of the scrolling table of the places a missing value leaves open@@findNear.unknownTable:Places with a value missing`
      : $localize`:Accessible name of the scrolling results table of a search@@placeFinder.results.table:Places meeting every condition`,
  );

  // ── Ticked for the Compare page ──
  protected readonly statusId = `lx-find-chosen-${nextId++}`;
  protected readonly choosable = computed(
    () => this.comparable() && !this.unknown() && this.rows().length > 1,
  );
  /** The places ticked, in the order they were; one the results no longer list is dropped. */
  protected readonly chosen = linkedSignal<readonly FindRow[], readonly string[]>({
    source: this.rows,
    computation: (rows, previous) => {
      const listed = new Set(rows.map((r) => r.id));
      return (previous?.value ?? []).filter((id) => listed.has(id));
    },
  });
  protected readonly full = computed(() => this.chosen().length >= COMPARED_AT_MOST);
  protected readonly compare = computed(() => comparePlacesLink(this.chosen()));
  /** A tick was refused: the same sentence is said again (a trailing no-break space makes it another text). */
  private readonly saidAgain = signal(false);
  /** How many are ticked, which, and what can be done next; also why no other can be ticked. */
  protected readonly status = computed(() => {
    const ids = this.chosen();
    const count = formatNumber(ids.length);
    const most = formatNumber(COMPARED_AT_MOST);
    const names = joinPlaceNames(ids.map((id) => this.placeNames.name(id)));
    if (ids.length === 0) {
      return $localize`:Over the results table of a search, before any row is ticked; MOST is the number 3@@placeFinder.chosen.none:To compare places side by side, tick up to ${most}:most: in the table.`;
    }
    if (ids.length === 1) {
      return $localize`:Over the results table of a search, one row ticked; COUNT is 1, MOST is 3, NAMES the place@@placeFinder.chosen.one:Ticked ${count}:count: of ${most}:most: – ${names}:names:. Tick at least one more.`;
    }
    if (!this.full()) {
      return $localize`:Over the results table of a search, some rows ticked and one more possible; COUNT of MOST, NAMES a list of places@@placeFinder.chosen.some:Ticked ${count}:count: of ${most}:most: – ${names}:names:. You can tick one more.`;
    }
    const said = $localize`:Over the results table of a search, as many rows ticked as can be compared, so no other can be; COUNT of MOST, NAMES a list of places@@placeFinder.chosen.full:Ticked ${count}:count: of ${most}:most: – ${names}:names:. No more fit side by side; untick one to choose another.`;
    return this.saidAgain() ? `${said}\u00a0` : said;
  });

  protected isChosen(id: string): boolean {
    return this.chosen().includes(id);
  }

  protected chooseLabel(id: string): string {
    const name = this.placeNames.name(id);
    return $localize`:Accessible name of the box beside a place in the results table that takes it to the Compare page; NAME is the place@@placeFinder.chosen.tick:Tick ${name}:name: to compare it`;
  }

  /** Ticks or unticks a place; a fourth is refused, and why is said again. The box stays reachable by keyboard. */
  protected choose(id: string, event: Event): void {
    if (this.isChosen(id)) {
      this.chosen.update((ids) => ids.filter((x) => x !== id));
    } else if (this.full()) {
      event.preventDefault();
      this.saidAgain.update((again) => !again);
    } else {
      this.chosen.update((ids) => [...ids, id]);
    }
  }

  /** The button goes with the ticks: the focus moves on to the table. */
  protected untickAll(): void {
    this.chosen.set([]);
    void focusIfLost(Promise.resolve(), () => this.scroller()?.nativeElement, this.injector);
  }

  protected sortState(key: FindSortKey): 'ascending' | 'descending' | 'none' {
    return this.sortKey() === key ? (this.descending() ? 'descending' : 'ascending') : 'none';
  }

  /** A heading's button: the same column again turns the order; a value column starts with the highest. */
  protected sortBy(key: FindSortKey): void {
    if (this.sortKey() === key) {
      this.descending.update((d) => !d);
    } else {
      this.sortKey.set(key);
      this.descending.set(typeof key === 'number');
    }
    settle(this.body()?.nativeElement);
  }

  protected showMore(): void {
    this.shown.update((n) => n + ROWS_PER_PAGE);
  }

  /** The value as published, or null when the source gives none. */
  protected cell(row: FindRow, index: number): string | null {
    const value = row.values[index];
    return value === undefined ? null : this.columns()[index].format(value);
  }

  protected distanceCell(row: FindRow): string | null {
    return row.km === undefined ? null : formatValue(row.km, 'km', 1);
  }

  protected parentCell(row: FindRow, index: number): string | null {
    const value = row.parentValues[index];
    return value === undefined ? null : this.columns()[index].format(value);
  }

  protected exportCsv(): void {
    const table = findCsv(this.sorted(), this.columns(), this.distance());
    downloadCsv(this.filename(), table.header, table.rows, this.notes());
  }
}
