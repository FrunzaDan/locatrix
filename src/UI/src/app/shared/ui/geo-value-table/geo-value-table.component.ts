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
import { MatButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatPaginator, MatPaginatorIntl, PageEvent } from '@angular/material/paginator';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { placeLink } from '../../url/app-links';
import { IconComponent } from '../icon/icon.component';
import { settle } from '../motion';
import { ValueFlagComponent } from '../value-flag/value-flag.component';
import { downloadCsv, slug } from '../../export/export';
import { CsvInputColumn } from '../../analytics/value-view';
import {
  comparisonText,
  ScaleReference,
  Verdict,
  verdictOf,
  saysHigherLower,
  verdictClass,
} from '../../colour/color-scale';
import { flagLegend, ValueFlag, isJudged } from '../../analytics/flags';
import { formatNumber, formatValue } from '../../../core/i18n/format';
import { rankOrderLabel } from '../../analytics/insights';
import {
  categoryLabel,
  isCategorical,
  isRanked,
  traitNotes,
  TraitsOf,
} from '../../indicators/indicator-traits';
import { pluralCategory } from '../../../core/i18n/locale';
import { fold } from '../../../core/i18n/text';
import { ContentStore } from '../../../core/stores/content-store.service';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import {
  filterAnnouncement,
  pageAnnouncement,
  quietPaginatorRange,
  TablePaginatorIntl,
} from '../../../core/i18n/paginator-intl';
import { PlacePreviewDirective } from '../../place-preview/place-preview.directive';
import { ValueDetailsButtonComponent } from '../../value-details/value-details-button.component';
import { ScrollHintDirective } from '../scroll-hint/scroll-hint.directive';
import { IndicatorRef } from '../../../interfaces/catalog';
import { PointsAtDirective } from '../../pointed-place/points-at.directive';

export interface GeoValueRow {
  readonly id: string;
  readonly name: string;
  readonly detail?: string;
  readonly value: number | null;
  readonly rank: number | null;
  /** The source's status flag on the value (ADR-0009 amendment), shown in words next to it. */
  readonly flag?: ValueFlag | null;
  /** The second indicator's value of a bivariate map, with its flag. */
  readonly value2?: number | null;
  readonly flag2?: ValueFlag | null;
  /** A bivariate map's colour of the place: in words, in short ("high / low") and as the colour itself. */
  readonly colour?: BivariateColour | null;
}

/** What a table's "Details" buttons open (ADR-0084): the indicator and period of its published values. */
export interface GeoValueDetails {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: string;
}

export interface BivariateColour {
  /** "Population: high third; GDP: low third" (hover text, CSV). */
  readonly text: string;
  /** "high / low", first indicator first (the column heading says which is which). */
  readonly short: string;
  readonly swatch: string;
}

/** The second indicator of a bivariate map, shown as a second value column. */
export interface SecondValue {
  readonly label: string;
  /** Under the "Map colour" heading: which indicator comes first in "high / low". */
  readonly colourHeading: string;
  readonly unit: string;
  readonly decimals: number;
}

