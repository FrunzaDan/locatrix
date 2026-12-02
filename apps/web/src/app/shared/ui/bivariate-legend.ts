import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BIVARIATE } from '../util/palette';

/**
 * Legend of a 3 × 3 bivariate map: the colour grid with the first variable growing to the right and the second
 * upwards, and the value range of every third written out for both.
 */
@Component({
  selector: 'lx-bivariate-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="body">
      <div class="grid" role="img" [attr.aria-label]="ariaLabel()">
        @for (row of rows; track row) {
          @for (col of cols; track col) {
            <span class="cell" [style.background]="color(row, col)"></span>
          }
        }
      </div>
      <dl>
        <dt><span class="arrow">→</span> {{ xLabel() }}</dt>
        @for (r of xRanges(); track $index) {
          <dd>
            {{ classLabel($index, xRanges().length) }}: {{ formatX()(r[0]) }} –
            {{ formatX()(r[1]) }}
          </dd>
        }
        <dt><span class="arrow">↑</span> {{ yLabel() }}</dt>
        @for (r of yRanges(); track $index) {
          <dd>
            {{ classLabel($index, yRanges().length) }}: {{ formatY()(r[0]) }} –
            {{ formatY()(r[1]) }}
          </dd>
        }
      </dl>
    </div>
    <p>Each variable is split into thirds over the {{ count() }} places that have both values.</p>
  `,
  styles: `
    :host {
      display: block;
      font-size: 12px;
      color: var(--lx-text-secondary);
    }
    .body {
      display: flex;
      gap: 12px;
      align-items: flex-start;
    }
    .grid {
      flex: none;
      display: grid;
      grid-template-columns: repeat(3, 18px);
      gap: 2px;
      padding: 4px 0 0 4px;
      border-left: 2px solid var(--lx-text-secondary);
      border-bottom: 2px solid var(--lx-text-secondary);
    }
    .cell {
      width: 18px;
      height: 18px;
      border-radius: 2px;
    }
    dl {
      margin: 0;
    }
    dt {
      margin-top: 4px;
      font-weight: 600;
      color: var(--lx-text);
    }
    dt:first-child {
      margin-top: 0;
    }
    dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
    }
    .arrow {
      color: var(--lx-text-secondary);
    }
    p {
      margin: 6px 0 0;
    }
  `,
})
export class BivariateLegend {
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
