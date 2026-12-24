import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { formatNumber } from '../../../core/i18n/format';
import { formatLocale } from '../../../core/i18n/locale';
import { valueOf } from '../../../core/stores/resource-value';
import { whenVisible } from '../when-visible';
import {
  ChamberMembers,
  creditLine,
  CreditLine,
  LegislatureMembers,
  placeRepresentation,
  readDate,
} from './representation';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';

/**
 * The deputies and senators elected in the place's constituency (ADR-0048, `representation/<CC>.json`): on a county page
 * its own, on a lower level page its county's, labelled as such. One headed group per chamber; its latest legislature is
 * open, the older ones are behind a disclosure; members by name (no ranking or sorting by a counter), each name linking to the chamber's own page, the
 * counters worded as the chamber's records, and each chamber's credit with the date its pages were read. Nothing is
 * shown where the country publishes no file or the place is no constituency.
 */
@Component({
  selector: 'lx-place-representation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ScrollHintDirective, NgTemplateOutlet, IconComponent],
  templateUrl: './place-representation.component.html',
  styleUrl: './place-representation.component.scss',
})
export class PlaceRepresentationComponent {
  /** The place's id and its ancestors' ids, nearest first: the first one that is a constituency is shown. */
  readonly placeIds = input.required<readonly string[]>();

  private readonly dataSource = inject(LocatrixDataSource);
  private readonly geography = inject(GeographyStore);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;
  /** Whether the section has neared the viewport: the file (about 70 kB gzipped) loads then, not in a hidden tab. */
  private readonly near = signal(false);
  private readonly file = rxResource({
    params: () => (this.near() ? this.countryCode : undefined),
    stream: ({ params }) => this.dataSource.representation(params),
  });

  protected readonly view = computed(() => {
    const artifact = valueOf(this.file);
    return artifact ? placeRepresentation(artifact, this.placeIds(), formatLocale()) : undefined;
  });
  protected readonly chambers = computed(() => this.view()?.chambers ?? []);
  protected readonly county = computed(() => {
    const id = this.view()?.placeId;
    return (
      (id ? this.geography.entity(id)?.name : undefined) ??
      this.chambers()[0]?.legislatures[0]?.constituency.name ??
      ''
    );
  });
  /** Whether the place is the only one of its constituency (Bucharest): the members are then its own. */
  protected readonly onlyPlaceOfCounty = computed(() => {
    const id = this.view()?.placeId;
    return !!id && this.geography.children(id).length === 1;
  });
  protected readonly readOn = computed(() => {
    const date = valueOf(this.file)?.readOn;
    return date ? readDate(date, formatLocale()) : '';
  });

  protected latest(chamber: ChamberMembers): LegislatureMembers {
    return chamber.legislatures[0];
  }

  protected earlier(chamber: ChamberMembers): readonly LegislatureMembers[] {
    return chamber.legislatures.slice(1);
  }

  /** The credit of the chamber at `index` (the file lists its sources in the chambers' order). */
  protected credit(index: number): CreditLine | undefined {
    return creditLine(valueOf(this.file)?.credits, index);
  }

  protected years(item: LegislatureMembers): string {
    const { start, end } = item.legislature;
    return end ? `${start}–${end}` : `${start}–`;
  }

  protected count(value: number | undefined): string {
    return formatNumber(value);
  }

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => destroyRef.onDestroy(whenVisible(host, () => this.near.set(true))));
  }
}
