import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { formatNumber } from '../../../core/i18n/format';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { areaKm2 } from './area-geometry';
import { km2Text, kmText } from './area-map';
import { AreaTool, GodsEyeArea } from './gods-eye-area.service';
import { GodsEyeAreaStepsComponent } from './gods-eye-area-steps.component';

/** A tool's button. */
interface ToolButton {
  readonly tool: AreaTool;
  readonly label: string;
  readonly icon: 'circle' | 'pentagon' | 'polyline' | 'near_me';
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
  {
    tool: 'around',
    label: $localize`:Button of God's Eye's drawing tools, lists the nearest hospital, stop, school and so on around a point clicked@@area.tools.around:What is around here`,
    icon: 'near_me',
  },
];

/**
 * The layer panel's drawing tools (wave C, ADR-0075): Circle, Polygon, Measure, What is around here (one at a
 * time, `aria-pressed`) and Clear; how to draw and finish (`GodsEyeAreaStepsComponent`); the measured legs and total, said to be straight lines;
 * the area drawn and a button to its report. Escape here, or on the focused map, stops drawing. The page's polite status
 * says each drawing step once.
 */
@Component({
  selector: 'lx-gods-eye-area-tools',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GodsEyeAreaStepsComponent, IconComponent, MatButton],
  templateUrl: './gods-eye-area-tools.component.html',
  styleUrl: './gods-eye-area-tools.component.scss',
  host: { '(keydown.escape)': 'onEscape($event)' },
})
export class GodsEyeAreaToolsComponent {
  protected readonly area = inject(GodsEyeArea);
  protected readonly tools = TOOLS;
  /** The first tool's button: where focus goes when the button that ended the drawing is gone. */
  private readonly toolButton = viewChild('toolButton', { read: ElementRef<HTMLElement> });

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

  protected focusTools(): void {
    this.toolButton()?.nativeElement.focus();
  }

  protected onEscape(event: Event): void {
    if (this.area.drawing()) {
      event.preventDefault();
      this.area.onKey('escape');
    }
  }
}
