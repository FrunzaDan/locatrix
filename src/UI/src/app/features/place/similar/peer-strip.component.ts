import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PeerStrip, STRIP_REACH } from './similar';

/** Pixels from the middle of the drawing to its edge: the outermost dot and its outline. */
const HALF = STRIP_REACH + 6;

/**
 * The similar places on one measure (ADR-0147): a grey dot each, their middle half as a box with a line at the middle one, and
 * this place as a diamond on a line. Shapes tell them apart, never a colour that judges. For the eye only: the row beside it says
 * the same in words.
 */
@Component({
  selector: 'lx-peer-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = strip();
    <svg aria-hidden="true" [attr.height]="2 * half">
      <line class="axis" x1="0" x2="100%" [attr.y1]="half" [attr.y2]="half" />
      <rect
        class="box"
        y="2"
        rx="3"
        [attr.x]="s.half.from + '%'"
        [attr.width]="s.half.width + '%'"
        [attr.height]="2 * half - 4"
      />
      <line
        class="median"
        y1="2"
        [attr.x1]="s.median + '%'"
        [attr.x2]="s.median + '%'"
        [attr.y2]="2 * half - 2"
      />
      @for (d of s.dots; track $index) {
        <circle class="dot" r="3.5" [attr.cx]="d.x + '%'" [attr.cy]="half + d.y" />
      }
      @if (s.own !== null) {
        <svg class="own" overflow="visible" [attr.x]="s.own + '%'" [attr.y]="half">
          <line x1="0" x2="0" [attr.y1]="-half" [attr.y2]="half" />
          <path d="M0 -8 8 0 0 8 -8 0Z" />
        </svg>
      }
    </svg>
    <p class="ends" aria-hidden="true">
      <span>{{ s.min }}</span>
      @if (s.max !== s.min) {
        <span>{{ s.max }}</span>
      }
    </p>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    svg {
      display: block;
      width: 100%;
      overflow: visible;
    }
    .axis {
      stroke: var(--lx-border);
    }
    .box {
      fill: var(--lx-chip);
      stroke: var(--lx-text-secondary);
      stroke-width: 1;
    }
    .median {
      stroke: var(--lx-text-secondary);
      stroke-width: 2;
    }
    .dot {
      fill: var(--lx-text-secondary);
      fill-opacity: 0.6;
      stroke: var(--lx-surface);
      stroke-width: 1;
    }
    .own line {
      stroke: var(--lx-text);
      stroke-width: 1.5;
    }
    .own path {
      fill: var(--lx-text);
      stroke: var(--lx-surface);
      stroke-width: 1.5;
    }
    .ends {
      display: flex;
      justify-content: space-between;
      margin: 2px 0 0;
      font-size: var(--lx-fs-sm);
      font-variant-numeric: tabular-nums;
      color: var(--lx-text-secondary);
    }
  `,
})
export class PeerStripComponent {
  readonly strip = input.required<PeerStrip>();
  protected readonly half = HALF;
}
