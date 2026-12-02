import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BIVARIATE } from '../../utils/palette';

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

  protected readonly ariaLabel = computed(
    () =>
      `Colour grid: ${this.xLabel()} increases to the right, ${this.yLabel()} increases upwards; dark blue means both are high.`,
  );

  /** Ties can leave fewer than three classes: label them by what they are. */
  protected classLabel(index: number, classes: number): string {
    const labels =
      classes >= 3 ? ['Low', 'Middle', 'High'] : classes === 2 ? ['Low', 'High'] : ['All'];
    return labels[index] ?? '';
  }

  protected color(row: number, col: number): string {
    return BIVARIATE[row * 3 + col];
  }
}
