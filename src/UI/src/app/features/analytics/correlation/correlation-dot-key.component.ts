import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CorrelationExamples } from './correlation-examples.service';
import { CorrelationChart } from './correlation-chart.service';

/**
 * The keys under a correlation chart, in words: the 45° line of a two-source example, the dot sizes by population (2D),
 * and what the dots' colours compare (better/worse, or higher/lower without a direction). None while the next case loads.
 */
@Component({
  selector: 'lx-correlation-dot-key',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './correlation-dot-key.component.html',
  styleUrl: './correlation-dot-key.component.scss',
})
export class CorrelationDotKeyComponent {
  private readonly chart = inject(CorrelationChart);

  protected readonly holding = this.chart.holding;
  protected readonly sizeKey = this.chart.sizeKey;
  protected readonly bubbleRating = this.chart.bubbleRating;
  protected readonly identity = inject(CorrelationExamples).identity;
}
