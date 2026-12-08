import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { formatNumber } from '../../../core/i18n/format';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { areaKm2, greatCircleKm } from './area-geometry';
import { km2Text, kmText } from './area-map';
import { AreaTool, GodsEyeArea } from './gods-eye-area.service';

/** A tool's button. */
interface ToolButton {
  readonly tool: AreaTool;
  readonly label: string;
  readonly icon: 'circle' | 'pentagon' | 'polyline';
}

const TOOLS: readonly ToolButton[] = [
  {
    tool: 'circle',
    label: $localize`:Button of God's Eye's drawing tools, draws a circle on the map@@area.tools.circle:Circle`,
    icon: 'circle',
  },
  {
    tool: 'polygon',
    label: $localize`:Button of God's Eye's drawing tools, draws a polygon on the map@@area.tools.polygon:Polygon`,
    icon: 'pentagon',
  },
  {
    tool: 'measure',
    label: $localize`:Button of God's Eye's drawing tools, measures a straight-line distance on the map@@area.tools.measure:Measure`,
    icon: 'polyline',
  },
];

/**
 * The layer panel's drawing tools (wave C, ADR-0075): Circle, Polygon, Measure (one at a time, `aria-pressed`) and
 * Clear; a one-line hint of how to draw and finish, with buttons for the keyboard (add the map's centre, finish, remove
 * the last point, stop); the measured legs and total, said to be straight lines; the area drawn and a button to its
 * report. Escape here, or on the focused map, stops drawing. One polite status says each drawing step once.
 */
@Component({
  selector: 'lx-gods-eye-area-tools',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton],
  templateUrl: './gods-eye-area-tools.component.html',
  styleUrl: './gods-eye-area-tools.component.scss',
  host: { '(keydown.escape)': 'onEscape($event)' },
})
export class GodsEyeAreaToolsComponent {
  protected readonly area = inject(GodsEyeArea);
  private readonly viewport = inject(GodsEyeViewport);
  protected readonly tools = TOOLS;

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

  /** The measured legs and the total; null before two points. */
  protected readonly measure = computed(() => {
    const m = this.area.measured();
    return m.legs.length > 0
      ? { legs: m.legs.map((km) => kmText(km)), total: kmText(m.totalKm) }
      : null;
  });

  /** "Circle, radius 12.4 km · 482.9 km²" or "Polygon, 5 corners · 482.9 km²". */
  protected readonly shapeLine = computed(() => {
    const shape = this.area.shape();
    if (!shape) {
      return null;
    }
    const size = km2Text(areaKm2(shape));
    return shape.kind === 'circle'
      ? $localize`:God's Eye's drawing tools, the circle drawn and its area, e.g. "Circle, radius 12.4 km · 482.9 km²"@@area.tools.circleDrawn:Circle, radius ${kmText(shape.radiusKm)}:radius: · ${size}:area:`
      : $localize`:God's Eye's drawing tools, the polygon drawn and its area, e.g. "Polygon, 5 corners · 482.9 km²"@@area.tools.polygonDrawn:Polygon, ${formatNumber(shape.ring.length)}:corners: corners · ${size}:area:`;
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

  protected onEscape(event: Event): void {
    if (this.area.drawing()) {
      event.preventDefault();
      this.area.onKey('escape');
    }
  }
}
