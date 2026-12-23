import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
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
import { MapFeatureRef } from '../../../shared/map/choropleth-map/map-types';
import { PointsAtDirective } from '../../../shared/map/map-pointing';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { settle } from '../../../shared/ui/motion';
import { fold } from '../../../core/i18n/text';
import {
  filterAnnouncement,
  pageAnnouncement,
  quietPaginatorRange,
  TablePaginatorIntl,
} from '../../../core/i18n/paginator-intl';
import { formatNumber } from '../../../core/i18n/format';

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
  imports: [
    MatTableModule,
    MatPaginator,
    MatFormFieldModule,
    MatInput,
    IconComponent,
    PointsAtDirective,
  ],
  templateUrl: './feature-table.component.html',
  styleUrl: './feature-table.component.scss',
  // Each table names its own paginator buttons and range ("Weather stations: next page", "Points 11–20 of 160").
  providers: [
    FORM_FIELD_DEFAULTS,
    TablePaginatorIntl,
    { provide: MatPaginatorIntl, useExisting: TablePaginatorIntl },
  ],
})
export class FeatureTableComponent {
  /** Column headers after the name, e.g. "Elevation". */
  readonly columns = input.required<readonly string[]>();
  readonly rows = input.required<readonly FeatureTableRow[]>();
  /** What the rows are, in a sentence: "weather stations". */
  readonly entityLabel = input(
    $localize`:Default noun for the rows of a table of map features@@maps.featureTable.features:features`,
  );
  /** The table's name, as its heading says ("Weather stations"); defaults to `entityLabel`. */
  readonly caption = input('');
  readonly selectable = input(true);
  readonly selectedId = input<string | null>(null);
  /** The map layer the rows are features of: a row pointed at is marked on the map, and back (`MapPointing`). */
  readonly layerId = input<string | null>(null);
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
  /**
   * Rows in the table, "160 features", unless the page projects its own count (an element with `lxFeatureCount`, an
   * ICU plural such as God's Eye's "1 point" / "160 points").
   */
  protected readonly countText = computed(
    () => `${formatNumber(this.rows().length)} ${this.entityLabel()}`,
  );
  /** Rows left by the name filter: "12 of 160 points". */
  protected readonly matchText = computed(() => {
    const all = formatNumber(this.rows().length);
    const noun = this.entityLabel();
    const shown = formatNumber(this.matches());
    return $localize`:Rows left by a table's name filter, e.g. '12 of 160 points'@@maps.featureTable.matchCount:${shown}:shown: of ${all}:all: ${noun}:noun:`;
  });
  /** The empty table's line when the name filter leaves no rows: "No points match." */
  protected readonly noMatchText = computed(
    () =>
      $localize`:Shown when a table's name filter leaves no rows, e.g. 'No points match.'@@maps.featureTable.noMatch:No ${this.entityLabel()}:noun: match.`,
  );
  /** The name filter's accessible name: "Filter points by name". */
  protected readonly filterLabel = computed(
    () =>
      $localize`:Accessible name of a table's name filter, e.g. 'Filter points by name'@@maps.featureTable.filterLabel:Filter ${this.entityLabel()}:noun: by name`,
  );
  /** The paginator's accessible name: "Weather stations, pages". */
  protected readonly paginatorLabel = computed(
    () =>
      $localize`:Accessible name of a table's paginator, e.g. 'Weather stations, pages'@@maps.featureTable.pages:${this.tableCaption()}:caption:, pages`,
  );
  /** What the table's polite live region last said (a page or filter change; nothing on first render). */
  protected readonly announcement = signal('');
  private readonly intl = inject(TablePaginatorIntl);
  private readonly paginatorElement = viewChild(MatPaginator, { read: ElementRef });
  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    effect(() => this.intl.name(this.tableCaption(), this.entityLabel()));
    afterRenderEffect(() => {
      const element = this.paginatorElement()?.nativeElement as HTMLElement | undefined;
      if (element) {
        quietPaginatorRange(element);
      }
    });
    this.dataSource.filterPredicate = (row, filter) => fold(row.name).includes(filter);
    // New rows (every clock frame, live poll or player frame) keep the reader's page; the data source moves a page
    // past the new end back to the last one. Only a new filter starts again at page 1.
    let lastFilter: string | undefined;
    effect(() => {
      this.dataSource.data = [...this.rows()];
      const filter = fold(this.query().trim());
      this.dataSource.filter = filter;
      this.matches.set(this.dataSource.filteredData.length);
      if (filter !== lastFilter) {
        lastFilter = filter;
        this.dataSource.paginator?.firstPage();
      }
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

  protected featureRef(featureId: string): MapFeatureRef | null {
    const layerId = this.layerId();
    return layerId === null ? null : { layerId, featureId };
  }

  /** Says the new page in the live region: "Page 2 of 16: points 11–20". */
  protected announcePage(event: PageEvent): void {
    this.announcement.set(
      pageAnnouncement(this.entityLabel(), event.pageIndex, event.pageSize, event.length),
    );
    this.settleRows();
  }

  /** Rows that changed in place (another page) settle in, so the eye sees the change (`shared/ui/motion.ts`). */
  protected settleRows(): void {
    settle(this.hostElement.nativeElement.querySelector('tbody'));
  }

  private announceFilter(query: string): void {
    this.announcement.set(
      filterAnnouncement(this.entityLabel(), query, this.matches(), this.rows().length),
    );
  }
}
