import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { iconPath } from '../../../core/config/icon-loader';
import { IconName } from '../../../core/config/icons.constants';
import { chartInk, glyphInk, mapInk, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { ICON_PX } from '../../../shared/map/choropleth-map/map-icons';
import {
  GROUP,
  groupCountText,
  groupRadius,
  HEADING_GAP,
  HEADING_SCALE,
  ICON_PER_RADIUS,
  LINE_DASH,
  LINE_ICON,
  OUTLINED_OPACITY,
  POINT_OPACITY,
  POINT_RING,
  POINTED_RING,
  SELECTED_RING,
} from '../../../shared/map/choropleth-map/marker-style';
import { FIXED_LINE_WIDTH } from '../../../shared/map/line-layer';

/** A marker in one of its states on the map. */
export interface MarkerPicture {
  readonly kind: 'point' | 'group' | 'line';
  /** The colour as the layer has it (light theme). */
  readonly color: string;
  readonly icon?: IconName | null;
  /** A point's radius as drawn, room for its icon included. */
  readonly radius?: number;
  readonly outlined?: boolean;
  readonly ring?: 'selected' | 'pointed';
  /** The way it heads, in degrees clockwise from north. */
  readonly heading?: number;
  readonly count?: number;
  readonly dashed?: boolean;
}

/** Room for the largest group and the heading arrow. */
const SIDE = 64;
const LINE_LENGTH = 120;
/** The icons' view box ("0 -960 960 960"). */
const VIEW_BOX = 960;
/** An `outlined` point's stroke. */
const OUTLINE = 2;

/**
 * A marker as the map draws it, at its real size, from the numbers the map's layers read (`marker-style.ts`). The map
 * draws rings outside a point's radius, so each stands half its width further out here.
 */
@Component({
  selector: 'lx-marker-picture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let p = picture();
    <svg
      [attr.width]="width()"
      [attr.height]="side"
      [attr.viewBox]="-width() / 2 + ' ' + -side / 2 + ' ' + width() + ' ' + side"
      aria-hidden="true"
      focusable="false"
    >
      @if (p.kind === 'line') {
        <line
          [attr.x1]="-width() / 2 + 6"
          [attr.x2]="width() / 2 - 6"
          y1="0"
          y2="0"
          stroke-linecap="round"
          stroke-opacity="0.9"
          [attr.stroke]="color()"
          [attr.stroke-width]="lineWidth"
          [attr.stroke-dasharray]="p.dashed ? dash : null"
        />
      }
      @if (heading(); as arrow) {
        <path [attr.d]="arrow.path" [attr.transform]="arrow.transform" [attr.fill]="color()" />
      }
      @if (disc(); as d) {
        <circle
          [attr.r]="d.radius"
          [attr.fill]="color()"
          [attr.fill-opacity]="p.outlined ? outlinedOpacity : d.opacity"
        />
        <circle
          fill="none"
          [attr.r]="d.radius + d.ring / 2"
          [attr.stroke]="p.outlined ? color() : separator()"
          [attr.stroke-width]="d.ring"
        />
        @if (glyph(); as g) {
          <path [attr.d]="g.path" [attr.transform]="g.transform" [attr.fill]="g.fill" />
        }
        @if (p.kind === 'group') {
          <text
            text-anchor="middle"
            dominant-baseline="central"
            [attr.font-size]="group.text"
            [attr.font-weight]="group.weight"
            [attr.fill]="ink()"
          >
            {{ countText() }}
          </text>
        }
        @if (ring(); as r) {
          <circle
            fill="none"
            [attr.r]="d.radius + r.extra + r.width / 2"
            [attr.stroke]="primary()"
            [attr.stroke-width]="r.width"
            [attr.stroke-opacity]="r.opacity"
          />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-block;
      line-height: 0;
    }
  `,
})
export class MarkerPictureComponent {
  readonly picture = input.required<MarkerPicture>();

  private readonly theme = inject(COLOR_THEME);
  protected readonly side = SIDE;
  protected readonly group = GROUP;
  protected readonly lineWidth = FIXED_LINE_WIDTH;
  protected readonly dash = LINE_DASH.map((part) => part * FIXED_LINE_WIDTH).join(' ');
  protected readonly outlinedOpacity = OUTLINED_OPACITY;

  protected readonly width = computed(() => (this.picture().kind === 'line' ? LINE_LENGTH : SIDE));
  protected readonly color = computed(() => themedColor(this.picture().color, this.theme()));
  protected readonly separator = computed(() => mapInk(this.theme()).separator);
  protected readonly primary = computed(() => chartInk(this.theme()).primary);
  protected readonly ink = computed(() => glyphInk(this.color(), this.theme()));
  protected readonly countText = computed(() => groupCountText(this.picture().count ?? 0));

  /** What stands in the middle: a point, a group, or the disc along a line that has an icon. */
  protected readonly disc = computed(() => {
    const { kind, icon, radius, count, outlined } = this.picture();
    switch (kind) {
      case 'group':
        return { radius: groupRadius(count ?? 0), opacity: GROUP.opacity, ring: GROUP.ring };
      case 'line':
        return icon ? { radius: LINE_ICON.radius, opacity: 1, ring: POINT_RING } : null;
      default:
        return {
          radius: radius ?? 0,
          opacity: POINT_OPACITY,
          ring: outlined ? OUTLINE : POINT_RING,
        };
    }
  });

  protected readonly glyph = computed(() => {
    const { kind, icon, outlined } = this.picture();
    const disc = this.disc();
    if (!icon || !disc || kind === 'group') {
      return null;
    }
    const side = kind === 'line' ? LINE_ICON.icon : disc.radius * ICON_PER_RADIUS;
    return { ...drawn(icon, side), fill: outlined ? this.color() : this.ink() };
  });

  protected readonly heading = computed(() => {
    const { heading, radius } = this.picture();
    return heading === undefined
      ? null
      : drawn(
          'arrow_drop_up',
          ICON_PX * HEADING_SCALE,
          `rotate(${heading}) translate(0 ${-((radius ?? 0) + HEADING_GAP)}) `,
        );
  });

  protected readonly ring = computed(() => {
    const ring = this.picture().ring;
    return ring === 'selected' ? SELECTED_RING : ring === 'pointed' ? POINTED_RING : null;
  });
}

/** An icon's path, `side` wide, with its middle at the origin, then moved by `move`. */
function drawn(icon: IconName, side: number, move = ''): { path: string; transform: string } {
  return {
    path: iconPath(icon),
    transform: `${move}scale(${side / VIEW_BOX}) translate(${-VIEW_BOX / 2} ${VIEW_BOX / 2})`,
  };
}
