import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatNumber } from '../../utils/format';
import { BIVARIATE } from '../../utils/palette';

const LOW = $localize`:Bivariate legend, the lowest class of a variable (low values)@@maps.bivariateLegend.low:Low`;
const MIDDLE = $localize`:Bivariate legend, the middle class of a variable@@maps.bivariateLegend.middle:Middle`;
const HIGH = $localize`:Bivariate legend, the highest class of a variable (high values)@@maps.bivariateLegend.high:High`;
const ALL = $localize`:Bivariate legend, the only class of a variable whose values are all tied@@maps.bivariateLegend.all:All`;

/**
 * Legend of a 3 × 3 bivariate map: the colour grid with the first variable growing to the right and the second
 * upwards, and the value range of every third written out for both.
 */
@Component({
  selector: 'lx-bivariate-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bivariate-legend.component.html',
  styleUrl: './bivariate-legend.component.scss',
})
export class BivariateLegendComponent {
  readonly xLabel = input.required<string>();
  readonly yLabel = input.required<string>();
  readonly xRanges = input.required<readonly (readonly [number, number])[]>();
  readonly yRanges = input.required<readonly (readonly [number, number])[]>();
  readonly count = input(0);
  readonly formatX = input<(value: number) => string>((v) => String(v));
  readonly formatY = input<(value: number) => string>((v) => String(v));

  /** Top row first: high values of the second variable. */
  protected readonly rows = [2, 1, 0];
  protected readonly cols = [0, 1, 2];

  /** The count of places with both values, grouped the build's way. */
  protected readonly countText = computed(() => formatNumber(this.count()));

  protected readonly ariaLabel = computed(
    () =>
      $localize`:Accessible name of the bivariate colour grid; x and y are indicator names@@maps.bivariateLegend.gridName:Colour grid: ${this.xLabel()}:x: increases to the right, ${this.yLabel()}:y: increases upwards; dark blue means both are high.`,
  );

  /** Ties can leave fewer than three classes: label them by what they are. */
  protected classLabel(index: number, classes: number): string {
    const labels = classes >= 3 ? [LOW, MIDDLE, HIGH] : classes === 2 ? [LOW, HIGH] : [ALL];
    return labels[index] ?? '';
  }

  protected color(row: number, col: number): string {
    return BIVARIATE[row * 3 + col];
  }
}