/** Sortable, paginated table of entity values (the table view of the map), with CSV export and a name filter. */
@Component({
  selector: 'lx-geo-value-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PointsAtDirective,
    ScrollHintDirective,
    PlacePreviewDirective,
    MatTableModule,
    MatSort,
    MatSortHeader,
    MatPaginator,
    MatButton,
    MatFormFieldModule,
    MatInput,
    IconComponent,
    RouterLink,
    ValueDetailsButtonComponent,
    ValueFlagComponent,
  ],
  templateUrl: './geo-value-table.component.html',
  styleUrl: './geo-value-table.component.scss',
  // Each table names its own paginator buttons and range ("Counties: next page", "Counties 11–20 of 42").
  providers: [
    FORM_FIELD_DEFAULTS,
    TablePaginatorIntl,
    { provide: MatPaginatorIntl, useExisting: TablePaginatorIntl },
  ],
})
export class GeoValueTableComponent {
  readonly rows = input.required<readonly GeoValueRow[]>();
  readonly unit = input('');
  readonly decimals = input(0);
  /** What rank 1 means: the best place (indicator with a direction, ADR-0015) or the highest value. */
  readonly rankOrder = input<'best' | 'highest'>('highest');
  readonly selectedId = input<string | null>(null);
  readonly showDetail = input(false);
  /** Whether clicking a row selects the entity (shown with a pointer cursor). */
  readonly selectable = input(true);
  /** Each name gets a link to the place's page next to the select button (UX wave). */
  readonly placeLinks = input(false);
  /** The values' indicator, also when they are computed from it: a place's page opens at it. */
  readonly linkTo = input<IndicatorRef | null>(null);
  readonly entityLabel = input(
    $localize`:Default noun for the rows of a places table@@places.geoValueTable.entities:places`,
  );
  /** The table's name, as its tab or heading says ("Municipalities in Cluj"); defaults to `entityLabel`. */
  /** The rows' noun for a count of one ("county"); the plural `entityLabel` when not given. */
  readonly entityLabelOne = input('');
  readonly caption = input('');
  readonly exportName = input('export');
  readonly exportContext = input('');
  /** Note rows after the table in the CSV: sources, licences, computed values, disclaimer (utils/download-credits). */
  readonly exportNotes = input<readonly string[]>([]);
  readonly pageSize = input(10);
  /** Shows a name filter (diacritics ignored); useful for long lists such as municipalities. */
  readonly filterable = input(false);
  /**
   * The value the map's colours compare with (ADR-0015): adds a column saying, in words and with an icon, whether
   * each value is better or worse, so the table says what the map's colours say.
   */
  readonly reference = input<ScaleReference | undefined>(undefined);
  /** Heading of the value column; the indicator's name when a second one is shown. */
  readonly valueLabel = input(
    $localize`:Default heading of a places table's value column@@places.geoValueTable.value:Value`,
  );
  /**
   * Under the value column's heading when the values are computed (wave 11, `shared/analytics/value-view.ts`), e.g. "% change
   * 2020–2024 (computed)"; null for published values.
   */
  readonly valueNote = input<string | null>(null);
  /** Input columns of computed values in the CSV, after the value's flag (both ends of a change, the population…). */
  readonly inputColumns = input<readonly CsvInputColumn[]>([]);
  /** Set on a bivariate map: adds the second indicator's values and a column saying what each colour means. */
  readonly second = input<SecondValue | null>(null);
  /**
   * The values' indicator (ADR-0048, ADR-0046): a sensitive or categorical one has no rank column, a categorical one
   * prints each value's label, and its notes (sensitivity, money basis) go under the table and into the CSV. Null: a
   * plain number.
   */
  readonly traits = input<TraitsOf | null>(null);
  /**
   * The published values' indicator and period (ADR-0084): each value gets a "Details" button. Null (the default) when
   * the values are computed (a value view, ADR-0030) or the table has no single indicator.
   */
  readonly details = input<GeoValueDetails | null>(null);

  /** The page loads other rows: those shown so far stay, dimmed; without any, the table says it waits, not "no values". */
  readonly loading = input(false);

  readonly rowSelected = output<string>();

  /** Whether the rows are ranked at all (ADR-0048). */
  protected readonly ranked = computed(() => {
    const traits = this.traits();
    return !traits || isRanked(traits);
  });
  /** The sensitivity note and money basis of the values, under the table; empty for plain numbers. */
  protected readonly notes = computed(() => traitNotes(this.traits()));

