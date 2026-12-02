import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SourceInfo } from '../../interfaces/catalog';

/** Required attribution lines for the data currently displayed (licence obligations). */
@Component({
  selector: 'lx-source-attribution',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './source-attribution.component.html',
  styleUrl: './source-attribution.component.scss',
})
export class SourceAttributionComponent {
  readonly sources = input.required<readonly SourceInfo[]>();
}
