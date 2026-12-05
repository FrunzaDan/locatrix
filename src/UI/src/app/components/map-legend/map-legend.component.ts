import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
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
import { IndicatorDirection } from '../../interfaces/catalog';
import { DistributionStripComponent } from '../distribution-strip/distribution-strip.component';
import { themedColor } from '../../utils/palette';
import { COLOR_THEME } from '../../services/theme.service';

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
 * rests on colour alone. Given the level's plural (`places`), it ends with a strip of every place's value and the
 * selected place on it (`lx-distribution-strip`, roadmap D3). A categorical scale (ADR-0048) lists each value's label
 * in the catalog's order and has no strip; a scale's notes (sensitivity, money basis) are said once under the title.
 */
@Component({
  selector: 'lx-map-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, DistributionStripComponent],
  templateUrl: './map-legend.component.html',
  styleUrl: './map-legend.component.scss',
})
export class MapLegendComponent {
  readonly scale = input.required<ColorScale>();
  readonly title = input('');
  readonly format = input<(value: number) => string>((v) => String(v));
  /** The values shown, for the distribution strip; the strip shows with two or more and `places`. */
  readonly values = input<ReadonlyMap<string, number>>(new Map());
  /** The level's plural in a sentence ("counties"); empty: no strip. */
  readonly places = input('');
  readonly selectedId = input<string | null>(null);
  readonly selectedName = input<string | undefined>(undefined);
  readonly direction = input<IndicatorDirection | undefined>(undefined);
  /** The theme drawn (D12): swatches show the colours the map draws ({@link themedColor}). */
  private readonly theme = inject(COLOR_THEME);

  protected ink(color: string): string {
    return themedColor(color, this.theme());
  }

  protected readonly showStrip = computed(() => {
    const gaps = this.scale().gap?.ids;
    const measured = [...this.values().keys()].filter((id) => !gaps?.has(id)).length;
    // Category codes have no distribution (ADR-0048): no strip.
    return !this.scale().categorical && !!this.places() && measured >= 2;
  });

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
