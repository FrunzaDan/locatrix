import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../../core/i18n/format';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { tabQuery } from '../../place-tabs';
import { FingerprintDot } from '../../overview/place-overview';
import { VersusFingerprintRow } from '../versus';

/** The mark under the pointer: its row, its place, and the other place's value of the same indicator if it has one. */
interface ActiveMark {
  readonly row: string;
  readonly side: 'a' | 'b';
  readonly dot: FingerprintDot;
  readonly other: FingerprintDot | null;
}

/**
 * The two places' fingerprints on the same lanes (the Overview's `lx-place-fingerprint`, for two): per category, every
 * ranked value of A as a circle above the middle of the lane and of B as a square below it, at its published
 * percentile; the top and bottom tenth shaded; each place's counts beside, in words for screen readers. Each mark
 * shows a hover card (the indicator, both places' values) and opens its value on the dataset's page (2026-12-11); the
 * marks stay out of the tab order, as on the Overview.
 */
@Component({
  selector: 'lx-versus-fingerprint',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  templateUrl: './versus-fingerprint.component.html',
  styleUrl: './versus-fingerprint.component.scss',
})
export class VersusFingerprintComponent {
  readonly rows = input.required<readonly VersusFingerprintRow[]>();
  readonly nameA = input.required<string>();
  readonly nameB = input.required<string>();
  /** The places of the level in the plural, e.g. "counties". */
  readonly places = input('');

  protected readonly tabQuery = tabQuery;
  protected readonly count = (n: number): string => formatNumber(n);
  protected readonly active = signal<ActiveMark | null>(null);

  protected enter(row: VersusFingerprintRow, side: 'a' | 'b', dot: FingerprintDot): void {
    const other = (side === 'a' ? row.b : row.a).find((d) => d.key === dot.key) ?? null;
    this.active.set({ row: row.id, side, dot, other });
  }

  protected leave(dot: FingerprintDot): void {
    if (this.active()?.dot === dot) {
      this.active.set(null);
    }
  }

  protected isActive(side: 'a' | 'b', dot: FingerprintDot): boolean {
    const h = this.active();
    return h !== null && h.side === side && h.dot === dot;
  }

  protected rowLabel(row: VersusFingerprintRow): string {
    const name = row.name;
    const a = this.nameA();
    const b = this.nameB();
    const at = formatNumber(row.counts.a.top);
    const ab = formatNumber(row.counts.a.bottom);
    const bt = formatNumber(row.counts.b.top);
    const bb = formatNumber(row.counts.b.bottom);
    return $localize`:Accessible text of one category's row of two places' fingerprints; NAME is the category, then for each place how many values sit in the top and bottom 10%@@placeVersus.fingerprint.rowLabel:${name}:name:: ${a}:placeA: ${at}:topA: in the top 10% and ${ab}:bottomA: in the bottom 10%; ${b}:placeB: ${bt}:topB: in the top 10% and ${bb}:bottomB: in the bottom 10%`;
  }
}