  protected readonly columns = computed(() => [
    ...(this.ranked() ? ['rank'] : []),
    'name',
    ...(this.placeLinks() && this.selectable() ? ['link'] : []),
    ...(this.showDetail() ? ['detail'] : []),
    'value',
    ...(this.second() ? ['value2', 'colour'] : []),
    ...(this.reference() ? ['verdict'] : []),
  ]);
  protected readonly dataSource = new MatTableDataSource<GeoValueRow>([]);
  /** Explains the flags on the listed values; null when none has one. */
  protected readonly flagLegend = computed(() =>
    flagLegend(this.rows().flatMap((r) => [r.flag, r.flag2])),
  );
  /**
   * The labels of coverage-gap flags among the rows ("none mapped in OpenStreetMap", ADR-0027): such values are not
   * ranked and not compared; null when none.
   */
  protected readonly gapNote = computed(() => {
    const labels = new Set(
      this.rows().flatMap((r) =>
        [r.flag, r.flag2].filter((f) => f?.coverageGap).map((f) => f!.label),
      ),
    );
    return labels.size > 0
      ? [...labels]
          .sort()
          .map(
            (l) =>
              $localize`:A flag label in quotes, in the note on coverage gaps@@places.geoValueTable.quotedFlag:“${l}:label:”`,
          )
          .join(
            $localize`:Between quoted flag labels in the note on coverage gaps, with spaces@@places.geoValueTable.or: or `,
          )
      : null;
  });
  protected readonly query = signal('');
  protected readonly matches = signal(0);
  private readonly sort = viewChild(MatSort);
  private readonly paginator = viewChild(MatPaginator);
  /** Place names in the country's order ("Ștefănești" after "Suceava", "Întorsura" with the "I"s). */
  private readonly byName = inject(ContentStore).byName;
  /** The paginator's name and the start of its buttons' labels: the caption, else "Places". */
  protected readonly tableCaption = computed(() => {
    const caption = this.caption() || this.entityLabel();
    return caption.charAt(0).toUpperCase() + caption.slice(1);
  });
  /** "Filter counties by name": the filter's accessible name. */
  protected readonly filterLabel = computed(() => {
    const noun = this.entityLabel();
    return $localize`:Accessible name of the name filter; noun is the rows' plural in lower case, e.g. counties@@places.geoValueTable.filterLabel:Filter ${noun}:noun: by name`;
  });
  protected readonly paginatorLabel = computed(() => {
    const caption = this.tableCaption();
    return $localize`:Accessible name of the table's paginator, e.g. Counties, pages@@places.geoValueTable.pages:${caption}:caption:, pages`;
  });
  /** "best" or "highest", in the rank column's heading. */
  protected readonly rankOrderLabel = computed(() => rankOrderLabel(this.rankOrder()));
  protected readonly rankTitle = computed(() => {
    const order = this.rankOrderLabel();
    return $localize`:Hover text of the rank column; order is best or highest@@places.geoValueTable.rankTitle:Rank 1 = ${order}:order:`;
  });
  /**
   * "42 counties", or while filtering "3 of 42 counties", in the plural form of the total (Romanian "42 de județe").
   */
  protected readonly countText = computed(() => {
    const total = this.rows().length;
    const all = formatNumber(total);
    const one = pluralCategory(total) === 'one';
    const noun = one ? this.entityLabelOne() || this.entityLabel() : this.entityLabel();
    if (this.query()) {
      const found = formatNumber(this.matches());
      switch (pluralCategory(total)) {
        case 'one':
          return $localize`:Rows shown while filtering, plural form one of the total, e.g. 1 of 1 county (the noun is the singular when the page gives one)@@places.geoValueTable.matchesOne:${found}:found: of ${all}:all: ${noun}:noun:`;
        case 'few':
          return $localize`:Rows shown while filtering, plural form few of the total (Romanian 2–19)@@places.geoValueTable.matchesFew:${found}:found: of ${all}:all: ${noun}:noun:`;
        default:
          return $localize`:Rows shown while filtering, plural form other of the total, e.g. 3 of 42 counties@@places.geoValueTable.matchesOther:${found}:found: of ${all}:all: ${noun}:noun:`;
      }
    }
    switch (pluralCategory(total)) {
      case 'one':
        return $localize`:Number of rows, plural form one, e.g. 1 county (the noun is the singular when the page gives one)@@places.geoValueTable.countOne:${all}:count: ${noun}:noun:`;
      case 'few':
        return $localize`:Number of rows, plural form few (Romanian 2–19)@@places.geoValueTable.countFew:${all}:count: ${noun}:noun:`;
      default:
        return $localize`:Number of rows, plural form other, e.g. 42 counties@@places.geoValueTable.countOther:${all}:count: ${noun}:noun:`;
    }
  });
  /** What the table's polite live region last said (a page or filter change; nothing on first render). */
  protected readonly announcement = signal('');
  private readonly intl = inject(TablePaginatorIntl);
  /** The theme drawn (D12): swatches show the colours the map draws. */
  private readonly theme = inject(COLOR_THEME);

