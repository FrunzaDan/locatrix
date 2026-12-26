import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { formatNumber } from '../../../core/i18n/format';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ExploreDraw } from './explore-draw.service';

/**
 * Over Explore's map (ADR-0134): the switch between areas and circles sized by people and, for circles, what their size
 * means at the zoom shown. Why "People" is off is said beside it.
 */
@Component({
  selector: 'lx-explore-draw-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonToggleModule, SourceChipComponent],
  templateUrl: './draw-bar.component.html',
  styleUrl: './draw-bar.component.scss',
})
export class DrawBarComponent {
  protected readonly draw = inject(ExploreDraw);
  protected readonly number = (value: number): string => formatNumber(value);
}
