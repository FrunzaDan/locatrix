import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CATEGORICAL } from '../util/palette';

export interface BarListItem {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly display: string;
}

/**
 * Ranked horizontal bars (single series → single hue). Every value is printed as text, so the bar length is
 * a secondary cue and nothing is readable only by colour or hover.
 */
@Component({
  selector: 'lx-bar-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol>
      @for (item of items(); track item.id; let i = $index) {
        <li>
          <span class="rank">{{ i + 1 }}</span>
          <span class="label">{{ item.label }}</span>
          <span class="value">{{ item.display }}</span>
          <span class="track" aria-hidden="true">
            <span class="bar" [style.width.%]="width(item.value)" [style.background]="color"></span>
          </span>
        </li>
      }
    </ol>
  `,
  styles: `
    ol {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 10px;
    }
    li {
      display: grid;
      grid-template-columns: 20px 1fr auto;
      grid-template-rows: auto 6px;
      column-gap: 8px;
      row-gap: 4px;
      align-items: center;
    }
    .rank {
      font-size: 12px;
      color: var(--lx-text-secondary);
      font-variant-numeric: tabular-nums;
    }
    .label {
      font-size: 14px;
      color: var(--lx-text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .value {
      font-size: 13px;
      color: var(--lx-text);
      font-variant-numeric: tabular-nums;
      font-weight: 500;
    }
    .track {
      grid-column: 2 / 4;
      height: 6px;
      background: #f0f2f5;
      border-radius: 4px;
      overflow: hidden;
    }
    .bar {
      display: block;
      height: 100%;
      border-radius: 0 4px 4px 0;
    }
  `,
})
export class BarList {
  readonly items = input.required<readonly BarListItem[]>();
  protected readonly color = CATEGORICAL[0];
  private readonly max = computed(() => Math.max(0, ...this.items().map((i) => i.value)));

  protected width(value: number): number {
    const max = this.max();
    return max > 0 ? Math.max(2, (value / max) * 100) : 0;
  }
}
