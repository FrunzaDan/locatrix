import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../../ui/icon/icon.component';

/**
 * The legend's line for the small arrow on a moving point (`MapFeatureLayer.headingBy`, ADR-0109): the content of a
 * legend entry. The arrow points along the timetable's way to the next stop; it is no measured heading.
 */
@Component({
  selector: 'lx-heading-key',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    <lx-icon name="arrow_drop_up" [size]="18" />
    @if (alongTrack()) {
      <span
        i18n="
          Legend of the scheduled trains and city vehicles, the small arrow on a moving one that
          runs along its drawn route@@overlayKinds.arrowTrack"
        >Arrow: the way to the next stop, along its route</span
      >
    } @else {
      <span
        i18n="
          Legend of the scheduled trains and city vehicles, the small arrow on a moving
          one@@overlayKinds.arrow"
        >Arrow: the way to the next stop</span
      >
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    lx-icon {
      flex: none;
    }
  `,
})
export class HeadingKeyComponent {
  /** The vehicles run along their drawn tracks, so the arrow turns with the track. */
  readonly alongTrack = input(false);
}
