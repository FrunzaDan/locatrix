import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatPaginator, MatPaginatorIntl, PageEvent } from '@angular/material/paginator';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import {
  pageAnnouncement,
  quietPaginatorRange,
  TablePaginatorIntl,
} from '../../core/i18n/paginator-intl';
import { PlacePreviewDirective } from '../../shared/place-preview/place-preview.directive';
import { MorphLinkDirective } from '../../shared/ui/view-transition/view-transition.directives';
import { PointsAtDirective } from '../../shared/pointed-place/points-at.directive';

/** A place inside the page's place, linked to its own page. */
export interface ChildPlace {
  readonly id: string;
  readonly name: string;
}

/**
 * The places of one level inside a place ("Municipalities in Cluj"), each linked to its place page, a page at a time.
 * The paginator is named after the caption (`TablePaginatorIntl`) and the table's live region says page changes.
 */
@Component({
  selector: 'lx-place-children-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PointsAtDirective,
    MorphLinkDirective,
    PlacePreviewDirective,
    MatTableModule,
    MatPaginator,
    RouterLink,
  ],
  providers: [TablePaginatorIntl, { provide: MatPaginatorIntl, useExisting: TablePaginatorIntl }],
  templateUrl: './place-children-table.component.html',
  styleUrl: './place-children-table.component.scss',
})
export class PlaceChildrenTableComponent {
  readonly caption = input.required<string>();
  /** The rows' noun in a sentence ("municipalities"). */
  readonly noun = input.required<string>();
  readonly places = input.required<readonly ChildPlace[]>();
  readonly pageSize = input(15);

  protected readonly columns = ['name'];
  protected readonly dataSource = new MatTableDataSource<ChildPlace>([]);
  protected readonly announcement = signal('');
  protected readonly paginatorLabel = computed(() => {
    const caption = this.caption();
    return $localize`:Accessible name of the paginator of the places inside a place, e.g. Municipalities in Cluj, pages@@placePage.childrenTable.pages:${caption}:caption:, pages`;
  });

  private readonly intl = inject(TablePaginatorIntl);
  private readonly paginator = viewChild(MatPaginator);
  private readonly paginatorElement = viewChild(MatPaginator, { read: ElementRef });

  constructor() {
    effect(() => this.intl.name(this.caption(), this.noun()));
    effect(() => {
      this.dataSource.data = [...this.places()];
      this.dataSource.paginator = this.paginator() ?? null;
    });
    afterRenderEffect(() => {
      const element = this.paginatorElement()?.nativeElement as HTMLElement | undefined;
      if (element) {
        quietPaginatorRange(element);
      }
    });
  }

  /** Says the new page in the live region: "Page 2 of 6: municipalities 16–30". */
  protected announcePage(event: PageEvent): void {
    this.announcement.set(
      pageAnnouncement(this.noun(), event.pageIndex, event.pageSize, event.length),
    );
  }
}
