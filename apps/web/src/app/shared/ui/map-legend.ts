import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ColorScale } from '../util/color-scale';

/** Class legend for a sequential choropleth: swatch + value range per class, plus "no data". */
@Component({
  selector: 'lx-map-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (title()) {
      <div class="title">{{ title() }}</div>
    }
    <ul>
      @for (c of scale().classes; track $index) {
        <li>
          <span class="swatch" [style.background]="c.color"></span>
          <span>{{ format()(c.from) }} – {{ format()(c.to) }}</span>
        </li>
      }
      <li>
        <span class="swatch" [style.background]="scale().noDataColor"></span>
        <span>No data</span>
      </li>
    </ul>
  `,
  styles: `
    :host {
      display: block;
      background: rgba(255, 255, 255, 0.94);
      border-radius: 8px;
      padding: 8px 10px;
      box-shadow: 0 1px 3px rgba(11, 11, 11, 0.12);
      font-size: 12px;
      color: var(--lx-text-secondary);
      max-width: 240px;
    }
    .title {
      font-weight: 600;
      color: var(--lx-text);
      margin-bottom: 6px;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 3px;
    }
    li {
      display: flex;
      align-items: center;
      gap: 8px;
      font-variant-numeric: tabular-nums;
    }
    .swatch {
      width: 14px;
      height: 10px;
      border-radius: 2px;
      flex: none;
      box-shadow: inset 0 0 0 1px rgba(11, 11, 11, 0.08);
    }
  `,
})
export class MapLegend {
  readonly scale = input.required<ColorScale>();
  readonly title = input('');
  readonly format = input<(value: number) => string>((v) => String(v));
}
