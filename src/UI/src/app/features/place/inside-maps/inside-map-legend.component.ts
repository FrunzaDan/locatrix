import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { ColorScale } from '../../../shared/colour/color-scale';
import { compactLegend } from '../../../shared/colour/compact-legend';
import { IconComponent } from '../../../shared/ui/icon/icon.component';

/**
 * The compact legend under a small map of the places inside: the colours with their words (against a reference) or the
 * lowest to the highest value, then the no-data grey. Categorical scales have no classes and draw no legend.
 */
@Component({
  selector: 'lx-inside-map-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    @if (legend(); as l) {
      <div
        class="legend"
        role="group"
        aria-label="Legend"
        i18n-aria-label="
          Accessible name of the legend under a small map of the places inside a
          place@@placeInside.legend.label"
      >
        @for (g of l.groups; track $index; let first = $first) {
          <span class="group">
            @if (l.kind === 'reference' && first) {
              @if (g.icon; as icon) {
                <lx-icon [class]="g.tone" [name]="icon" [size]="14" />
              }
              <span>{{ g.label }}</span>
            }
            <span class="ramp" aria-hidden="true">
              @for (s of g.swatches; track $index) {
                <span class="swatch" [style.background]="ink(s.color)"></span>
              }
            </span>
            @if (l.kind === 'reference' && !first) {
              <span>{{ g.label }}</span>
              @if (g.icon; as icon) {
                <lx-icon [class]="g.tone" [name]="icon" [size]="14" />
              }
            }
            @if (l.kind === 'range') {
              <span class="lx-num">{{ g.label }}</span>
            }
          </span>
        }
        <span class="group">
          <span
            class="swatch"
            [style.background]="ink(scale().noDataColor)"
            aria-hidden="true"
          ></span>
          <span
            i18n="
              Legend entry under a small map for places without a value@@placeInside.legend.noData"
            >No data</span
          >
        </span>
      </div>
    }
  `,
  styles: `
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      font-size: var(--lx-fs-sm);
      color: var(--lx-text-secondary);
    }
    .group,
    .ramp {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .ramp {
      gap: 0;
    }
    .swatch {
      display: inline-block;
      width: 12px;
      height: 10px;
    }
    .group > .swatch {
      border-radius: var(--lx-radius-xs);
    }
  `,
})
export class InsideMapLegendComponent {
  readonly scale = input.required<ColorScale>();
  readonly format = input.required<(value: number) => string>();

  private readonly theme = inject(COLOR_THEME);
  protected readonly legend = computed(() => compactLegend(this.scale(), this.format()));

  protected ink(color: string): string {
    return themedColor(color, this.theme());
  }
}
