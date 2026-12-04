import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  ColorClass,
  ColorScale,
  comparisonText,
  Verdict,
  verdictClass,
  verdictIcon,
} from '../../utils/color-scale';
import { IconComponent } from '../icon/icon.component';
import { upperFirst } from '../../utils/coverage-gaps';
import { IconName } from '../../constants/icons.constants';

interface LegendGroup {
  readonly verdict: Verdict;
  readonly label: string;
  readonly icon: IconName | null;
  readonly tone: string;
  readonly classes: readonly ColorClass[];
}

/**
 * Class legend for a choropleth: swatch + value range per class, plus "no data" and, when some values are coverage
 * gaps (ADR-0027), a hatched entry with the flag's label. For a scale that says better or worse
 * than a reference, the classes are grouped under "Better than …" / "Worse than …" with an icon, so the meaning never
 * rests on colour alone.
 */
@Component({
  selector: 'lx-map-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './map-legend.component.html',
  styleUrl: './map-legend.component.scss',
})
export class MapLegendComponent {
  readonly scale = input.required<ColorScale>();
  readonly title = input('');
  readonly format = input<(value: number) => string>((v) => String(v));

  /** The legend entry of coverage-gap places ("None mapped in OpenStreetMap", ADR-0027); null when none. */
  protected readonly gapLabel = computed(() => {
    const gap = this.scale().gap;
    return gap ? upperFirst(gap.label) : null;
  });

  protected readonly groups = computed<LegendGroup[]>(() => {
    const scale = this.scale();
    const reference = scale.reference;
    if (!reference) {
      return [];
    }
    return (['better', 'same', 'worse'] as const)
      .map((verdict) => ({
        verdict,
        label: comparisonText(verdict, reference),
        icon: verdictIcon(verdict, reference.sense) as IconName | null,
        tone: verdictClass(verdict, reference.sense),
        classes: scale.classes.filter((c) => c.verdict === verdict),
      }))
      .filter((g) => g.classes.length > 0);
  });
}
