import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { formatNumber } from '../../../core/i18n/format';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { themedColor } from '../../../core/theme/palette';

const LOW = $localize`:Bivariate legend, the lowest class of a variable (low values)@@maps.bivariateLegend.low:Low`;
const MIDDLE = $localize`:Bivariate legend, the middle class of a variable@@maps.bivariateLegend.middle:Middle`;
const HIGH = $localize`:Bivariate legend, the highest class of a variable (high values)@@maps.bivariateLegend.high:High`;
const ALL = $localize`:Bivariate legend, the only class of a variable whose values are all tied@@maps.bivariateLegend.all:All`;

/** A cell of the bivariate grid: the third of the first variable (`x`, 0 low → 2 high) and of the second (`y`). */
export interface BivariateCell {
  readonly x: number;
  readonly y: number;
}

/**
 * Legend of a 3 × 3 bivariate map: the colour grid with the first variable growing to the right and the second
 * upwards, and the value range of every third written out for both. Pointing at a cell lights it and emits
 * `classHover` (null on leaving), so the page can bring out its places; the ranges in words say the same to keyboard
 * and screen-reader users.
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
  /** The colour of each cell, `y * 3 + x` (`bivariateColors`), and what the colours say. */
  readonly colors = input.required<readonly string[]>();
  readonly colorText = input.required<string>();
  readonly count = input(0);
  readonly formatX = input<(value: number) => string>((v) => String(v));
  readonly formatY = input<(value: number) => string>((v) => String(v));
  /** The cell under the pointer; null when it leaves the grid. */
  readonly classHover = output<BivariateCell | null>();
  private readonly colorTheme = inject(COLOR_THEME);
  protected readonly hot = signal<BivariateCell | null>(null);

  /** Top row first: high values of the second variable. */
  protected readonly rows = [2, 1, 0];
  protected readonly cols = [0, 1, 2];

  /** The count of places with both values, grouped the build's way. */
  protected readonly countText = computed(() => formatNumber(this.count()));

  protected readonly ariaLabel = computed(
    () =>
      $localize`:Accessible name of the bivariate colour grid; x and y are indicator names@@maps.bivariateLegend.gridName:Colour grid: ${this.xLabel()}:x: increases to the right, ${this.yLabel()}:y: increases upwards.`,
  );

  /** Ties can leave fewer than three classes: label them by what they are. */
  protected classLabel(index: number, classes: number): string {
    const labels = classes >= 3 ? [LOW, MIDDLE, HIGH] : classes === 2 ? [LOW, HIGH] : [ALL];
    return labels[index] ?? '';
  }

  protected hover(cell: BivariateCell | null): void {
    const hot = this.hot();
    if (hot?.x === cell?.x && hot?.y === cell?.y) {
      return;
    }
    this.hot.set(cell);
    this.classHover.emit(cell);
  }

  protected color(row: number, col: number): string {
    return themedColor(this.colors()[row * 3 + col], this.colorTheme());
  }
}
