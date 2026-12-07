import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';

/**
 * The switch at the top of the Correlation (2D) tab between the two-indicator chart and the matrix of many pairs
 * (wave 20b, agent A3). The page owns the URL (`cview`); this only asks.
 */
@Component({
  selector: 'lx-matrix-view-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonToggleModule],
  template: `
    <mat-button-toggle-group
      class="switch"
      [value]="matrix() ? 'matrix' : 'pair'"
      (change)="matrixChange.emit($event.value === 'matrix')"
      aria-label="Correlation view"
      i18n-aria-label="
        Accessible name of the switch between the two-indicator chart and the
        matrix@@matrix.switch.aria"
      hideSingleSelectionIndicator
    >
      <mat-button-toggle
        value="pair"
        i18n="Switch option; one pair of indicators as a chart@@matrix.switch.pair"
        >Two indicators</mat-button-toggle
      >
      <mat-button-toggle
        value="matrix"
        i18n="
          Switch option; many indicators at once as a grid of coefficients@@matrix.switch.matrix"
        >Matrix of many</mat-button-toggle
      >
    </mat-button-toggle-group>
  `,
  styles: ':host { display: block; margin-bottom: 12px; }',
})
export class MatrixViewSwitchComponent {
  readonly matrix = input(false);
  readonly matrixChange = output<boolean>();
}
