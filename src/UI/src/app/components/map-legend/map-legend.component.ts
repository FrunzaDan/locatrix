import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ColorScale } from '../../utils/color-scale';

/** Class legend for a sequential choropleth: swatch + value range per class, plus "no data". */
@Component({
  selector: 'lx-map-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './map-legend.component.html',
  styleUrl: './map-legend.component.scss',
})
export class MapLegendComponent {
  readonly scale = input.required<ColorScale>();
  readonly title = input('');
  readonly format = input<(value: number) => string>((v) => String(v));
}
