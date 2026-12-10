import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../../core/i18n/format';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { tabQuery } from '../../place-tabs';
import { VersusFingerprintRow } from '../versus';

/**
 * The two places' fingerprints on the same lanes (the Overview's `lx-place-fingerprint`, for two): per category, every
 * ranked value of A as a circle above the middle of the lane and of B as a square below it, at its published
 * percentile; the top and bottom tenth shaded; each place's counts beside, in words for screen readers.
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

  protected readonly tabQuery = tabQuery;
  protected readonly count = (n: number): string => formatNumber(n);

  protected rowLabel(row: VersusFingerprintRow): string {
    const name = row.name;
    const a = this.nameA();
    const b = this.nameB();
    const at = formatNumber(row.counts.a.top);
    const ab = formatNumber(row.counts.a.bottom);
    const bt = formatNumber(row.counts.b.top);
    const bb = formatNumber(row.counts.b.bottom);
    return $localize`:Accessible text of one category's row of two places' fingerprints; NAME is the category, then for each place how many values sit in the top and bottom tenth@@placeVersus.fingerprint.rowLabel:${name}:name:: ${a}:placeA: ${at}:topA: in the top tenth and ${ab}:bottomA: in the bottom tenth; ${b}:placeB: ${bt}:topB: in the top tenth and ${bb}:bottomB: in the bottom tenth`;
  }
}
