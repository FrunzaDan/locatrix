import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { OverlayGeometry } from '../../../interfaces/catalog';
import { MapMarkerComponent } from '../../../shared/map/map-marker/map-marker.component';
import { OverlayMark } from './icon-gallery';

/** A layer's mark as its legend shows it: the point with its icon, a stroke or a patch of its colour. */
@Component({
  selector: 'lx-overlay-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MapMarkerComponent],
  template: `
    @if (geometry() === 'point' || mark().icon) {
      <lx-map-marker [color]="mark().color" [icon]="mark().icon" />
    } @else {
      <span
        aria-hidden="true"
        [class]="geometry() === 'line' ? 'line' : 'area'"
        [style.background]="ink()"
      ></span>
    }
  `,
  styles: `
    span {
      display: inline-block;
      vertical-align: middle;
      width: 16px;
      border-radius: var(--lx-radius-xs);
    }
    .line {
      height: 3px;
    }
    .area {
      height: 12px;
      opacity: 0.75;
    }
  `,
})
export class OverlayMarkComponent {
  readonly mark = input.required<OverlayMark>();
  readonly geometry = input.required<OverlayGeometry>();
  private readonly theme = inject(COLOR_THEME);
  protected readonly ink = computed(() => themedColor(this.mark().color, this.theme()));
}
