import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../../core/i18n/format';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { tabQuery } from '../../place-tabs';
import { FingerprintDot, FingerprintRow } from '../place-overview';

/**
 * The place's fingerprint on its Overview (2026-12-09): per category, every ranked value as a dot at its published
 * percentile, the top and bottom tenth shaded, the counts beside. The dots are for the pointer: each shows a hover
 * card (the indicator, its dataset, the value, how it compares, its rank) and opens its value on the dataset's page
 * (2026-12-11). They stay out of the tab order (hundreds of stops); the row's link says the same in words and opens
 * the category's tab, where every value is a row.
 */
@Component({
  selector: 'lx-place-fingerprint',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  templateUrl: './place-fingerprint.component.html',
  styleUrl: './place-fingerprint.component.scss',
})
export class PlaceFingerprintComponent {
  readonly rows = input.required<readonly FingerprintRow[]>();
  /** Every ranked value, all rows counted. */
  readonly ranked = input(0);
  /** The places of the level in the plural, e.g. "counties". */
  readonly places = input('');

  protected readonly tabQuery = tabQuery;
  protected readonly formatCount = (n: number): string => formatNumber(n);
  /** The dot under the pointer, whose card is shown. */
  protected readonly active = signal<FingerprintDot | null>(null);

  protected leave(dot: FingerprintDot): void {
    if (this.active() === dot) {
      this.active.set(null);
    }
  }

  protected inRow(row: FingerprintRow, dot: FingerprintDot): boolean {
    return row.dots.includes(dot);
  }

  /** Where a dot sits up and down (one of three lanes), so close values do not hide each other. */
  protected lane(index: number): number {
    return (index % 3) - 1;
  }

  protected fingerprintRowLabel(name: string, ranked: number, top: number, bottom: number): string {
    const n = formatNumber(ranked);
    const t = formatNumber(top);
    const b = formatNumber(bottom);
    return $localize`:Accessible text of one category's row of a place's fingerprint chart; NAME is the category, then how many ranked values, how many in the top 10% and in the bottom 10%@@placeOverview.fingerprint.rowLabel:${name}:name:. Ranked values: ${n}:count:; in the top 10%: ${t}:top:; in the bottom 10%: ${b}:bottom:`;
  }
}
