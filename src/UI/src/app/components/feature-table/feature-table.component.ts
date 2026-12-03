import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatPaginator, MatPaginatorIntl, PageEvent } from '@angular/material/paginator';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { IconComponent } from '../icon/icon.component';
import { fold } from '../../utils/text';
import {
  filterAnnouncement,
  pageAnnouncement,
  quietPaginatorRange,
  TablePaginatorIntl,
} from '../../utils/paginator-intl';
import { formatNumber } from '../../utils/format';

/** One map feature (a station, an area) as a table row: its name and each shown property as text. */
export interface FeatureTableRow {
  readonly id: string;
  readonly name: string;
  /** One text per column, as the map's tooltip writes it (value, unit, rating in words). */
  readonly cells: readonly string[];
}

/**
 * The table view of an overlay's features (WCAG 1.1.1 / 2.1.1): the same values the map's tooltips show, filterable
 * by name and paginated; a selectable row opens the feature like a click on the map.
 */
@Component({
  selector: 'lx-feature-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTableModule, MatPaginator, MatFormFieldModule, MatInput, IconComponent],
  templateUrl: './feature-table.component.html',
  styleUrl: './feature-table.component.scss',
  // Each table names its own paginator buttons and range ("Weather stations: next page", "Points 11–20 of 160").
  providers: [TablePaginatorIntl, { provide: MatPaginatorIntl, useExisting: TablePaginatorIntl }],
})
export class FeatureTableComponent {
  /** Column headers after the name, e.g. "Elevation". */
  readonly columns = input.required<readonly string[]>();
  readonly rows = input.required<readonly FeatureTableRow[]>();
  /** What the rows are, in a sentence: "weather stations". */
  readonly entityLabel = input('features');
  /** The table's name, as its heading says ("Weather stations"); defaults to `entityLabel`. */
  readonly caption = input('');
  readonly selectable = input(true);
  readonly selectedId = input<string | null>(null);
  readonly pageSize = input(10);

  readonly rowSelected = output<string>();

  protected readonly columnIds = computed(() => ['name', ...this.columns().map((_, i) => `c${i}`)]);
  protected readonly dataSource = new MatTableDataSource<FeatureTableRow>([]);
  protected readonly query = signal('');
  protected readonly matches = signal(0);
  private readonly paginator = viewChild(MatPaginator);
  /** The paginator's name and the start of its buttons' labels: the caption, else "Points". */
  protected readonly tableCaption = computed(() => {
    const caption = this.caption() || this.entityLabel();
    return caption.charAt(0).toUpperCase() + caption.slice(1);
  });
  /** What the table's polite live region last said (a page or filter change; nothing on first render). */
  protected readonly announcement = signal('');
  private readonly intl = inject(TablePaginatorIntl);
  private readonly paginatorElement = viewChild(MatPaginator, { read: ElementRef });

  constructor() {
    effect(() => this.intl.name(this.tableCaption(), this.entityLabel()));
    afterRenderEffect(() => {
      const element = this.paginatorElement()?.nativeElement as HTMLElement | undefined;
      if (element) {
        quietPaginatorRange(element);
      }
    });
    this.dataSource.filterPredicate = (row, filter) => fold(row.name).includes(filter);
    effect(() => {
      this.dataSource.data = [...this.rows()];
      this.dataSource.filter = fold(this.query().trim());
      this.matches.set(this.dataSource.filteredData.length);
      this.dataSource.paginator?.firstPage();
    });
    effect(() => {
      this.dataSource.paginator = this.paginator() ?? null;
    });
    // The paginator's range label is no longer live (quietPaginatorRange), so the table says filter results.
    // Created after the effect above, so it speaks after that effect's firstPage() page event.
    let lastQuery = '';
    effect(() => {
      const query = this.query();
      if (query !== lastQuery) {
        lastQuery = query;
        untracked(() => this.announceFilter(query));
      }
    });
  }

  /** Says the new page in the live region: "Page 2 of 16: points 11–20". */
  protected announcePage(event: PageEvent): void {
    this.announcement.set(
      pageAnnouncement(this.entityLabel(), event.pageIndex, event.pageSize, event.length),
    );
  }

  private announceFilter(query: string): void {
    this.announcement.set(
      filterAnnouncement(this.entityLabel(), query, this.matches(), this.rows().length),
    );
  }

  protected count(n: number): string {
    return formatNumber(n);
  }
}
