import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { ColorScale } from '../../../shared/colour/color-scale';
import { IconComponent } from '../../../shared/ui/icon/icon.component';

const LEGEND_ID = 'gods-eye-legend';

/**
 * The map's legend on a narrow screen, folded to a button with its colours: open, it covers most of the country, so it
 * opens on request. The legend is the page's (projected) and scrolls where the room above the timeline ends.
 */
@Component({
  selector: 'lx-gods-eye-legend-fold',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton],
  template: `
    <div class="button">
      <button
        matButton
        type="button"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="open() ? id : null"
        (click)="open.set(!open())"
      >
        <lx-icon name="legend_toggle" matButtonIcon />
        <ng-container
          i18n="
            Button over God's Eye on a phone that shows or hides the map's
            legend@@godsEye.page.legend"
          >Legend</ng-container
        >
        <span class="ramp" aria-hidden="true">
          @for (color of colors(); track $index) {
            <span class="swatch" [style.background]="color"></span>
          }
        </span>
      </button>
    </div>
    @if (open()) {
      <div class="legend" [id]="id"><ng-content /></div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
      min-height: 0;
    }
    .button {
      flex: none;
      padding: 3px;
      border: 1px solid var(--lx-border);
      border-radius: var(--lx-radius-md);
      background: var(--lx-panel-solid);
      box-shadow: var(--lx-shadow-sm);
      pointer-events: auto;
    }
    .legend {
      min-height: 0;
      overflow-y: auto;
      border-radius: var(--lx-radius-md);
      background: var(--lx-panel-solid);
      pointer-events: auto;
    }
    .ramp {
      display: inline-flex;
      margin-inline-start: 8px;
      vertical-align: middle;
    }
    .swatch {
      width: 10px;
      height: 10px;
    }
  `,
})
export class GodsEyeLegendFoldComponent {
  /** The map's scale; null on a map of two indicators, whose colours make no line. */
  readonly scale = input<ColorScale | null>(null);
  readonly open = model(false);

  protected readonly id = LEGEND_ID;
  private readonly theme = inject(COLOR_THEME);
  /** The legend's colours in its own order. */
  protected readonly colors = computed(() =>
    (this.scale()?.classes ?? []).map((c) => themedColor(c.color, this.theme())),
  );
}
