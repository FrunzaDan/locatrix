import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IconName } from '../../../../core/config/icons.constants';
import { formatNumber } from '../../../../core/i18n/format';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { placeLink, AppLink } from '../../../../shared/url/app-links';
import { PlaceValue } from '../dataset-overview';
import { PlaceNames } from '../../../../shared/geography/place-names';
import { IndicatorRef } from '../../../../interfaces/catalog';
import { PointsAtDirective } from '../../../../shared/pointed-place/points-at.directive';

/** How a value compares with the map's reference, in colour, icon and words; null without a cited direction. */
export interface EndTone {
  readonly cls: string;
  readonly icon: IconName | null;
  readonly words: string;
}

/** A row as drawn: the place, its position, its value and how it compares. */
interface EndRow {
  readonly id: string;
  readonly name: string;
  readonly position: number;
  readonly value: string;
  /** 0–1 of the largest value listed, for the bar; null when a value is negative (no bar then). */
  readonly share: number | null;
  readonly tone: EndTone | null;
  /** The bar's fill: the value's colour on the map. */
  readonly color: string;
}

/**
 * The places with the highest and the lowest published values (UX wave 3): each a link to its page, its position
 * among the places with a value, its value and a bar. Colours and words of better or worse only when the indicator
 * has a direction and the map has a reference (`tone`); the page shows none of this for a sensitive or categorical
 * indicator (ADR-0048).
 */
@Component({
  selector: 'lx-dataset-ends',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PointsAtDirective, IconComponent, NgTemplateOutlet, RouterLink],
  templateUrl: './dataset-ends.component.html',
  styleUrl: './dataset-ends.component.scss',
})
export class DatasetEndsComponent {
  /** The indicator shown: a place opens at its value of it. */
  readonly indicator = input<IndicatorRef | null>(null);
  readonly top = input.required<readonly PlaceValue[]>();
  readonly bottom = input.required<readonly PlaceValue[]>();
  /** How many places have a value (the last position). */
  readonly total = input.required<number>();
  readonly format = input.required<(value: number) => string>();
  readonly tone = input<(value: number) => EndTone | null>(() => null);
  /** A value's colour on the map, in the theme on screen. */
  readonly color = input.required<(value: number) => string>();

  private readonly placeNames = inject(PlaceNames);

  private readonly largest = computed(() =>
    Math.max(0, ...[...this.top(), ...this.bottom()].map((p) => Math.abs(p.value))),
  );
  private readonly anyNegative = computed(() =>
    [...this.top(), ...this.bottom()].some((p) => p.value < 0),
  );
  protected readonly topRows = computed(() => this.top().map((p, i) => this.row(p, i + 1)));
  protected readonly bottomRows = computed(() =>
    this.bottom().map((p, i) => this.row(p, this.total() - i)),
  );

  private row(p: PlaceValue, position: number): EndRow {
    const largest = this.largest();
    return {
      id: p.id,
      name: this.placeNames.name(p.id),
      position,
      value: this.format()(p.value),
      share: this.anyNegative() || largest === 0 ? null : p.value / largest,
      tone: this.tone()(p.value),
      color: this.color()(p.value),
    };
  }

  protected link(id: string): AppLink {
    return placeLink(id, this.indicator());
  }

  protected number(n: number): string {
    return formatNumber(n);
  }
}