  protected ink(color: string): string {
    return themedColor(color, this.theme());
  }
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
    // Entities without a value sort after those with one, whatever the direction.
    this.dataSource.sortingDataAccessor = (row, column) => {
      const missing =
        (this.dataSource.sort?.direction === 'desc' ? -1 : 1) * Number.MAX_SAFE_INTEGER;
      switch (column) {
        case 'rank':
          return row.rank ?? missing;
        case 'value':
          return row.value ?? missing;
        case 'value2':
          return row.value2 ?? missing;
        case 'detail':
          return row.detail ?? '';
        default:
          return row.name;
      }
    };
    // Names compare in the country's collation (the default sort compares code units: "Ș" after "Z"); numbers keep
    // the accessor's order, missing values last.
    this.dataSource.sortData = (data, sort) => {
      const column = sort.active;
      if (!column || sort.direction === '') {
        return data;
      }
      const sign = sort.direction === 'asc' ? 1 : -1;
      const byName = this.byName();
      const accessor = this.dataSource.sortingDataAccessor;
      return data.sort((a, b) => {
        const x = accessor(a, column);
        const y = accessor(b, column);
        const order =
          typeof x === 'string' && typeof y === 'string'
            ? byName(x, y)
            : Number(x) > Number(y)
              ? 1
              : Number(x) < Number(y)
                ? -1
                : 0;
        return sign * order;
      });
    };
    this.dataSource.filterPredicate = (row, filter) => fold(row.name).includes(filter);
    // New rows (every clock frame, live poll or player frame) keep the reader's page; the data source moves a page
    // past the new end back to the last one. Only a new filter starts again at page 1.
    let lastFilter: string | undefined;
    effect(() => {
      this.byName(); // re-sorts once the country's collation arrives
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
      this.dataSource.sort = this.sort() ?? null;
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

  /** Says the new page in the live region: "Page 2 of 319: places 11–20". */
  protected announcePage(event: PageEvent): void {
    this.announcement.set(
      pageAnnouncement(this.entityLabel(), event.pageIndex, event.pageSize, event.length),
    );
    this.settleRows();
  }

  /** Rows that changed in place (another page or order) settle in, so the eye sees the change (`shared/ui/motion.ts`). */
  protected settleRows(): void {
    settle(this.hostElement.nativeElement.querySelector('tbody'));
  }

  private announceFilter(query: string): void {
    this.announcement.set(
      filterAnnouncement(this.entityLabel(), query, this.matches(), this.rows().length),
    );
  }

  /** The reference says higher/lower only (no better side): the column shows arrows and those words. */
  protected readonly above = computed(() => saysHigherLower(this.reference()?.sense));
  /** The colour class of the arrow: a total of something bad is red above and green below (ADR-0097). */
  protected arrowTone(verdict: Verdict): string {
    return verdictClass(verdict, this.reference()?.sense);
  }

  /** Better or worse than the reference; null without a value, for a coverage gap or a small group (`isJudged`). */
  protected verdict(row: GeoValueRow): Verdict | null {
    const reference = this.reference();
    return reference && row.value !== null && isJudged(row.flag)
      ? verdictOf(row.value, reference.value, reference.direction)
      : null;
  }

  protected placeLinkOf(id: string) {
    return placeLink(id, this.linkTo());
  }

  protected format(value: number | null): string {
    return (
      (value !== null && categoryLabel(this.traits(), value)) ||
      formatValue(value, this.unit(), this.decimals())
    );
  }

  protected format2(value: number | null | undefined): string {
    const second = this.second();
    return second ? formatValue(value ?? null, second.unit, second.decimals) : '';
  }

  protected exportCsv(): void {
    const reference = this.reference();
    const second = this.second();
    const ranked = this.ranked();
    const categorical = isCategorical(this.traits());
    const header = [
      ...(ranked ? [`rank (1 = ${this.rankOrder()})`] : []),
      'id',
      'name',
      ...(this.showDetail() ? ['type'] : []),
      // A computed view says so in the header too (ADR-0030): "value (% change 2020–2024 (computed))".
      this.valueNote() ? `value (${this.valueNote()})` : 'value',
      // A categorical value's code, then its label (ADR-0048).
      ...(categorical ? ['value_label'] : []),
      'unit',
      'flag',
      'flag_meaning',
      ...this.inputColumns().map((c) => c.header),
      // A bivariate map's second indicator and what each colour means.
      ...(second
        ? [`value_2 (${second.label})`, 'unit_2', 'flag_2', 'flag_2_meaning', 'map_colour']
        : []),
      // Better or worse than the map's reference, as the table and the map's colours say (ADR-0015).
      ...(reference ? ['verdict', 'verdict_meaning'] : []),
      'context',
    ];
    const rows = this.rows().map((r) => {
      const verdict = this.verdict(r);
      return [
        ...(ranked ? [r.rank] : []),
        r.id,
        r.name,
        ...(this.showDetail() ? [r.detail ?? ''] : []),
        r.value,
        ...(categorical ? [r.value === null ? null : categoryLabel(this.traits(), r.value)] : []),
        this.unit(),
        r.flag?.code ?? null,
        r.flag?.described ? r.flag.label : null,
        ...this.inputColumns().map((c) => c.value(r.id)),
        ...(second
          ? [
              r.value2 ?? null,
              second.unit,
              r.flag2?.code ?? null,
              r.flag2?.described ? r.flag2.label : null,
              r.colour?.text ?? null,
            ]
          : []),
        ...(reference ? [verdict, verdict ? comparisonText(verdict, reference) : null] : []),
        this.exportContext(),
      ];
    });
    downloadCsv(`${slug(this.exportName())}.csv`, header, rows, [
      ...this.exportNotes(),
      ...this.notes(),
    ]);
  }
}
