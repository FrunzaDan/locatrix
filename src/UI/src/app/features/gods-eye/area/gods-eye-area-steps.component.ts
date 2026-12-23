import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { greatCircleKm } from './area-geometry';
import { kmText } from './area-map';
import { GodsEyeArea } from './gods-eye-area.service';

/**
 * How to draw with the tool that is on: a one-line hint and buttons for the keyboard and touch (add the map's centre,
 * finish, remove the last point, stop); nothing while no tool is on. In the layer panel's drawing tools and, while that
 * panel is closed, over the map (a tool can also be started by a key or the command box).
 */
@Component({
  selector: 'lx-gods-eye-area-steps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton],
  templateUrl: './gods-eye-area-steps.component.html',
  styleUrl: './gods-eye-area-steps.component.scss',
  host: { '(keydown.escape)': 'onEscape($event)' },
})
export class GodsEyeAreaStepsComponent {
  protected readonly area = inject(GodsEyeArea);
  private readonly viewport = inject(GodsEyeViewport);

  /** Drawing ended by one of the buttons here, which go with it: focus needs another place. */
  readonly drawingDone = output<void>();

  /** How to draw with the tool on, in one line. */
  protected readonly hint = computed(() => {
    switch (this.area.tool()) {
      case 'circle':
        return this.area.draft().length === 0
          ? $localize`:Hint of the circle tool before its centre is set@@area.hint.circleCentre:Click the centre, then a point on the edge.`
          : $localize`:Hint of the circle tool after its centre is set@@area.hint.circleEdge:Click a point on the edge to set the radius.`;
      case 'polygon':
        return $localize`:Hint of the polygon tool@@area.hint.polygon:Click each corner; click the first corner, double-click or press Enter to finish (3 corners at least). Backspace removes the last.`;
      case 'measure':
        return $localize`:Hint of the measure tool@@area.hint.measure:Click each point; double-click or press Enter to finish.`;
      case 'around':
        return $localize`:Hint of the tool that lists what is around a point@@area.hint.around:Click any point of the map to list the nearest hospital, stop, school and more.`;
      default:
        return null;
    }
  });

  /** The circle's radius to the mouse while its edge is chosen (mouse only; straight line). */
  protected readonly liveRadius = computed(() => {
    const centre = this.area.tool() === 'circle' ? this.area.draft()[0] : undefined;
    // The pointer is read only while the edge is chosen: other mouse moves do no work here.
    const cursor = centre ? this.viewport.cursor() : null;
    return centre && cursor ? kmText(greatCircleKm(centre, cursor)) : null;
  });

  /** Finish is offered for a polygon of 3 corners or more and a measure of 2 points or more. */
  protected readonly canFinish = computed(() => {
    switch (this.area.tool()) {
      case 'polygon':
        return this.area.draft().length >= 3;
      case 'measure':
        return this.area.measurePoints().length >= 2;
      default:
        return false;
    }
  });

  protected readonly canUndo = computed(() =>
    this.area.tool() === 'measure'
      ? this.area.measurePoints().length > 0
      : this.area.draft().length > 0,
  );

  protected finish(): void {
    this.area.finish();
    this.tellDone();
  }

  protected stop(): void {
    this.area.onKey('escape');
    this.tellDone();
  }

  protected onEscape(event: Event): void {
    if (this.area.drawing()) {
      event.preventDefault();
      this.stop();
    }
  }

  private tellDone(): void {
    if (!this.area.drawing()) {
      this.drawingDone.emit();
    }
  }
}
