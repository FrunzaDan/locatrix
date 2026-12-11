import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SwatchLegendComponent } from '../../../shared/map/swatch-legend/swatch-legend.component';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { themedColor } from '../../../core/theme/palette';
import { CorrelationLink } from './linked/correlation-link.service';
import { CorrelationExamples } from './correlation-examples.service';
import { CorrelationChart } from './correlation-chart.service';
import { CorrelationSelection } from './correlation-selection.service';

/**
 * The keys under a correlation chart, in words: the 45° line of a two-source example, the dot sizes by population (2D),
 * and what the dots' colours compare (better/worse, or higher/lower without a direction). None while the next case loads.
 */
@Component({
  selector: 'lx-correlation-dot-key',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwatchLegendComponent],
  templateUrl: './correlation-dot-key.component.html',
  styleUrl: './correlation-dot-key.component.scss',
})
export class CorrelationDotKeyComponent {
  private readonly chart = inject(CorrelationChart);

  protected readonly holding = this.chart.holding;
  protected readonly sizeKey = this.chart.sizeKey;
  protected readonly bubbleRating = this.chart.bubbleRating;
  protected readonly identity = inject(CorrelationExamples).identity;
  private readonly theme = inject(COLOR_THEME);
  private readonly sensitive = inject(CorrelationLink).sensitive;

  /**
   * The key's sides as swatches (hover wave, idea 2): pointing at one brings out its dots. None for sensitive data
   * (ADR-0048), whose places are not singled out across the board, and none on the 3D chart, which has no highlight.
   */
  protected readonly groups = computed(() => {
    if (this.sensitive() || this.is3d()) {
      return [];
    }
    const theme = this.theme();
    return this.chart.dotGroups().map((g) => ({
      color: themedColor(g.color, theme),
      label: g.label,
      count: g.ids.length,
      ids: g.ids,
    }));
  });
  private readonly is3d = inject(CorrelationSelection).is3d;

  protected focusGroup(at: number | null): void {
    this.chart.focusIds.set(at === null ? null : (this.groups()[at]?.ids ?? null));
  }
}
